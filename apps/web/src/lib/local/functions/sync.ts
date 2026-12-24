// sync.push in local mode: the server side of docs/SYNC_PROTOCOL.md (convex/lib/syncEngine.ts) against the
// local store, so the web SyncEngine and Outbox run unchanged. Two windows can show one note (the Mac app's, a
// floating note), each with an editor of its own, so a change based on a line or a title another one has changed
// since is answered as the server answers it, with a conflict, and the person sees both. The rules are
// syncEngine.ts's, line for line; tests/parity/scenarios/blocks.ts runs both. One difference: over a change that came
// from another device, the newest edit still wins, as the store (packages/local-store) keeps what it overwrites in
// version history, with a notice on the block (docs/LOCAL_MODE_PLAN.md §2.3): `LocalMutationCtx.keepsOverwritten`.
import {
  LIMITS,
  builtInTemplateBlocks,
  cloneBlocks,
  sameContent,
  sanitizeTitle,
  validateWireBlock,
  type SyncOp,
  type WireBlock,
  type WireDocumentCreate,
  type WireScope,
} from "@folevi/editor-schema";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/lib/convex/api";
import { errorCode, fail } from "../errors";
import { defineLocal, type LocalMutationCtx } from "../registry";
import type { LocalBlock, LocalDocument } from "../store";
import { copyCollectionsInto } from "./collections";
import { insertDocument, linksAfter, liveBlocks, refreshDerived, refreshSyncedSource, requireProfile, toSummary, toWireBlock, type LocalProfile } from "./shared";

type PushResult = FunctionReturnType<typeof api.sync.push>[number];

const MAX_BATCH = 100;

/** What a replay of an op id needs to know (convex syncOperations). */
interface OpRecord {
  kind: SyncOp["kind"];
  entityId: string;
  status: PushResult["status"];
  errorCode?: string;
}

const opKey = (opId: string) => `op:${opId}`;

function entityOf(op: SyncOp): string {
  return op.kind === "block.upsert" ? op.block.id : op.kind === "document.create" ? op.document.id : "blockId" in op ? op.blockId : op.documentId;
}

/** A page backdrop is "art:<artwork id>" or "color:<name>"; anything else is dropped (syncEngine.ts checkedStyle). */
const BACKDROP = /^(art:[a-z0-9-]{1,40}|color:[a-z]{1,20})$/;
function checkedStyle<T extends { backdrop?: string }>(style: T): T {
  if (style.backdrop === undefined || BACKDROP.test(style.backdrop)) return style;
  const { backdrop: _dropped, ...rest } = style;
  void _dropped;
  return rest as T;
}

class LocalSync {
  /** Notes whose blocks this batch changed (and which blocks): derived text, links and seqs are refreshed at the end. */
  private touched = new Map<string, Set<string>>();
  private seq: number | null = null;
  /** The blocks this batch deletes, each with the version its delete was based on (see deleteBlock). */
  private batchDeletes = new Map<string, number | null>();
  constructor(
    private ctx: LocalMutationCtx,
    private profile: LocalProfile,
    private routing: WireScope,
    /** This device in the library (what version history names), whatever id the sync engine sends. */
    private device: string,
  ) {}

  private touch(documentId: string, ...blockIds: string[]) {
    const set = this.touched.get(documentId) ?? new Set<string>();
    for (const id of blockIds) set.add(id);
    this.touched.set(documentId, set);
  }

  private async nextSeq(): Promise<number> {
    return (this.seq ??= await this.ctx.nextSeq());
  }

  /**
   * How many blocks each note holds that aren't deleted: counted once in a batch, then kept up as the batch
   * adds, deletes and restores. (Every new block used to count them by reading a copy of each block of the
   * note, so a paste of 2,000 lines made four million copies and kept the page busy for half a minute.)
   */
  private live = new Map<string, number>();

  private async liveCount(documentId: string): Promise<number> {
    let n = this.live.get(documentId);
    if (n === undefined) {
      n = (await liveBlocks(this.ctx.db, documentId)).length;
      this.live.set(documentId, n);
    }
    return n;
  }

  /** A block of the note came (1) or went (-1); nothing to keep up when the note hasn't been counted yet. */
  private counted(documentId: string, by: number) {
    const n = this.live.get(documentId);
    if (n !== undefined) this.live.set(documentId, n + by);
  }

  async applyAll(ops: SyncOp[]): Promise<PushResult[]> {
    if (ops.length > MAX_BATCH) fail("limit_exceeded", `At most ${MAX_BATCH} operations per batch.`);
    for (const op of ops) if (op.kind === "block.delete") this.batchDeletes.set(op.blockId, op.baseRevision ?? null);
    const results: PushResult[] = [];
    for (const op of ops) results.push(await this.applyOne(op));
    await this.finish();
    return results;
  }

  private async applyOne(op: SyncOp): Promise<PushResult> {
    if (typeof op.opId !== "string" || op.opId.length < 8 || op.opId.length > 64) {
      return { opId: String(op.opId), status: "rejected", error: { code: "invalid_op", message: "Invalid operation id." } };
    }
    const prior = (await this.ctx.db.get("meta", opKey(op.opId))) as OpRecord | undefined;
    if (prior) return await this.replay(op, prior);
    let result: PushResult;
    try {
      switch (op.kind) {
        case "block.upsert":
          result = await this.upsertBlock(op);
          break;
        case "block.delete":
          result = await this.deleteBlock(op);
          break;
        case "block.restore":
          result = await this.restoreBlock(op);
          break;
        case "document.create":
          result = await this.createDoc(op);
          break;
        case "document.update":
          result = await this.updateDoc(op);
          break;
        default:
          result = { opId: (op as SyncOp).opId, status: "rejected", error: { code: "unknown_op", message: "Unknown operation." } };
      }
    } catch (e) {
      const code = errorCode(e);
      if (!code) throw e;
      result = { opId: op.opId, status: "rejected", error: { code, message: (e as { data?: { message?: string } }).data?.message ?? code } };
    }
    const record: OpRecord = { kind: op.kind, entityId: entityOf(op), status: result.status, ...(result.error ? { errorCode: result.error.code } : {}) };
    this.ctx.db.put("meta", opKey(op.opId), record);
    return result;
  }

  /** The same op again (a resend after a lost answer): never applied twice; the current state goes back. */
  private async replay(op: SyncOp, prior: OpRecord): Promise<PushResult> {
    if (entityOf(op) !== prior.entityId || op.kind !== prior.kind) {
      return { opId: op.opId, status: "rejected", error: { code: "invalid_op", message: "This operation id was already used for something else." } };
    }
    if (prior.status === "rejected") return { opId: op.opId, status: "rejected", error: { code: prior.errorCode ?? "rejected", message: "Rejected earlier." } };
    if (op.kind === "document.create" || op.kind === "document.update") {
      const doc = await this.ctx.db.get("documents", op.kind === "document.create" ? op.document.id : op.documentId);
      if (prior.status === "conflict") return { opId: op.opId, status: "conflict", revision: doc?.revision, document: doc ? toSummary(doc, this.profile.id) : undefined, conflict: { reason: op.kind === "document.create" ? "exists" : "content", server: null, client: null } };
      return { opId: op.opId, status: "duplicate", revision: doc?.revision, document: doc ? toSummary(doc, this.profile.id) : undefined };
    }
    const row = await this.ctx.db.get("blocks", entityOf(op), op.documentId);
    // Refused as a conflict then: still a question, not something made.
    if (prior.status === "conflict" && op.kind === "block.upsert" && row) return this.conflict(op, row, row.deletedAt !== null ? "deleted" : "content", op.block);
    if (prior.status === "conflict" && op.kind === "block.delete" && row && row.deletedAt === null) return this.conflict(op, row, "content", null);
    return { opId: op.opId, status: "duplicate", revision: row?.revision, block: row ? toWireBlock(row) : null, deleted: row ? row.deletedAt !== null : undefined };
  }

  /** The answer to a change that didn't see what the block holds now: both versions, and nothing overwritten. */
  private conflict(op: SyncOp, row: LocalBlock, reason: "content" | "deleted" | "exists", client: WireBlock | null): PushResult {
    return { opId: op.opId, status: "conflict", revision: row.revision, block: toWireBlock(row), conflict: { reason, server: toWireBlock(row), client } };
  }

  /**
   * Whether a block's words were changed after the version a change was based on, with nothing keeping them if the
   * change went in. (Another device's are kept in version history by the store.)
   */
  private wroteSince(row: LocalBlock, base: number): boolean {
    return row.contentRev > base && !this.ctx.keepsOverwritten?.(row.documentId, row.id, base);
  }

  /** The note a block op writes to: it must exist and not be in Trash. */
  private async writableDoc(id: string): Promise<LocalDocument> {
    const doc = await this.ctx.db.get("documents", id);
    if (!doc) fail("not_found", "Document not found.");
    if (doc.inTrash) fail("forbidden", "Restore this document from Trash to edit it.");
    return doc;
  }

  /** The parent pointer as stored: a parent that isn't a live block of this note is the top level. */
  private async checkParent(documentId: string, block: WireBlock): Promise<{ parentId: string | null; normalized: boolean }> {
    if (block.parentId === null) return { parentId: null, normalized: false };
    let cursor: string | null = block.parentId;
    let depth = 0;
    let first = true;
    while (cursor !== null) {
      if (cursor === block.id) fail("invalid_block", "A block cannot be nested inside itself.");
      const parent: LocalBlock | undefined = await this.ctx.db.get("blocks", cursor, documentId);
      if (!parent || parent.deletedAt !== null) {
        if (first) return { parentId: null, normalized: true };
        break;
      }
      first = false;
      depth++;
      if (depth > LIMITS.maxDepth) fail("invalid_block", "Blocks are nested too deeply.");
      cursor = parent.parentId;
    }
    return { parentId: block.parentId, normalized: false };
  }

  private async upsertBlock(op: Extract<SyncOp, { kind: "block.upsert" }>): Promise<PushResult> {
    const doc = await this.writableDoc(op.documentId);
    const incoming: WireBlock = { ...op.block };
    delete incoming.revision;
    const existing = await this.ctx.db.get("blocks", incoming.id, doc.id);
    const issues = validateWireBlock(incoming);
    if (issues.length) {
      return { opId: op.opId, status: "rejected", error: { code: "invalid_block", message: `${issues[0]!.path}: ${issues[0]!.message}` }, block: existing ? toWireBlock(existing) : null };
    }
    if (incoming.type === "synced" && doc.kind === "synced") fail("invalid_block", "A synced block can't go inside another synced block.");
    const { parentId, normalized } = await this.checkParent(doc.id, incoming);
    const seq = await this.nextSeq();
    const now = this.ctx.now();

    if (!existing) {
      if ((await this.liveCount(doc.id)) >= LIMITS.maxBlocksPerDocument) fail("limit_exceeded", "This document has too many blocks.");
      const row: LocalBlock = { ...incoming, documentId: doc.id, parentId, revision: 1, contentRev: 1, positionRev: 1, seq, deletedAt: null, createdAt: now, updatedAt: now, updatedByDevice: this.device };
      this.ctx.db.put("blocks", row.id, row, doc.id);
      this.counted(doc.id, 1);
      this.touch(doc.id, row.id);
      return { opId: op.opId, status: "applied", revision: 1, block: toWireBlock(row), deleted: false, normalized: normalized || undefined };
    }

    // Deleted by another window: the person is asked. (Another device's delete: the newer edit brings the block back,
    // and the store says so.)
    const revived = existing.deletedAt !== null;
    if (revived && (op.baseRevision === null || !this.ctx.keepsOverwritten?.(doc.id, existing.id, op.baseRevision))) return { ...this.conflict(op, existing, "deleted", incoming), deleted: true };
    const contentChanged = !sameContent(existing, incoming);
    const positionChanged = existing.parentId !== parentId || existing.rank !== incoming.rank;
    if (op.baseRevision === null) {
      // A create of a block that's already there: with the same content it changes nothing.
      if (contentChanged) return this.conflict(op, existing, "exists", incoming);
      return { opId: op.opId, status: "applied", revision: existing.revision, block: toWireBlock(existing), deleted: false };
    }
    const wantsContent = (op.fields.includes("content") || revived) && contentChanged;
    const wantsPosition = (op.fields.includes("position") || revived) && positionChanged;
    const contentConflict = wantsContent && !revived && this.wroteSince(existing, op.baseRevision);
    // A toggle opened or closed: last writer wins, without touching `contentRev`, so it never meets an edit of its text.
    const collapsed = Boolean((incoming.props as { collapsed?: unknown }).collapsed);
    const wasCollapsed = Boolean((existing.props as { collapsed?: unknown }).collapsed);
    const bothToggles = existing.type === "toggle" && incoming.type === "toggle";
    const wantsCollapse = op.fields.includes("collapsed") && bothToggles && wasCollapsed !== collapsed;
    if (!wantsContent && !wantsPosition && !wantsCollapse && !revived) {
      return { opId: op.opId, status: "applied", revision: existing.revision, block: toWireBlock(existing), deleted: false };
    }
    if (contentConflict && !wantsPosition && !wantsCollapse) return this.conflict(op, existing, "content", incoming);
    const revision = existing.revision + 1;
    const row: LocalBlock = { ...existing, revision, seq, updatedAt: now, deletedAt: null, updatedByDevice: this.device };
    if (revived) this.counted(doc.id, 1);
    let keptCollapse = false;
    if (wantsContent && !contentConflict) {
      row.type = incoming.type;
      row.schemaVersion = incoming.schemaVersion;
      row.text = incoming.text;
      row.props = incoming.props;
      // A text edit from a window that hadn't seen the toggle opened or closed since leaves that as it is.
      if (bothToggles && !op.fields.includes("collapsed") && wasCollapsed !== collapsed && existing.revision > op.baseRevision) {
        row.props = { ...incoming.props, collapsed: wasCollapsed };
        keptCollapse = true;
      }
      row.contentRev = revision;
    }
    if (wantsPosition || revived) {
      row.parentId = parentId;
      row.rank = incoming.rank;
      row.positionRev = revision;
    }
    if (wantsCollapse) row.props = { ...row.props, collapsed };
    this.ctx.db.put("blocks", row.id, row, doc.id);
    this.touch(doc.id, row.id);
    // Where it went goes in beside the other's words; its own words are the question.
    if (contentConflict) return this.conflict(op, row, "content", incoming);
    return { opId: op.opId, status: "applied", revision, block: toWireBlock(row), deleted: false, normalized: normalized || keptCollapse || undefined };
  }

  /** Every block nested under `rootId`, deleted ones included. */
  private async subtree(documentId: string, rootId: string): Promise<LocalBlock[]> {
    const all = await this.ctx.db.list("blocks", documentId);
    const kids = new Map<string, LocalBlock[]>();
    for (const b of all) if (b.parentId) kids.set(b.parentId, [...(kids.get(b.parentId) ?? []), b]);
    const out: LocalBlock[] = [];
    const walk = (id: string, depth: number) => {
      if (depth > 64) return;
      for (const c of kids.get(id) ?? []) {
        out.push(c);
        walk(c.id, depth + 1);
      }
    };
    walk(rootId, 0);
    return out;
  }

  private async deleteBlock(op: Extract<SyncOp, { kind: "block.delete" }>): Promise<PushResult> {
    const doc = await this.writableDoc(op.documentId);
    const row = await this.ctx.db.get("blocks", op.blockId, doc.id);
    if (!row) return { opId: op.opId, status: "applied", block: null, deleted: true };
    if (row.deletedAt !== null) return { opId: op.opId, status: "applied", revision: row.revision, block: toWireBlock(row), deleted: true };
    // Its words changed after the version this delete was based on, or a line nested under it isn't one the deleting
    // window knew as it is (windows delete every line they remove themselves, in the same batch): kept, and asked.
    const base = op.baseRevision ?? null;
    const descendants = await this.subtree(doc.id, row.id);
    if (base !== null) {
      const unseen = descendants.some((c) => {
        if (c.deletedAt !== null) return false;
        const known = this.batchDeletes.get(c.id);
        return known === undefined || (known !== null && this.wroteSince(c, known));
      });
      if (unseen || this.wroteSince(row, base)) return this.conflict(op, row, "content", null);
    }
    const seq = await this.nextSeq();
    const now = this.ctx.now();
    const revision = row.revision + 1;
    const gone: LocalBlock = { ...row, deletedAt: now, revision, positionRev: revision, seq, updatedAt: now, updatedByDevice: this.device };
    this.ctx.db.put("blocks", gone.id, gone, doc.id);
    this.touch(doc.id, gone.id);
    this.counted(doc.id, -1);
    for (const child of descendants) {
      if (child.deletedAt !== null) continue;
      this.ctx.db.put("blocks", child.id, { ...child, deletedAt: now, revision: child.revision + 1, seq, updatedAt: now, updatedByDevice: this.device }, doc.id);
      this.touch(doc.id, child.id);
      this.counted(doc.id, -1);
    }
    return { opId: op.opId, status: "applied", revision, block: toWireBlock(gone), deleted: true };
  }

  private async restoreBlock(op: Extract<SyncOp, { kind: "block.restore" }>): Promise<PushResult> {
    const doc = await this.writableDoc(op.documentId);
    const row = await this.ctx.db.get("blocks", op.blockId, doc.id);
    if (!row) return { opId: op.opId, status: "rejected", error: { code: "not_found", message: "Block not found." } };
    if (row.deletedAt === null) return { opId: op.opId, status: "applied", revision: row.revision, block: toWireBlock(row), deleted: false };
    const deletedAt = row.deletedAt;
    const seq = await this.nextSeq();
    const now = this.ctx.now();
    let parentId = row.parentId;
    if (parentId) {
      const parent = await this.ctx.db.get("blocks", parentId, doc.id);
      if (!parent || parent.deletedAt !== null) parentId = null;
    }
    const revision = row.revision + 1;
    const back: LocalBlock = { ...row, deletedAt: null, parentId, revision, positionRev: revision, seq, updatedAt: now, updatedByDevice: this.device };
    this.ctx.db.put("blocks", back.id, back, doc.id);
    this.touch(doc.id, back.id);
    this.counted(doc.id, 1);
    for (const child of await this.subtree(doc.id, row.id)) {
      if (child.deletedAt !== deletedAt) continue;
      this.ctx.db.put("blocks", child.id, { ...child, deletedAt: null, revision: child.revision + 1, seq, updatedAt: now, updatedByDevice: this.device }, doc.id);
      this.touch(doc.id, child.id);
      this.counted(doc.id, 1);
    }
    return { opId: op.opId, status: "applied", revision, block: toWireBlock(back), deleted: false, normalized: parentId !== row.parentId || undefined };
  }

  /** The scope a create names (`scope`, or the older `workspaceId`): only Personal exists here. */
  private createsInPersonal(input: WireDocumentCreate): boolean {
    const named = input.scope ?? (input.workspaceId ? { kind: "workspace" as const, workspaceId: input.workspaceId } : null);
    return (named ?? this.routing).kind === "personal";
  }

  private async createDoc(op: Extract<SyncOp, { kind: "document.create" }>): Promise<PushResult> {
    const input = op.document;
    const existing = await this.ctx.db.get("documents", input.id);
    if (existing) return { opId: op.opId, status: "applied", revision: existing.revision, document: toSummary(existing, this.profile.id) };
    if (input.kind === "synced" && (input.parentDocumentId || input.folderId || input.templateId)) fail("invalid_argument", "Synced content is never nested or filed.");
    let parentDocumentId: string | null = null;
    if (input.parentDocumentId) parentDocumentId = (await this.writableDoc(input.parentDocumentId)).id;
    else if (!this.createsInPersonal(input)) fail("not_found", "Workspace not found.");
    let folderId: string | null = null;
    if (input.folderId) {
      const folder = await this.ctx.db.get("folders", input.folderId);
      if (!folder || folder.deletedAt !== null) fail("not_found", "Folder not found.");
      folderId = folder.id;
    }
    if (input.kind === "daily") {
      const date = input.dailyDate;
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) fail("invalid_argument", "Daily notes need a date.");
      const dup = (await this.ctx.db.list("documents")).find((d) => d.kind === "daily" && d.dailyDate === date);
      if (dup) return { opId: op.opId, status: "conflict", revision: dup.revision, document: toSummary(dup, this.profile.id), conflict: { reason: "exists", server: null, client: null } };
    }
    let blocks: WireBlock[] = [];
    let templateKey: string | null = null;
    if (input.templateId) {
      if (input.templateId.startsWith("builtin:")) {
        const found = builtInTemplateBlocks(input.templateId.slice(8));
        if (!found) fail("not_found", "That template is no longer available.");
        blocks = found;
      } else {
        const template = await this.ctx.db.get("documents", input.templateId);
        if (!template || template.kind !== "template" || template.inTrash) fail("not_found", "That template is no longer available.");
        blocks = cloneBlocks((await liveBlocks(this.ctx.db, template.id)).map(toWireBlock));
      }
      templateKey = input.templateId;
    }
    const kind = input.kind === "template" || input.kind === "daily" || input.kind === "synced" ? input.kind : "document";
    const doc = await insertDocument(this.ctx, {
      id: input.id,
      title: input.title,
      icon: input.icon,
      kind,
      parentDocumentId,
      folderId,
      style: input.style ? checkedStyle(input.style) : undefined,
      cover: input.cover,
      dailyDate: kind === "daily" ? (input.dailyDate ?? null) : null,
      templateKey,
      blocks,
    });
    // A note made from one of your templates gets collections of its own (the same properties and views, no rows).
    if (templateKey && !templateKey.startsWith("builtin:")) await copyCollectionsInto(this.ctx, doc.id);
    return { opId: op.opId, status: "applied", revision: doc.revision, document: toSummary(doc, this.profile.id) };
  }

  private async updateDoc(op: Extract<SyncOp, { kind: "document.update" }>): Promise<PushResult> {
    const doc = await this.writableDoc(op.documentId);
    const patch = op.patch;
    const update: Partial<LocalDocument> = {};
    // A title another window changed since is a conflict; what else the change says (icon, cover, place) goes in.
    let titleConflict = false;
    if (patch.title !== undefined) {
      const title = sanitizeTitle(patch.title);
      if (title !== doc.title) {
        if (op.baseRevision !== null && doc.titleRev > op.baseRevision && !this.ctx.keepsOverwritten?.(doc.id, null, op.baseRevision)) titleConflict = true;
        else update.title = title;
      }
    }
    // Notes always keep an icon: an icon can be changed, not removed.
    if (patch.icon) update.icon = patch.icon;
    if (patch.cover !== undefined) update.cover = patch.cover;
    if (patch.style !== undefined) update.style = checkedStyle(patch.style);
    if (patch.folderId !== undefined) {
      if (patch.folderId !== null) {
        const folder = await this.ctx.db.get("folders", patch.folderId);
        if (!folder || folder.deletedAt !== null) fail("not_found", "Folder not found.");
      }
      update.folderId = patch.folderId;
    }
    if (patch.parentDocumentId !== undefined) {
      if (patch.parentDocumentId === null) update.parentDocumentId = null;
      else {
        const parent = await this.writableDoc(patch.parentDocumentId);
        // No cycles: the new parent may not be inside this note.
        let cursor: LocalDocument | undefined = parent;
        for (let i = 0; cursor && i < 32; i++) {
          if (cursor.id === doc.id) fail("invalid_argument", "A page can't be moved inside itself.");
          cursor = cursor.parentDocumentId ? await this.ctx.db.get("documents", cursor.parentDocumentId) : undefined;
        }
        update.parentDocumentId = parent.id;
      }
    }
    let fresh = doc;
    if (Object.keys(update).length) {
      const revision = doc.revision + 1;
      fresh = { ...doc, ...update, revision, titleRev: update.title !== undefined ? revision : doc.titleRev, seq: await this.nextSeq(), updatedAt: this.ctx.now(), editedByDevice: this.device };
      if (update.title !== undefined) fresh = await refreshDerived(this.ctx.db, fresh);
      this.ctx.db.put("documents", fresh.id, fresh);
    }
    if (titleConflict) return { opId: op.opId, status: "conflict", revision: fresh.revision, document: toSummary(fresh, this.profile.id), conflict: { reason: "content", server: null, client: null } };
    return { opId: op.opId, status: "applied", revision: fresh.revision, document: toSummary(fresh, this.profile.id) };
  }

  /** Each note whose blocks changed: its links, derived text and counts, its edit time and change counters. */
  private async finish(): Promise<void> {
    for (const [id, blockIds] of this.touched) {
      const doc = await this.ctx.db.get("documents", id);
      if (!doc) continue;
      const rows = (await Promise.all([...blockIds].map((b) => this.ctx.db.get("blocks", b, id)))).filter((r): r is LocalBlock => Boolean(r));
      const before = new Set((doc.links ?? []).filter((l) => blockIds.has(l.blockId)).map((l) => l.target));
      const links = await linksAfter(this.ctx, doc, rows);
      const derived = await refreshDerived(this.ctx.db, { ...doc, links });
      this.ctx.db.put("documents", id, { ...derived, updatedAt: this.ctx.now(), contentSeq: doc.contentSeq + 1, seq: await this.nextSeq(), editedByDevice: this.device });
      // Synced content no note shows any more goes to Trash, and comes back when one shows it again.
      const after = new Set(links.filter((l) => blockIds.has(l.blockId)).map((l) => l.target));
      for (const t of new Set([...before, ...after])) if (before.has(t) !== after.has(t)) await refreshSyncedSource(this.ctx, t);
    }
  }
}

defineLocal(api.sync.push, "mutation", async (ctx, args) => {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(args.deviceId)) fail("invalid_argument", "Invalid device id.");
  const profile = await requireProfile(ctx);
  return await new LocalSync({ ...ctx, deviceId: args.deviceId }, profile, args.scope, ctx.deviceId).applyAll(args.ops as SyncOp[]);
});

/**
 * Ops applied for another function, as the server's own SyncEngine("server") does for documents.move and
 * bulkUpdate: the same document.update path offline clients take.
 */
export async function applyOps(ctx: LocalMutationCtx, profile: LocalProfile, ops: SyncOp[]): Promise<PushResult[]> {
  return await new LocalSync(ctx, profile, { kind: "personal" }, ctx.deviceId).applyAll(ops);
}
