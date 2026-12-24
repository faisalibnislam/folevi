// Client sync reducer. Pure and deterministic, verified against golden scenarios (fixtures/sync-scenarios.json).
// (A Swift port in the retired native Mac app ran the same scenarios; Folevi for Mac is now the web app in Electron.)
// See docs/SYNC_PROTOCOL.md for the normative rules.
import type { WireBlock, WireDocumentCreate, WireDocumentPatch } from "./types";
import { canonicalJson } from "./parse";
import { LIMITS } from "./generated/schema";
import { compareRank, isValidRank, rankSequence } from "./rank";
import { plainText, splitCode, splitInline } from "./richtext";
import { derivedId } from "./ids";

/**
 * What an upsert changes. "collapsed" is a toggle opened or closed, and nothing else: it's taken last-writer-wins,
 * so it never conflicts with someone editing the toggle's text (and a text edit never undoes it).
 */
export type ChangedField = "content" | "position" | "collapsed";

/**
 * `sent`: the op has gone to the server at least once (it may have landed even if no answer came back). Its
 * content never changes after that: the server answers a resend of the same op id as a replay of what it got
 * the first time, so anything merged into it later would be dropped.
 */
export type SyncOp = (
  | {
      opId: string;
      kind: "block.upsert";
      documentId: string;
      block: WireBlock;
      baseRevision: number | null;
      fields: ChangedField[];
      blockedBy?: string;
    }
  | { opId: string; kind: "block.delete"; documentId: string; blockId: string; baseRevision: number | null }
  | { opId: string; kind: "block.restore"; documentId: string; blockId: string }
  | { opId: string; kind: "document.create"; document: WireDocumentCreate }
  | { opId: string; kind: "document.update"; documentId: string; patch: WireDocumentPatch; baseRevision: number | null }
) & {
  sent?: boolean;
  /** The tab that made it, in what's saved (see `apart`). */
  by?: string;
  /**
   * Made in another tab on the same line or title as an op queued before it, and without seeing it: it's never based on
   * what that one becomes, so the server sees two edits and asks.
   */
  apart?: true;
};

export type OpStatus = "applied" | "duplicate" | "conflict" | "rejected";

export interface OpResult {
  opId: string;
  status: OpStatus;
  revision?: number;
  block?: WireBlock | null;
  deleted?: boolean;
  conflict?: { reason: "content" | "deleted" | "exists"; server: WireBlock | null; client: WireBlock | null };
  error?: { code: string; message: string };
  normalized?: boolean;
}

export interface SyncEntity {
  documentId: string;
  block: WireBlock;
  serverRevision: number | null;
  deleted: boolean;
}

export interface ConflictRecord {
  id: string;
  documentId: string;
  blockId: string;
  /** "edited": this device deleted the block, and someone changed it meanwhile (it's kept until you choose). */
  reason: "content" | "deleted" | "exists" | "edited";
  server: WireBlock | null;
  client: WireBlock;
  /** The person moved the block (indent, drag) while the conflict was open: their position wins either way. */
  moved?: boolean;
}

export interface UploadRecord {
  uploadId: string;
  documentId: string;
  blockId: string;
  attempts: number;
  state: "queued" | "uploading" | "failed" | "done";
  /** The last try found no storage left: it goes once there's room. */
  full?: true;
  /** Its note can't take it any more (why, in words): it's offered to the person, then forgotten. */
  refused?: string;
}

/** The code of a change refused here because its note isn't encrypted any more. It's never sent again (`retryRejected`). */
export const UNSEALED = "unsealed";

export interface RefusedChange {
  opId: string;
  /** The server's code, or "title_conflict": someone else renamed the page first (their title is in `message`). */
  code: string;
  message?: string;
  blockType?: string;
  documentId?: string;
  block?: WireBlock;
  /**
   * The block here went back to the server's version, at this revision: only `block` holds what was written.
   * Null when the block here kept it. (Missing in what older builds saved.)
   */
  revertedTo?: number | null;
  patch?: WireDocumentPatch;
  baseRevision?: number | null;
  document?: WireDocumentCreate;
}

export interface SyncState {
  blocks: Record<string, SyncEntity>;
  pending: SyncOp[];
  inflight: SyncOp[];
  conflicts: ConflictRecord[];
  /**
   * Changes the server refused: its code, and its reason and the block's type (for the person, and for us).
   * What was refused stays here (`documentId` with a `block`, a page's `patch` or a whole new `document`), so
   * Retry can send it again and nothing the person wrote is dropped (retryRejected).
   */
  errors: RefusedChange[];
  uploads: UploadRecord[];
  connection: "online" | "offline";
  authRequired: boolean;
  /**
   * Notes with changes waiting here that were end-to-end encrypted when those were written, and the place each was in
   * (its scope key; null when that isn't known). Their changes go out sealed, or not at all.
   */
  sealedNotes?: Record<string, string | null>;
  /** The same for notes whose lines are here with no change waiting: an edit to one is an encrypted note's too. */
  sealedKept?: Record<string, string | null>;
  /** This state was saved by a build that keeps `sealedKept`. */
  marked?: true;
  /** Notes with lines or changes from a build before that: whether they're encrypted isn't known yet. */
  unsure?: string[];
  /** The place (its scope key) of ordinary notes with changes waiting here, as it was when those were written. */
  placed?: Record<string, string>;
}

export type SyncStatus = "saved" | "saving" | "offline" | "syncing" | "conflict" | "error";

export function emptySyncState(): SyncState {
  return { blocks: {}, pending: [], inflight: [], conflicts: [], errors: [], uploads: [], connection: "online", authRequired: false };
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/**
 * A copy for the local edits (one per keystroke pause): new top-level collections, with entities shared
 * with `prev` until one is changed (copy it first). A deep clone of a large account cost tens of
 * milliseconds per block. A draft (below) is changed in place instead.
 */
const shallow = (prev: SyncState): SyncState => (drafts.has(prev) ? prev : copyState(prev));

const copyState = (prev: SyncState): SyncState => ({
  ...prev,
  blocks: { ...prev.blocks },
  pending: [...prev.pending],
  inflight: [...prev.inflight],
  conflicts: [...prev.conflicts],
  errors: [...prev.errors],
  uploads: [...prev.uploads],
});

/** States owned by a batch of local changes (see `draft`). */
const drafts = new WeakSet<SyncState>();

/**
 * A private copy of `state` for a batch of local changes (one editor flush, a paste): `localUpsert`,
 * `localDelete` and `localRestore` change it in place rather than copying the account's block map again for
 * every block (a 200-block paste in a 25,000-block account took about a second). Nothing else may keep it
 * until `settle` is called; from then on it's an ordinary state, copied before any change like the others.
 */
export function draft(state: SyncState): SyncState {
  const copy = copyState(state);
  drafts.add(copy);
  return copy;
}

export function settle(state: SyncState): void {
  drafts.delete(state);
}

function opBlockId(op: SyncOp): string | null {
  switch (op.kind) {
    case "block.upsert":
      return op.block.id;
    case "block.delete":
    case "block.restore":
      return op.blockId;
    default:
      return null;
  }
}

/** The ops on a block that may already be on the server: in flight, or sent and queued again. */
function sentTouches(state: SyncState, blockId: string): boolean {
  return state.inflight.some((op) => opBlockId(op) === blockId) || state.pending.some((op) => op.sent && opBlockId(op) === blockId);
}

/**
 * `baseRevision`: the version the edit was made on, when that's older than what this device holds (an editor
 * that hadn't shown a newer server version yet). Without it, the edit is based on the latest one held.
 */
export function localUpsert(
  prev: SyncState,
  input: { opId: string; documentId: string; block: WireBlock; fields: ChangedField[]; blockedBy?: string; baseRevision?: number | null },
): SyncState {
  const state = shallow(prev);
  const block = clone(input.block);
  delete block.revision;
  const entity = state.blocks[block.id];
  const serverRevision = entity?.serverRevision ?? null;
  state.blocks[block.id] = { documentId: input.documentId, block, serverRevision, deleted: false };

  // Coalesce with the latest not-yet-sent upsert for the same block, provided nothing touching this
  // block (a delete/restore) sits after it in the queue. One that was sent already stays as it went.
  let lastIdx = -1;
  for (let i = state.pending.length - 1; i >= 0; i--) {
    if (opBlockId(state.pending[i]!) === block.id) {
      lastIdx = i;
      break;
    }
  }
  const last = lastIdx >= 0 ? state.pending[lastIdx]! : null;
  if (last && last.kind === "block.upsert" && !last.sent && !input.blockedBy) {
    const fields = [...new Set<ChangedField>([...last.fields, ...input.fields])].sort() as ChangedField[];
    state.pending[lastIdx] = { ...last, block, fields };
    return state;
  }
  const op: SyncOp = {
    opId: input.opId,
    kind: "block.upsert",
    documentId: input.documentId,
    block,
    baseRevision: input.baseRevision !== undefined ? input.baseRevision : serverRevision,
    fields: [...input.fields].sort() as ChangedField[],
  };
  if (input.blockedBy) op.blockedBy = input.blockedBy;
  state.pending.push(op);
  return state;
}

export function localDelete(prev: SyncState, input: { opId: string; documentId: string; blockId: string; baseRevision?: number | null }): SyncState {
  const state = shallow(prev);
  if (!state.blocks[input.blockId]) return state;
  const entity = (state.blocks[input.blockId] = { ...state.blocks[input.blockId]! });
  if (entity.serverRevision === null && !sentTouches(state, input.blockId)) {
    // Never reached the server: forget it entirely.
    state.pending = state.pending.filter((op) => opBlockId(op) !== input.blockId);
    state.uploads = state.uploads.filter((u) => u.blockId !== input.blockId);
    delete state.blocks[input.blockId];
    return state;
  }
  entity.deleted = true;
  // Edits to it that haven't been sent yet go with it: sent first, they'd make the server see the delete
  // as based on an older version than its own edit, and refuse it as a conflict with ourselves.
  // (One that was sent may have landed: it stays, and the delete is based on it once it's answered.)
  state.pending = state.pending.filter((op) => !(op.kind === "block.upsert" && op.block.id === input.blockId && !op.sent));
  state.pending.push({
    opId: input.opId,
    kind: "block.delete",
    documentId: input.documentId,
    blockId: input.blockId,
    baseRevision: input.baseRevision !== undefined ? input.baseRevision : entity.serverRevision,
  });
  return state;
}

export function localRestore(prev: SyncState, input: { opId: string; documentId: string; blockId: string }): SyncState {
  const state = shallow(prev);
  if (!state.blocks[input.blockId]?.deleted) return state;
  const entity = (state.blocks[input.blockId] = { ...state.blocks[input.blockId]! });
  entity.deleted = false;
  const lastIdx = state.pending.length - 1;
  const last = state.pending[lastIdx];
  if (last && last.kind === "block.delete" && last.blockId === input.blockId && !last.sent) {
    // Delete never sent: cancel it instead of sending delete+restore.
    state.pending.pop();
    return state;
  }
  state.pending.push({ opId: input.opId, kind: "block.restore", documentId: input.documentId, blockId: input.blockId });
  return state;
}

export function setConnection(prev: SyncState, connection: "online" | "offline"): SyncState {
  return { ...prev, connection };
}

/**
 * Moves up to `max` sendable ops to `inflight`. Returns the same state when a batch is already in flight.
 *
 * A new block's children never go before the block itself: the server would find no parent, file the child
 * at the top level, and the note would lose its nesting. (Typing in a line, then making a new line above it
 * and tabbing the first under it, queues the child's edit first.) So an upsert waits for its parent's
 * create in the same batch, and stays back with it when that create is held (an upload, a full batch).
 *
 * A second change to a block (or page) that already has an upsert (or update) in the batch waits for the next
 * one: it was written on top of the first, and only once the first is answered can it be based on the revision
 * that produced (sent together, the server would see it as based on an older version, a conflict with ourselves).
 * Ops taken are marked `sent`.
 */
export function takeBatch(prev: SyncState, max = 100): SyncState {
  if (prev.inflight.length || prev.connection === "offline" || prev.authRequired) return prev;
  // Only the queues are replaced below (nothing is changed in place): the rest is shared with `prev`.
  const state = { ...prev };
  const order = new Map(state.pending.map((op, i) => [op, i]));
  const unsentNew = new Set(state.pending.flatMap((op) => (op.kind === "block.upsert" && state.blocks[op.block.id]?.serverRevision == null ? [op.block.id] : [])));
  const created = new Set<string>();
  const blocked = new Set<string>();
  const advanced = new Set<string>();
  const entityKey = (op: SyncOp) => (op.kind === "document.update" ? `document:${op.documentId}` : opBlockId(op));
  const take: SyncOp[] = [];
  const keep: SyncOp[] = [];
  const hold = (op: SyncOp) => {
    const bid = opBlockId(op);
    if (bid) blocked.add(bid);
    keep.push(op);
  };
  let queue = state.pending;
  while (queue.length) {
    const later: SyncOp[] = [];
    const waiting = new Set<string>();
    let moved = false;
    for (const op of queue) {
      const bid = opBlockId(op);
      if ((op.kind === "block.upsert" && op.blockedBy) || (bid !== null && blocked.has(bid))) {
        hold(op);
        continue;
      }
      const parent = op.kind === "block.upsert" ? op.block.parentId : null;
      const parentUnsent = parent !== null && unsentNew.has(parent) && !created.has(parent);
      if (parentUnsent && blocked.has(parent)) {
        hold(op);
        continue;
      }
      const key = entityKey(op);
      if (key !== null && advanced.has(key) && op.kind !== "block.restore") {
        hold(op);
        continue;
      }
      if (parentUnsent || (bid !== null && waiting.has(bid))) {
        // After its parent (and so are later ops on the same block, to keep their order).
        if (bid) waiting.add(bid);
        later.push(op);
        continue;
      }
      if (take.length >= max) {
        hold(op);
        continue;
      }
      take.push(op.sent ? op : { ...op, sent: true });
      moved = true;
      if (op.kind === "block.upsert" && unsentNew.has(op.block.id)) created.add(op.block.id);
      if (key !== null && (op.kind === "block.upsert" || op.kind === "document.update")) advanced.add(key);
    }
    if (!moved) {
      for (const op of later) hold(op);
      break;
    }
    queue = later;
  }
  keep.sort((a, b) => order.get(a)! - order.get(b)!);
  state.inflight = take;
  state.pending = keep;
  return state;
}

/** `refile: false`: this account may have encrypted folders, so a note never goes without the one it was made for. */
export function applyResults(prev: SyncState, results: OpResult[], opts: { refile?: boolean } = {}): SyncState {
  // Copied as it changes (each entity before it's written to), not as a whole: a deep copy of a large
  // account cost tens of milliseconds for every answer from the server.
  const state: SyncState = { ...prev, blocks: { ...prev.blocks }, pending: [...prev.pending], conflicts: [...prev.conflicts], errors: [...prev.errors] };
  const byId = new Map(results.map((r) => [r.opId, r]));
  const unanswered: SyncOp[] = [];
  const reranks: Extract<SyncOp, { kind: "block.upsert" }>[] = [];
  const refiled = opts.refile === false ? new Map<string, SyncOp>() : refiledCreates(state, byId);
  const again: SyncOp[] = [];
  for (const op of state.inflight) {
    const result = byId.get(op.opId);
    if (!result) {
      unanswered.push(op);
      continue;
    }
    const documentId = op.kind === "document.create" ? op.document.id : op.documentId;
    const create = refiled.get(documentId);
    // The page is on its way again: so is what was refused only because it wasn't there.
    if (create && (op.kind === "document.create" || (result.status === "rejected" && result.error?.code === "not_found"))) {
      const { sent: _sent, ...rest } = op.kind === "document.create" ? create : op;
      again.push({ ...rest, opId: `${op.opId}${REFILED}` } as SyncOp);
      continue;
    }
    if (op.kind === "document.create" || op.kind === "document.update") {
      documentAnswer(state, op, result);
      continue;
    }
    const blockId = opBlockId(op);
    if (!blockId) continue;
    const held = state.blocks[blockId];
    const entity = held ? (state.blocks[blockId] = { ...held }) : undefined;
    switch (result.status) {
      case "applied":
      case "duplicate": {
        if (!entity) break;
        const oldRevision = entity.serverRevision;
        if (result.revision !== undefined) entity.serverRevision = result.revision;
        // Rebase queued ops that were written on top of this (now acknowledged) change. Not after a replay
        // that answers with other text than the op wrote: its first answer was lost, and the block has been
        // changed since by someone else, on top of it. What is queued here was written without their change,
        // so it keeps its older base and the server asks, instead of taking it as an edit of their version
        // (which replaced their change with no question).
        const theirsSince = result.status === "duplicate" && op.kind === "block.upsert" && Boolean(result.block) && !result.deleted && !sameWrittenContent(result.block!, op.block);
        if (!theirsSince) {
          state.pending = state.pending.map((p) =>
            opBlockId(p) === blockId && (p.kind === "block.upsert" || p.kind === "block.delete") && !p.apart && p.baseRevision === oldRevision ? { ...p, baseRevision: entity.serverRevision } : p,
          );
        }
        const stillOutstanding =
          state.pending.some((p) => opBlockId(p) === blockId) ||
          state.inflight.some((p) => p !== op && opBlockId(p) === blockId && !byId.has(p.opId));
        // A replay answered with something other than what the op carried: the server kept an earlier copy of
        // this op id (its content changed after it was first sent, as older builds allowed) or the block changed
        // since. What this device has is queued again, based on the version the op was written on, so the
        // server applies it or asks (never quietly keeps the other text).
        if (
          result.status === "duplicate" &&
          op.kind === "block.upsert" &&
          op.fields.includes("content") &&
          result.block &&
          !result.deleted &&
          !stillOutstanding &&
          !entity.deleted &&
          !sameWrittenContent(result.block, op.block)
        ) {
          state.pending.push({ opId: `${op.opId}-again`, kind: "block.upsert", documentId: op.documentId, block: clone(entity.block), baseRevision: op.baseRevision, fields: op.fields });
          break;
        }
        if (!stillOutstanding && result.block) {
          const b = clone(result.block);
          delete b.revision;
          entity.block = b;
        }
        if (result.deleted !== undefined && !stillOutstanding) entity.deleted = result.deleted;
        break;
      }
      case "conflict": {
        const c = result.conflict;
        // Another tab's change to it still waits, made without seeing this one: this one's own words are asked about
        // now, and that one's when it's answered.
        const apart = state.pending.filter((p) => p.apart && opBlockId(p) === blockId);
        if (apart.length) {
          const mine = ownWords(state, op, blockId);
          if (c?.server && entity) entity.serverRevision = c.server.revision ?? null;
          state.pending = state.pending.filter((p) => p.apart || opBlockId(p) !== blockId);
          const server = c?.server ? stripRevision(c.server) : null;
          const client = mine ?? server;
          if (client && !(op.kind === "block.delete" && c?.reason === "deleted")) {
            const reason = !mine && c?.reason === "content" ? "edited" : (c?.reason ?? "content");
            state.conflicts.push({ id: op.opId, documentId, blockId, reason, server, client: stripRevision(client) });
          }
          break;
        }
        // The most recent local content is what the person would want to keep.
        const latestLocal = entity?.block ?? (op.kind === "block.upsert" ? op.block : null);
        // What the person did to it after this op (queued behind it) decides the question: deleted since, it's
        // "deleted here, changed elsewhere"; a delete they took back is an ordinary edit; a move they made stays.
        const later = state.pending.filter((p) => opBlockId(p) === blockId);
        const deletedSince = Boolean(entity?.deleted) && later.some((p) => p.kind === "block.delete");
        const restoredSince = op.kind === "block.delete" && !entity?.deleted && later.some((p) => p.kind === "block.restore");
        const movedSince = later.some((p) => p.kind === "block.upsert" && p.fields.includes("position"));
        state.pending = state.pending.filter((p) => opBlockId(p) !== blockId);
        if (c?.server) {
          const server = clone(c.server);
          const rev = server.revision ?? null;
          delete server.revision;
          state.blocks[blockId] = {
            documentId: entity?.documentId ?? (op as { documentId: string }).documentId,
            block: server,
            serverRevision: rev,
            deleted: c.reason === "deleted",
          };
        }
        // Deleted on both sides: nothing to ask.
        if (deletedSince && c?.reason === "deleted") break;
        if (latestLocal) {
          let reason: ConflictRecord["reason"] = op.kind === "block.delete" && c?.reason === "content" ? "edited" : (c?.reason ?? "content");
          if (deletedSince && op.kind === "block.upsert") reason = "edited";
          if (restoredSince && reason === "edited") reason = "content";
          state.conflicts.push({
            id: op.opId,
            documentId: (op as { documentId: string }).documentId,
            blockId,
            reason,
            server: c?.server ? stripRevision(c.server) : null,
            client: stripRevision(latestLocal),
            ...(movedSince ? { moved: true } : {}),
          });
        }
        break;
      }
      case "rejected": {
        // Refused only for its rank (a rank that grew too long): it's given a valid one and sent again, below.
        if (op.kind === "block.upsert" && isRankRefusal(result) && !op.opId.endsWith(RERANKED)) {
          reranks.push(op);
          if (entity && result.block && entity.serverRevision === null) entity.serverRevision = result.block.revision ?? null;
          else if (!entity) state.blocks[blockId] = { documentId: op.documentId, block: clone(op.block), serverRevision: result.block?.revision ?? null, deleted: false };
          break;
        }
        // (With another tab's change to it still waiting, the block here holds that one's words.)
        const apart = state.pending.some((p) => p.apart && opBlockId(p) === blockId);
        const refused = op.kind === "block.upsert" ? clone((apart ? ownWords(state, op, blockId) : entity?.block) ?? op.block) : null;
        // (Refused again with the same content: listed once.)
        if (refused) state.errors = state.errors.filter((e) => e.block?.id !== refused.id || !sameWrittenContent(e.block, refused));
        state.errors.push({
          opId: op.opId,
          code: result.error?.code ?? "rejected",
          ...(result.error?.message ? { message: result.error.message.slice(0, 200) } : {}),
          ...(refused ? { blockType: refused.type, documentId, block: refused, revertedTo: apart ? ELSEWHERE : entity && result.block ? (result.block.revision ?? entity.serverRevision) : null } : {}),
        });
        if (!entity) break;
        if (apart) {
          if (result.block) entity.serverRevision = result.block.revision ?? entity.serverRevision;
          break;
        }
        if (result.block) {
          const b = clone(result.block);
          const rev = b.revision ?? entity.serverRevision;
          delete b.revision;
          entity.block = b;
          entity.serverRevision = rev ?? null;
          entity.deleted = Boolean(result.deleted);
        } else if (entity.serverRevision === null && !hasOutstandingExcept(state, blockId, op.opId)) {
          delete state.blocks[blockId];
        }
        break;
      }
    }
  }
  state.inflight = [];
  // Ops the server did not answer are retried first, in their original order.
  state.pending = [...unanswered, ...again, ...state.pending];
  if (reranks.length) requeueReranked(state, reranks.map((op) => ({ opId: op.opId, documentId: op.documentId, blockId: op.block.id, fields: op.fields })));
  if (results.length) state.authRequired = false;
  return state;
}

/** `revertedTo` of words the block here never held: another tab's change to it did. Retry gives them a line of their own. */
const ELSEWHERE = -1;

/** What an op's own tab last wrote in the block: its later changes count, another tab's don't. Null once deleted there. */
function ownWords(state: SyncState, op: SyncOp, blockId: string): WireBlock | null {
  const last = [op, ...state.pending.filter((p) => !p.apart && opBlockId(p) === blockId)].at(-1)!;
  return last.kind === "block.upsert" ? last.block : null;
}

/** The suffix of an op sent again after its page was refused where it was going (it's never refiled twice). */
const REFILED = "-refiled";

/**
 * Notes refused only because their folder was deleted since, as they go again: in Drafts of the same place. Pages made
 * under one of them go again as they were. A note that's encrypted never does (its folder may be why it is), and
 * nothing else moves by itself: it stays here, refused, with its words.
 */
function refiledCreates(state: SyncState, results: ReadonlyMap<string, OpResult>): Map<string, SyncOp> {
  const out = new Map<string, SyncOp>();
  for (const op of state.inflight) {
    if (op.kind !== "document.create" || op.opId.endsWith(REFILED)) continue;
    const result = results.get(op.opId);
    const { folderId, parentDocumentId, id } = op.document;
    if (result?.status !== "rejected" || result.error?.code !== "not_found" || id in (state.sealedNotes ?? {})) continue;
    if (parentDocumentId) {
      if (out.has(parentDocumentId)) out.set(id, op);
    } else if (folderId && op.document.scope) out.set(id, { ...op, document: { ...op.document, folderId: null } });
  }
  return out;
}

/** Keeps what the server didn't take of a page's own changes (its create, title, look or place). */
function documentAnswer(state: SyncState, op: Extract<SyncOp, { kind: "document.create" | "document.update" }>, result: OpResult): void {
  const documentId = op.kind === "document.create" ? op.document.id : op.documentId;
  const title = op.kind === "document.update" ? titleOf(op.patch) : null;
  // (A create answered as sent before, with no page to show for it, was refused then: servers up to now say no more.)
  const unmade = op.kind === "document.create" && (result.status === "conflict" || (result.status === "duplicate" && result.revision === undefined && !result.deleted));
  const took = !unmade && (result.status === "applied" || result.status === "duplicate");
  // One title in question per page: a newer one of ours (or one that was taken) settles the older.
  // (Not another tab's, written without seeing it: both are listed.)
  if (title && !op.apart) state.errors = state.errors.filter((e) => e.code !== "title_conflict" || e.documentId !== documentId);
  if (took) return;
  if (unmade) {
    state.errors.push({ opId: op.opId, code: result.status === "conflict" ? "exists" : "not_made", documentId, document: op.document });
    return;
  }
  if (result.status === "conflict") {
    if (!title) return;
    const theirs = (result as { document?: { title?: string } }).document?.title;
    state.errors.push({ opId: op.opId, code: "title_conflict", ...(theirs ? { message: theirs.slice(0, 200) } : {}), documentId, patch: title });
    return;
  }
  const code = result.error?.code ?? "rejected";
  if (op.kind === "document.update" && code === "not_found") {
    // The page itself was refused: this goes with it. Else it's gone (or closed to this person), and its title with it.
    // (Another tab's title beside this one's: listed on its own.)
    if (op.apart && title && state.errors.some((e) => e.document?.id === documentId)) state.errors.push({ opId: op.opId, code: "title_conflict", documentId, patch: title });
    else state.errors = state.errors.map((e) => (e.document?.id === documentId ? { ...e, document: { ...e.document, ...createFields(op.patch) } } : e));
    return;
  }
  state.errors.push({
    opId: op.opId,
    code,
    ...(result.error?.message ? { message: result.error.message.slice(0, 200) } : {}),
    documentId,
    ...(op.kind === "document.create" ? { document: op.document } : { patch: op.patch, baseRevision: op.baseRevision }),
  });
}

/** A patch's fields that a create has too. */
function createFields({ title, icon, cover, style, folderId, parentDocumentId }: WireDocumentPatch): Partial<WireDocumentCreate> {
  return JSON.parse(JSON.stringify({ title, icon, cover, style, folderId, parentDocumentId })) as Partial<WireDocumentCreate>;
}

/** The title in a patch (sealed or not), on its own; null when it changes none. */
function titleOf(patch: WireDocumentPatch): WireDocumentPatch | null {
  const { title, sealedTitle } = patch as WireDocumentPatch & { sealedTitle?: unknown };
  if (sealedTitle !== undefined) return { sealedTitle } as WireDocumentPatch;
  return title !== undefined ? { title } : null;
}

/** The suffix of an op that sends a block again with a repaired rank (it's never repaired twice). */
const RERANKED = "-rerank";

/** A refusal for the block's rank alone (validate.ts: "rank: invalid rank"). */
function isRankRefusal(result: OpResult): boolean {
  return result.error?.code === "invalid_block" && /^rank:/.test(result.error.message ?? "");
}

/** A rank the server takes. */
const usableRank = (rank: string) => isValidRank(rank) && rank.length <= LIMITS.maxRankLength;

/**
 * Gives blocks valid ranks in their place and queues each again (new op ids: the server answers the old ones
 * as "rejected earlier" for good). Each block keeps its place among its siblings: blocks to repair, and
 * siblings with ranks the server wouldn't take, are spread evenly between the nearest good ranks around them.
 */
function requeueReranked(state: SyncState, items: { opId: string; documentId: string; blockId: string; fields: ChangedField[] }[]): void {
  const fix = new Set(items.map((i) => i.blockId));
  const groups = new Map<string, { documentId: string; parentId: string | null }>();
  for (const i of items) {
    const e = state.blocks[i.blockId];
    if (e) groups.set(`${e.documentId}\u0000${e.block.parentId ?? ""}`, { documentId: e.documentId, parentId: e.block.parentId });
  }
  const ranks = new Map<string, string>();
  for (const { documentId, parentId } of groups.values()) {
    const siblings = Object.entries(state.blocks)
      .filter(([, e]) => e.documentId === documentId && e.block.parentId === parentId && !e.deleted)
      .map(([id, e]) => ({ id, rank: e.block.rank }))
      .sort((a, b) => compareRank(a.rank, b.rank) || (a.id < b.id ? -1 : 1));
    let prev: string | null = null;
    for (let k = 0; k < siblings.length; ) {
      const s = siblings[k]!;
      const good = !fix.has(s.id) && usableRank(s.rank) && (prev === null || compareRank(prev, s.rank) < 0);
      if (good) {
        prev = s.rank;
        k++;
        continue;
      }
      let end = k;
      while (end < siblings.length && (fix.has(siblings[end]!.id) || !usableRank(siblings[end]!.rank) || (prev !== null && compareRank(prev, siblings[end]!.rank) >= 0))) end++;
      const next = end < siblings.length ? siblings[end]!.rank : null;
      const run = rankSequence(end - k, prev, next);
      for (let j = k; j < end; j++) if (fix.has(siblings[j]!.id)) ranks.set(siblings[j]!.id, run[j - k]!);
      prev = run[run.length - 1]!;
      k = end;
    }
  }
  for (const i of items) {
    const e = state.blocks[i.blockId];
    const rank = ranks.get(i.blockId);
    if (!e || !rank) continue;
    const block = { ...clone(e.block), rank };
    state.blocks[i.blockId] = { ...e, block };
    // Anything queued for it carries the new rank too (the old one would be refused again).
    state.pending = state.pending.map((p) => (p.kind === "block.upsert" && p.block.id === i.blockId && !p.sent ? { ...p, block: { ...p.block, rank } } : p));
    const fields: ChangedField[] = i.fields.includes("position") ? i.fields : [...i.fields, "position"];
    state.pending.push({ opId: `${i.opId}${RERANKED}`, kind: "block.upsert", documentId: i.documentId, block: clone(block), baseRevision: e.serverRevision, fields: e.serverRevision === null && !fields.includes("content") ? ["content", ...fields] : fields });
  }
}

/** The new op's id for a refused change sent again: the same in every tab that lists it (op ids have a longest length). */
const retryId = (opId: string) => (opId.length > 48 ? derivedId(`${opId}-retry`) : `${opId}-retry`);

/** A block whose text or code is over the limit, as blocks that fit: the first keeps the id. Nothing is left out. */
export function splitLongBlock(block: WireBlock): WireBlock[] {
  const props = block.props as { code?: unknown };
  const pieces: Partial<WireBlock>[] =
    block.type === "code" && typeof props.code === "string" && props.code.length > LIMITS.maxCodeLength
      ? splitCode(props.code, LIMITS.maxCodeLength).map((code) => ({ props: { ...block.props, code } }))
      : Array.isArray(block.text) && plainText(block.text).length > LIMITS.maxTextLength
        ? splitInline(block.text, LIMITS.maxTextLength).map((text) => ({ text }))
        : [{}];
  return pieces.map((piece, i) => ({ ...block, ...piece, id: i ? derivedId(`${block.id}:${plainText(block.text).length}:${i}`) : block.id }));
}

/** Puts new lines right after a block this device holds, and queues them (`seed` names them: see `retryId`). */
function addAfter(state: SyncState, documentId: string, after: WireBlock, blocks: readonly WireBlock[], seed: string): void {
  const next = Object.values(state.blocks)
    .filter((e) => e.documentId === documentId && !e.deleted && e.block.parentId === after.parentId && compareRank(e.block.rank, after.rank) > 0)
    .map((e) => e.block.rank)
    .sort(compareRank)[0];
  const ranks = rankSequence(blocks.length, after.rank, next ?? null);
  blocks.forEach((b, i) => {
    const block = { ...clone(b), id: derivedId(`${seed}:${i}`), parentId: after.parentId, rank: ranks[i]! };
    state.blocks[block.id] = { documentId, block, serverRevision: null, deleted: false };
    state.pending.push({ opId: derivedId(`${seed}:${i}:op`), kind: "block.upsert", documentId, block: clone(block), baseRevision: null, fields: ["content", "position"] });
  });
}

/**
 * Retry for changes the server refused: each is sent again with a fresh op id, blocks with a valid rank in their
 * place. Where the block here went back to the server's version, what was written goes back in it; if the block
 * has changed or gone since, it goes on a line of its own (neither is lost). Text over the length limit continues in
 * more blocks. A refusal for another reason may come back again, and stays listed; nothing is dropped.
 * `titles: false` leaves the pages someone else renamed as they are (sending ours replaces their title).
 */
export function retryRejected(prev: SyncState, opts: { titles?: boolean } = {}): SyncState {
  const state: SyncState = { ...prev, blocks: { ...prev.blocks }, pending: [...prev.pending], errors: [...prev.errors] };
  const items: { opId: string; documentId: string; blockId: string; fields: ChangedField[] }[] = [];
  const more: { documentId: string; blockId: string; blocks: WireBlock[]; seed: string }[] = [];
  const pages: SyncOp[] = [];
  const outstanding = new Set([...state.pending, ...state.inflight].flatMap((op) => (op.kind === "block.upsert" ? [op.block.id] : [])));
  state.errors = state.errors.filter((err) => {
    // Written for a note that was encrypted: only the person can add it again.
    if (err.code === UNSEALED) return true;
    if (err.document) {
      pages.push({ opId: retryId(err.opId), kind: "document.create", document: err.document });
      return false;
    }
    if (err.patch && err.documentId) {
      if (err.code === "title_conflict" && opts.titles === false) return true;
      pages.push({ opId: retryId(err.opId), kind: "document.update", documentId: err.documentId, patch: err.patch, baseRevision: err.baseRevision ?? null });
      return false;
    }
    if (!err.block || !err.documentId) return true;
    const id = err.block.id;
    const held = state.blocks[id];
    const below = (blocks: WireBlock[]) => more.push({ documentId: err.documentId!, blockId: id, blocks, seed: err.opId });
    // Its line was deleted since (here, maybe without these words in sight, or elsewhere): they get one of their own.
    if (held?.deleted) {
      below(splitLongBlock(err.block));
      return false;
    }
    const taken = outstanding.has(id) || items.some((i) => i.blockId === id);
    const same = held !== undefined && sameWrittenContent(held.block, err.block);
    // (What older builds saved doesn't say; those blocks went back to the server's version for this code.)
    const reverted = held !== undefined && !same && (typeof err.revertedTo === "number" || (err.revertedTo === undefined && err.code === "invalid_block"));
    if (reverted && (taken || held.serverRevision !== err.revertedTo)) {
      below(splitLongBlock(err.block));
      return false;
    }
    // Already on its way again, or listed twice: nothing more to send for it.
    if (taken) return false;
    // The newest content this device has for it; the refused copy when it isn't what's held.
    const [first, ...rest] = splitLongBlock(clone(!held || reverted ? err.block : held.block));
    state.blocks[id] = { documentId: err.documentId, block: first!, serverRevision: held?.serverRevision ?? null, deleted: false };
    items.push({ opId: retryId(err.opId), documentId: err.documentId, blockId: id, fields: ["content", "position"] });
    if (rest.length) below(rest);
    return false;
  });
  if (items.length) {
    // Retried ops get a fresh rank only when theirs wouldn't be taken; otherwise they're sent as they are.
    const needRank = items.filter((i) => !usableRank(state.blocks[i.blockId]!.block.rank));
    const asIs = items.filter((i) => usableRank(state.blocks[i.blockId]!.block.rank));
    for (const i of asIs) {
      const e = state.blocks[i.blockId]!;
      state.pending.push({ opId: i.opId, kind: "block.upsert", documentId: i.documentId, block: clone(e.block), baseRevision: e.serverRevision, fields: i.fields });
    }
    if (needRank.length) requeueReranked(state, needRank);
  }
  for (const m of more) addAfter(state, m.documentId, state.blocks[m.blockId]!.block, m.blocks, m.seed);
  // A page before what's in it, and before newer changes to it.
  if (pages.length) state.pending = [...pages, ...state.pending];
  return state;
}

function hasOutstandingExcept(state: SyncState, blockId: string, opId: string): boolean {
  return [...state.pending, ...state.inflight].some((op) => op.opId !== opId && opBlockId(op) === blockId);
}

/**
 * Same content as written, ignoring the labels of links to other pages: those are served as each reader may
 * see them (the current title, or a neutral label), not as stored.
 */
function sameWrittenContent(a: WireBlock, b: WireBlock): boolean {
  const unlabel = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(unlabel);
    if (!value || typeof value !== "object") return value;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) if (!(k === "label" && (value as { type?: unknown }).type === "pageLink")) out[k] = unlabel(v);
    return out;
  };
  const written = (block: WireBlock) => {
    const props = { ...(block.props as Record<string, unknown>) };
    // (A toggle's open or closed state is merged on its own, last writer wins: not text that could be lost.)
    delete props.collapsed;
    if (block.type === "page") {
      delete props.titleCache;
      delete props.iconCache;
    }
    return canonicalJson({ t: block.type, x: unlabel(block.text), p: unlabel(props) });
  };
  return written(a) === written(b);
}

function stripRevision(b: WireBlock): WireBlock {
  const c = clone(b);
  delete c.revision;
  return c;
}

export function batchFailed(prev: SyncState, reason: "network" | "unauthenticated" | "server"): SyncState {
  const state = { ...prev, pending: [...prev.inflight, ...prev.pending], inflight: [] };
  if (reason === "unauthenticated") state.authRequired = true;
  if (reason === "network") state.connection = "offline";
  return state;
}

/** Dismisses surfaced errors (after the person has seen them). */
export function clearErrors(prev: SyncState, opIds?: string[]): SyncState {
  return { ...prev, errors: opIds ? prev.errors.filter((e) => !opIds.includes(e.opId)) : [] };
}

export function authRefreshed(prev: SyncState): SyncState {
  return { ...prev, authRequired: false };
}

export interface RemoteRow {
  documentId: string;
  block: WireBlock;
  deleted: boolean;
}

/** A server row arrived via subscription or pull. Local unsent work always wins until acknowledged. */
export function remoteUpdate(prev: SyncState, input: RemoteRow): SyncState {
  return remoteUpdates(prev, [input]);
}

/**
 * Several server rows at once (a document's subscription), with the same result as applying them one by
 * one through `remoteUpdate`. The state is copied once for the whole batch, and only its block map: a
 * deep copy per row made a large account cost blocks × rows to reconcile.
 */
export function remoteUpdates(prev: SyncState, inputs: readonly RemoteRow[]): SyncState {
  let state: SyncState | null = null;
  // Rows never change the queues, so what's outstanding is the same for every row.
  let outstanding: Set<string> | null = null;
  for (const input of inputs) {
    const rev = input.block.revision ?? 0;
    const existing = (state ?? prev).blocks[input.block.id];
    if (existing && existing.serverRevision !== null && existing.serverRevision >= rev) continue;
    outstanding ??= new Set([...prev.pending, ...prev.inflight].flatMap((op) => opBlockId(op) ?? []));
    if (outstanding.has(input.block.id)) {
      // What this device wrote is kept, but where the block is follows the server when nothing queued here
      // moves it (only its text is being edited). The server re-spaces a list's ranks now and then: every
      // sibling got its new rank and the line being typed in kept its old one, so it sorted somewhere else and
      // jumped under the caret, and a line added then stayed in the wrong place for good.
      if (existing && !input.deleted && !existing.deleted && (existing.block.parentId !== input.block.parentId || existing.block.rank !== input.block.rank)) {
        const moves = [...prev.pending, ...prev.inflight].some((op) => opBlockId(op) === input.block.id && (op.kind !== "block.upsert" || op.fields.includes("position")));
        if (!moves) {
          state ??= { ...prev, blocks: { ...prev.blocks } };
          state.blocks[input.block.id] = { ...existing, block: { ...existing.block, parentId: input.block.parentId, rank: input.block.rank } };
        }
      }
      continue;
    }
    state ??= { ...prev, blocks: { ...prev.blocks } };
    const b = clone(input.block);
    delete b.revision;
    state.blocks[b.id] = { documentId: input.documentId, block: b, serverRevision: rev, deleted: input.deleted };
  }
  return state ?? prev;
}

export function queueUpload(prev: SyncState, input: { uploadId: string; documentId: string; blockId: string }): SyncState {
  const state = clone(prev);
  state.uploads.push({ ...input, attempts: 0, state: "queued" });
  return state;
}

export function uploadFailed(prev: SyncState, uploadId: string, why: { storageFull?: boolean } = {}): SyncState {
  const state = clone(prev);
  const u = state.uploads.find((x) => x.uploadId === uploadId);
  if (u) {
    u.attempts += 1;
    u.state = "failed";
    if (why.storageFull) u.full = true;
    else delete u.full;
  }
  return state;
}

export function uploadCompleted(prev: SyncState, input: { uploadId: string; fileId: string }): SyncState {
  const state = clone(prev);
  const u = state.uploads.find((x) => x.uploadId === input.uploadId);
  if (!u) return state;
  u.state = "done";
  const entity = state.blocks[u.blockId];
  if (entity) entity.block.props = { ...entity.block.props, fileId: input.fileId };
  for (const op of state.pending) {
    if (op.kind === "block.upsert" && op.blockedBy === input.uploadId) {
      op.block = clone(entity?.block ?? op.block);
      delete op.blockedBy;
    }
  }
  state.uploads = state.uploads.filter((x) => x.state !== "done");
  return state;
}

export function resolveConflict(
  prev: SyncState,
  input: { conflictId: string; choice: "theirs" | "mine" | "both"; opId: string; newBlockId?: string; newRank?: string },
): SyncState {
  const record = prev.conflicts.find((c) => c.id === input.conflictId);
  if (!record) return prev;
  let state = clone(prev);
  state.conflicts = state.conflicts.filter((c) => c.id !== input.conflictId);
  if (input.choice === "theirs") {
    // Their text, but where the person put it meanwhile.
    const server = state.blocks[record.blockId];
    if (record.moved && server && !server.deleted) {
      return localUpsert(state, {
        opId: input.opId,
        documentId: record.documentId,
        block: { ...server.block, parentId: record.client.parentId, rank: record.client.rank },
        fields: ["position"],
      });
    }
    return state;
  }
  // Deleted here, edited elsewhere: "mine" deletes it after all; there's nothing to keep twice.
  if (record.reason === "edited") {
    return input.choice === "mine" ? localDelete(state, { opId: input.opId, documentId: record.documentId, blockId: record.blockId }) : state;
  }
  if (input.choice === "mine") {
    if (record.reason === "deleted") {
      state = localRestore(state, { opId: `${input.opId}-restore`, documentId: record.documentId, blockId: record.blockId });
    }
    const current = state.blocks[record.blockId]?.block ?? record.server ?? record.client;
    return localUpsert(state, {
      opId: input.opId,
      documentId: record.documentId,
      block: record.moved ? record.client : { ...record.client, parentId: current.parentId, rank: current.rank },
      fields: record.moved ? ["content", "position"] : ["content"],
    });
  }
  if (!input.newBlockId || !input.newRank) throw new Error("keep both requires newBlockId and newRank");
  const base = state.blocks[record.blockId]?.block ?? record.client;
  return localUpsert(state, {
    opId: input.opId,
    documentId: record.documentId,
    block: { ...record.client, id: input.newBlockId, parentId: base.parentId, rank: input.newRank },
    fields: ["content", "position"],
  });
}

export function syncStatus(state: SyncState): SyncStatus {
  if (state.conflicts.length) return "conflict";
  if (state.errors.length || state.authRequired) return "error";
  if (state.connection === "offline") return "offline";
  if (state.inflight.length) return "syncing";
  if (state.pending.length || state.uploads.length) return "saving";
  return "saved";
}

/** Canonical projection used by contract tests (identical in Swift). */
export function canonicalSyncState(state: SyncState): string {
  return canonicalJson({
    blocks: Object.fromEntries(
      Object.entries(state.blocks)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([id, e]) => [id, { block: e.block, deleted: e.deleted, documentId: e.documentId, serverRevision: e.serverRevision }]),
    ),
    pending: state.pending.map((op) => opSummary(op)),
    inflight: state.inflight.map((op) => opSummary(op)),
    conflicts: state.conflicts.map((c) => ({ blockId: c.blockId, client: c.client, id: c.id, reason: c.reason })),
    errors: state.errors.map(({ block: _b, documentId: _d, revertedTo: _r, patch: _p, baseRevision: _v, document: _c, ...e }) => e),
    uploads: state.uploads,
    connection: state.connection,
    authRequired: state.authRequired,
    status: syncStatus(state),
  });
}

function opSummary(op: SyncOp): Record<string, unknown> {
  const base: Record<string, unknown> = { opId: op.opId, kind: op.kind };
  if (op.kind === "block.upsert") {
    base.blockId = op.block.id;
    base.baseRevision = op.baseRevision;
    base.fields = op.fields;
    if (op.blockedBy) base.blockedBy = op.blockedBy;
  } else if (op.kind === "block.delete") {
    base.blockId = op.blockId;
    base.baseRevision = op.baseRevision;
  } else if (op.kind === "block.restore") {
    base.blockId = op.blockId;
  }
  return base;
}
