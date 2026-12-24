// Moves a note from one place to another (your Personal, a workspace): the note itself, so it keeps its id
// and with it its links, comments, versions and history. Everything that belongs to a place (lib/scope.ts)
// and hangs off the note goes with it, along with its sub-pages, its collections' rows and the synced content
// only it shows. What belonged to the old place stays there:
//
// - who it was shared with: grants, invitations and public links end (a restricted page stays restricted);
// - tags are matched by name with the new place's own, and made there when it has none by that name;
// - a to-do given to someone who can't open the new place is no longer theirs, and their stars go;
// - Foli AI's index and graph of it are dropped, and built again there if that place has them;
// - its sub-pages in Trash stay in the Trash they're in, each on its own there;
// - a theme its new place doesn't include falls back to Plain. A daily note becomes an ordinary note.
//
// Devices learn of it from both sides: a tombstone where it was, and new sequence numbers where it is.
//
// `planMove` reads everything first and refuses without writing anything, so a folder's move can leave one
// note behind and go on (convex/moves.ts). End-to-end encrypted notes can't move: their keys belong to the
// place, and the server can't open them.
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { rankBetween } from "@folevi/editor-schema";
import { canDeletePermanently } from "../documents";
import { dropPublishedCopies } from "../e2ee/links";
import { removeMirrors } from "../e2ee/mirrors";
import { ensureTag } from "../organization";
import { accessAtLeast, documentAccess, documentAccessInfo, membership } from "./auth";
import { dropNoteGraph } from "./ai/graphStore";
import { queueIndex } from "./ai/indexing";
import { adjustDocumentCount } from "./create";
import { canBeAssigned, DEFAULTS, lastRootRank, refreshDerived } from "./documents";
import { writeTombstone } from "./e2ee/sealedWrites";
import { spaceE2ee } from "./e2ee/state";
import { settlePending } from "./editSettle";
import { adjustStorageUsed, assertStorageFor, storageChargeFor, storageUsage } from "./entitlements";
import { releaseNoteFile } from "./fileCopies";
import { bump } from "./metrics";
import { coverFor } from "./noteThemes";
import { insertScoped, rescope, sameScope, sameScopeRows, scopeOfRow, type Scope } from "./scope";
import { nextSeq, nextSeqs } from "./seq";
import { syncedReferences } from "./syncedRefs";

/** One note's move at most: its pages, the rows that go with them and their size (Convex's limits, with room). */
export const MAX_MOVE_PAGES = 80;
/** Database calls in one function (Convex stops at 4,096, and every row changed is one), leaving some for the rest. */
export const MAX_CALLS = 3600;
const MAX_ROWS = MAX_CALLS;
/** Convex takes 4 MiB of writes a second on the smaller plans. */
export const MAX_BYTES = 3_000_000;

type DocId = Id<"documents">;

/** What a move costs so far, for a folder's batches. */
export interface MoveCost {
  /** Rows read, and their size. */
  rows: number;
  bytes: number;
  /** Database calls: made while planning, and once planned, those of the whole move. */
  calls: number;
}

class TooBig extends Error {}

const utf8 = new TextEncoder();

/** Everything of one page that a move writes, read up front. */
interface PageRows {
  doc: Doc<"documents">;
  blocks: Doc<"blocks">[];
  /** Rows that only change place. */
  plain: Id<"tasks" | "studyCards" | "documentLinks" | "documentSnapshots" | "commentThreads" | "comments" | "fileTexts">[];
  tasks: Doc<"tasks">[];
  collections: Doc<"collections">[];
  files: Doc<"files">[];
  tags: Doc<"documentTags">[];
  /** Rows of one person each: kept for those who can still open the note. */
  people: Doc<"stars" | "recentHidden" | "noteSubscriptions" | "aiSuggestionDismissals">[];
  recents: Doc<"recents">[];
  drop: Id<"documentPermissions" | "aiChunks" | "aiIndexState" | "e2eeNoteKeys" | "e2eeRecords" | "e2eeReminders" | "e2eePendingGrants">[];
  invites: Doc<"pageInvites">[];
  links: Doc<"publicLinks">[];
  notifications: Doc<"notifications">[];
  /** It shows synced content that stays where it is. */
  leavesSynced: boolean;
}

export interface MovePlan {
  root: Doc<"documents">;
  from: Scope;
  to: Scope;
  pages: PageRows[];
  /** Sub-pages in Trash, which stay: the top one of each branch, and whether something above restricts it. */
  stays: { doc: Doc<"documents">; restricted: boolean }[];
  /** Encryption was set up in the old place at some time. */
  hadE2ee: boolean;
  /** The root was under a restriction (its own, or a page's above it). */
  restricted: boolean;
  cost: MoveCost;
}

/** Rows of an async iterable, counted against the move's limits as they're read. */
async function take<T>(cost: MoveCost, rows: AsyncIterable<T>): Promise<T[]> {
  cost.calls++;
  const out: T[] = [];
  for await (const r of rows) {
    cost.rows++;
    cost.bytes += utf8.encode(JSON.stringify(r, (_k, x: unknown) => (typeof x === "bigint" || x instanceof ArrayBuffer ? 0 : x))).length;
    if (cost.rows > MAX_ROWS || cost.bytes > MAX_BYTES) throw new TooBig();
    out.push(r);
  }
  return out;
}

/** What encryption left behind on a note that isn't encrypted any more. */
async function sealedLeftovers(ctx: MutationCtx, id: DocId, cost: MoveCost) {
  const db = ctx.db;
  return [
    ...(await take(cost, db.query("e2eeNoteKeys").withIndex("by_document", (q) => q.eq("documentId", id)))),
    // Each person's sealed study schedule stays: only their own device can put it back (e2ee.migrate.restoreStudy).
    ...(await take(cost, db.query("e2eeRecords").withIndex("by_document", (q) => q.eq("documentId", id)))).filter((r) => r.kind !== "studyReview"),
    ...(await take(cost, db.query("e2eeReminders").withIndex("by_document_block", (q) => q.eq("documentId", id)))),
    ...(await take(cost, db.query("e2eePendingGrants").withIndex("by_document", (q) => q.eq("documentId", id)))),
  ];
}

async function readPage(ctx: MutationCtx, doc: Doc<"documents">, hadE2ee: boolean, cost: MoveCost): Promise<PageRows> {
  const db = ctx.db;
  const id = doc._id;
  const blocks = await take(cost, db.query("blocks").withIndex("by_document", (q) => q.eq("documentId", id)));
  const tasks = await take(cost, db.query("tasks").withIndex("by_document", (q) => q.eq("documentId", id)));
  const links = await take(cost, db.query("documentLinks").withIndex("by_source", (q) => q.eq("sourceDocumentId", id)));
  const threads = await take(cost, db.query("commentThreads").withIndex("by_document", (q) => q.eq("documentId", id)));
  const plain: PageRows["plain"] = [...tasks, ...links, ...threads].map((r) => r._id);
  for (const t of threads) plain.push(...(await take(cost, db.query("comments").withIndex("by_thread", (q) => q.eq("threadId", t._id)))).map((c) => c._id));
  plain.push(...(await take(cost, db.query("studyCards").withIndex("by_document", (q) => q.eq("documentId", id)))).map((r) => r._id));
  plain.push(...(await take(cost, db.query("documentSnapshots").withIndex("by_document", (q) => q.eq("documentId", id)))).map((r) => r._id));
  plain.push(...(await take(cost, db.query("fileTexts").withIndex("by_document_block", (q) => q.eq("documentId", id)))).map((r) => r._id));
  return {
    doc,
    blocks,
    plain,
    tasks,
    collections: await take(cost, db.query("collections").withIndex("by_document", (q) => q.eq("documentId", id))),
    files: await take(cost, db.query("files").withIndex("by_document", (q) => q.eq("documentId", id))),
    tags: await take(cost, db.query("documentTags").withIndex("by_document", (q) => q.eq("documentId", id))),
    people: [
      ...(await take(cost, db.query("stars").withIndex("by_document", (q) => q.eq("documentId", id)))),
      ...(await take(cost, db.query("recentHidden").withIndex("by_document", (q) => q.eq("documentId", id)))),
      ...(await take(cost, db.query("noteSubscriptions").withIndex("by_document_mode", (q) => q.eq("documentId", id)))),
      ...(await take(cost, db.query("aiSuggestionDismissals").withIndex("by_document", (q) => q.eq("documentId", id)))),
    ],
    recents: await take(cost, db.query("recents").withIndex("by_document", (q) => q.eq("documentId", id))),
    drop: [
      ...(await take(cost, db.query("documentPermissions").withIndex("by_document", (q) => q.eq("documentId", id)))),
      ...(await take(cost, db.query("aiChunks").withIndex("by_document", (q) => q.eq("documentId", id)))),
      ...(await take(cost, db.query("aiIndexState").withIndex("by_document", (q) => q.eq("documentId", id)))),
      ...(hadE2ee ? await sealedLeftovers(ctx, id, cost) : []),
    ].map((r) => r._id),
    invites: await take(cost, db.query("pageInvites").withIndex("by_document", (q) => q.eq("documentId", id))),
    links: await take(cost, db.query("publicLinks").withIndex("by_document", (q) => q.eq("documentId", id))),
    notifications: await take(cost, db.query("notifications").withIndex("by_document", (q) => q.eq("documentId", id))),
    leavesSynced: false,
  };
}

/** The pages under a note that go with it, parents first, and those in Trash, which stay with what's under them. */
async function pagesUnder(ctx: MutationCtx, root: Doc<"documents">, rootRestricted: boolean): Promise<{ below: Doc<"documents">[]; stays: MovePlan["stays"] }> {
  const below: Doc<"documents">[] = [];
  const stays: MovePlan["stays"] = [];
  const queue = [{ id: root._id, restricted: rootRestricted }];
  while (queue.length && below.length < MAX_MOVE_PAGES) {
    const at = queue.shift()!;
    const kids = await ctx.db
      .query("documents")
      .withIndex("by_parent", (q) => q.eq("parentDocumentId", at.id))
      .collect();
    for (const doc of kids) {
      const restricted = at.restricted || doc.accessMode === "restricted";
      if (doc.inTrash) stays.push({ doc, restricted });
      else {
        below.push(doc);
        queue.push({ id: doc._id, restricted });
      }
    }
  }
  return { below, stays };
}

/** The synced content the pages show: what only they show goes with them; the rest stays where it is. */
async function syncedWith(ctx: MutationCtx, pages: PageRows[], cost: MoveCost): Promise<Doc<"documents">[]> {
  const moving = new Set<string>(pages.map((p) => p.doc._id));
  const seen = new Map<string, boolean>();
  const out: Doc<"documents">[] = [];
  for (const page of pages) {
    for (const b of page.blocks) {
      const sourceId = (b.props as { sourceId?: unknown } | null)?.sourceId;
      if (b.type !== "synced" || b.deletedAt !== undefined || typeof sourceId !== "string") continue;
      if (!seen.has(sourceId)) {
        const source = await ctx.db
          .query("documents")
          .withIndex("by_public_id", (q) => q.eq("publicId", sourceId))
          .unique();
        const refs = source ? await syncedReferences(ctx, source) : [];
        cost.calls += 2 + refs.length;
        const goes = Boolean(source && source.kind === "synced" && source.sealedAt === undefined && sameScopeRows(source, page.doc) && refs.every((r) => moving.has(r.note._id)));
        if (goes) out.push(source!);
        seen.set(sourceId, goes);
      }
      if (!seen.get(sourceId)) page.leavesSynced = true;
    }
  }
  return out;
}

/** Both places draw on the same free storage (one owner's Personal and free workspaces): moving changes nothing. */
async function sharedPool(ctx: MutationCtx, from: Scope, to: Scope, actor: Id<"profiles">): Promise<boolean> {
  const a = await storageUsage(ctx, from, actor);
  const b = await storageUsage(ctx, to, actor);
  return a.rule === "shared_free" && b.rule === "shared_free" && a.profileId !== undefined && a.profileId === b.profileId;
}

/** About how many database calls `moveNote` makes for these pages (counted on a real deployment, rounded up). */
function callsToMove(pages: PageRows[], stays: number): number {
  let n = 40 + stays * 3;
  for (const p of pages) {
    n += 20 + p.blocks.length + p.plain.length + p.collections.length + p.drop.length + p.invites.length + p.links.length;
    n += p.files.length * 8 + p.tags.length * 3;
    // Each asks whether someone can still open the note.
    n += (p.people.length + p.recents.length + p.notifications.length + p.tasks.filter((t) => t.assigneeId).length) * 8;
  }
  return n;
}

/** Reads all a move needs, or says why the note can't go. Writes nothing (an edit still settling is saved). */
export async function planMove(ctx: MutationCtx, profile: Doc<"profiles">, found: Doc<"documents">, to: Scope): Promise<{ plan: MovePlan } | { problem: string; cost: MoveCost }> {
  const cost: MoveCost = { rows: 0, bytes: 0, calls: 0 };
  const no = (problem: string) => ({ problem, cost });
  const from = scopeOfRow(found);
  if (sameScope(from, to)) return no("This note is already there.");
  if (found.inTrash) return no("Restore this note from Trash before moving it.");
  if (found.kind === "collectionRow") return no("This page is a row of a collection. Move the note the collection is in instead.");
  if (found.kind === "synced") return no("Not found.");
  // Its people lose it, as when it's deleted there: the same people may do it.
  const info = await documentAccessInfo(ctx, profile, found);
  if (!(await canDeletePermanently(ctx, profile, found, info.access))) return no("You can't move this note out of here. Only the person who made it, or someone who manages it, can. You can copy it instead.");
  const { below, stays } = await pagesUnder(ctx, found, info.restricted);
  if (below.length + 1 > MAX_MOVE_PAGES) return no(`A note can move with up to ${MAX_MOVE_PAGES} pages. Move its sub-pages one at a time first.`);
  if ([found, ...below].some((d) => d.sealedAt !== undefined || d.sealing !== undefined || d.locked || d.lockedVia !== undefined)) return no("Encrypted notes can't move to another place. Copy it there instead.");
  // Encryption was set up here at some time (it keeps its row): only then can it have left anything.
  const hadE2ee = (await spaceE2ee(ctx, from)) !== null;
  try {
    const pages: PageRows[] = [];
    for (const d of [found, ...below]) {
      await settlePending(ctx, d._id);
      pages.push(await readPage(ctx, (await ctx.db.get(d._id))!, hadE2ee, cost));
    }
    for (const source of await syncedWith(ctx, pages, cost)) pages.push(await readPage(ctx, source, hadE2ee, cost));
    const files = pages.flatMap((p) => p.files).filter((f) => f.status === "ready");
    const bytes = [...new Map(files.map((f) => [f.storageId, f.size])).values()].reduce((n, x) => n + x, 0);
    if (bytes > 0 && !(await sharedPool(ctx, from, to, profile._id))) {
      const problem = await assertStorageFor(ctx, to, bytes, profile._id);
      if (problem) return no(problem);
    }
    cost.calls += callsToMove(pages, stays.length);
    if (cost.calls > MAX_CALLS) throw new TooBig();
    return { plan: { root: pages[0]!.doc, from, to, pages, stays, hadE2ee, restricted: info.restricted, cost } };
  } catch (e) {
    if (e instanceof TooBig) return no("This note is too long to move. Move its sub-pages one at a time first, or copy it instead.");
    throw e;
  }
}

/** Moves what `planMove` read. `folderId` is a folder of the new place (none: Drafts). */
export async function moveNote(ctx: MutationCtx, profile: Doc<"profiles">, plan: MovePlan, folderId: Id<"folders"> | undefined): Promise<Doc<"documents">> {
  const { root, from, to, pages } = plan;
  const place = rescope(to);
  const now = Date.now();
  const gone = await nextSeq(ctx, from);
  // 1. The note rows, so everything after this asks about access in the new place.
  const moving = new Set<DocId>(pages.map((p) => p.doc._id));
  const seqs = new Map<DocId, (old: number) => number>();
  // Restricted itself or under a page that is (parents come first): its id isn't for everyone there to see.
  const hidden = new Set<DocId>();
  for (const page of pages) {
    const d = page.doc;
    const isRoot = d._id === root._id;
    if (d.accessMode === "restricted" || (isRoot ? plan.restricted : d.parentDocumentId && hidden.has(d.parentDocumentId))) hidden.add(d._id);
    // The block changes keep their order: old numbers, closed up, after everything the new place has. And after
    // everything they had: a device with the note open or kept asks for changes since the last number it saw.
    const old = [...new Set(page.blocks.map((b) => b.seq))].sort((a, b) => a - b);
    const first = await nextSeqs(ctx, to, old.length + 1, Math.max(d.seq, old.at(-1) ?? 0));
    const at = new Map(old.map((s, i) => [s, first + i]));
    // For a mark between two changes (how far someone had seen): the newest change at or before it.
    seqs.set(d._id, (s) => at.get(s) ?? (old.some((x) => x <= s) ? first + old.filter((x) => x <= s).length - 1 : 0));
    const cover = await movedCover(ctx, d, moving);
    const daily = d.kind === "daily";
    await ctx.db.patch(d._id, {
      ...place,
      ...(isRoot ? { parentDocumentId: undefined, folderId: d.kind === "template" ? undefined : folderId, rank: rankBetween(await lastRootRank(ctx, to), null) } : d.folderId !== undefined ? { folderId: undefined } : {}),
      ...(daily ? { kind: "document" as const, dailyDate: undefined, dailyOwnerId: undefined } : {}),
      // Restrictions are a workspace's: in Personal everything is its owner's.
      accessMode: to.kind === "personal" ? "workspace" : isRoot && plan.restricted ? "restricted" : d.accessMode,
      cover: await coverFor(ctx, to, cover),
      seq: first + old.length,
      revision: d.revision + 1,
    });
    await writeTombstone(ctx, from, "document", d.publicId, gone, hidden.has(d._id));
  }
  await leaveInTrash(ctx, plan.stays, gone);
  const counted = pages.filter((p) => p.doc.kind !== "synced").length;
  await adjustDocumentCount(ctx, from, -counted);
  await adjustDocumentCount(ctx, to, counted);

  // 2. What hangs off each.
  const tags = new Map<string, Id<"tags">>();
  const blobs = new Set<string>();
  for (const page of pages) {
    const doc = (await ctx.db.get(page.doc._id))!;
    const seqOf = seqs.get(doc._id)!;
    for (const b of page.blocks) await ctx.db.patch(b._id, { ...place, seq: seqOf(b.seq) });
    for (const id of page.plain) await ctx.db.patch(id, place);
    for (const c of page.collections) await ctx.db.patch(c._id, { ...place, seq: doc.seq });
    for (const id of page.drop) await ctx.db.delete(id);
    // Readable copies encryption made of the note, before its files change place (they may be among them).
    if (plan.hadE2ee) {
      await removeMirrors(ctx, doc._id);
      await dropPublishedCopies(ctx, doc._id);
    }
    for (const i of page.invites) await ctx.db.patch(i._id, { ...place, ...(i.status === "pending" ? { status: "revoked" as const } : {}) });
    for (const l of page.links) await ctx.db.patch(l._id, { ...place, revokedAt: l.revokedAt ?? now });
    await moveTags(ctx, page.tags, to, tags);
    await moveFiles(ctx, page.files, to, profile, blobs);
    // Reached the note through what ended above, or through the old place: whatever was theirs on it goes.
    const opens = new Map<Id<"profiles">, boolean>();
    const canOpen = async (id: Id<"profiles">) => {
      if (!opens.has(id)) {
        const p = await ctx.db.get(id);
        opens.set(id, p !== null && accessAtLeast(await documentAccess(ctx, p, doc), "read"));
      }
      return opens.get(id)!;
    };
    for (const r of page.people) await ((await canOpen(r.profileId)) ? ctx.db.patch(r._id, place) : ctx.db.delete(r._id));
    for (const r of page.recents) {
      if (!(await canOpen(r.profileId))) await ctx.db.delete(r._id);
      else await ctx.db.patch(r._id, { ...place, ...(r.seenSeq !== undefined ? { seenSeq: seqOf(r.seenSeq) } : {}), ...(r.awaySeq !== undefined ? { awaySeq: seqOf(r.awaySeq) } : {}) });
    }
    for (const n of page.notifications) await ((await canOpen(n.profileId)) ? ctx.db.patch(n._id, { workspaceId: place.workspaceId }) : ctx.db.delete(n._id));
    for (const task of page.tasks) if (task.assigneeId && !(await canBeAssigned(ctx, task.assigneeId, doc))) await ctx.db.patch(task._id, { assigneeId: undefined });
    await dropNoteGraph(ctx, doc._id);
    // Synced content that stayed in the old place isn't part of this note's text for everyone here.
    if (page.leavesSynced) await refreshDerived(ctx, doc);
    await queueIndex(ctx, doc);
  }

  // 3. Whoever moved it still opens it and every page under it, as before (canDeletePermanently asked): a
  // restricted page's people are its own, and they may not have made it. Parents first, whose grant reaches down.
  if (to.kind === "workspace" && (await membership(ctx, profile._id, to.workspaceId))) {
    for (const { doc } of pages) {
      if (doc._id !== root._id && doc.accessMode !== "restricted") continue;
      const moved = (await ctx.db.get(doc._id))!;
      if (accessAtLeast(await documentAccess(ctx, profile, moved), "write")) continue;
      await insertScoped(ctx, "documentPermissions", to, { documentId: doc._id, profileId: profile._id, role: "editor", grantedBy: profile._id, createdAt: now });
    }
  }
  return (await ctx.db.get(root._id))!;
}

/**
 * Sub-pages in Trash stay where they are, out from under the note that leaves: restored, they come back at the
 * top level. Never opened up by it (the restriction above them becomes their own), and a collection's row
 * becomes an ordinary page, since its collection went.
 */
async function leaveInTrash(ctx: MutationCtx, stays: MovePlan["stays"], seq: number): Promise<void> {
  for (const { doc, restricted } of stays) {
    const row = doc.kind === "collectionRow";
    if (row) {
      for (const r of await ctx.db.query("collectionRows").withIndex("by_document", (q) => q.eq("documentId", doc._id)).collect()) {
        for (const x of await ctx.db.query("collectionValues").withIndex("by_row", (q) => q.eq("rowId", r._id)).collect()) await ctx.db.delete(x._id);
        await ctx.db.delete(r._id);
      }
    }
    await ctx.db.patch(doc._id, {
      parentDocumentId: undefined,
      folderId: undefined,
      ...(row ? { kind: "document" as const } : {}),
      ...(restricted && doc.workspaceId ? { accessMode: "restricted" as const } : {}),
      seq,
      revision: doc.revision + 1,
    });
  }
}

/** The theme a moved note can keep: an image that comes along with it, or anything that isn't one. */
async function movedCover(ctx: MutationCtx, doc: Doc<"documents">, moving: ReadonlySet<DocId>): Promise<Doc<"documents">["cover"]> {
  if (doc.cover.kind !== "image" || !doc.cover.value) return doc.cover;
  const file = await ctx.db
    .query("files")
    .withIndex("by_public_id", (q) => q.eq("publicId", doc.cover.value!))
    .unique();
  return file?.documentId && moving.has(file.documentId) ? doc.cover : DEFAULTS.cover;
}

/** The note's tags, as the new place's own tags of the same names. */
async function moveTags(ctx: MutationCtx, rows: Doc<"documentTags">[], to: Scope, known: Map<string, Id<"tags">>): Promise<void> {
  const have = new Set<string>();
  for (const row of rows) {
    if (!known.has(row.tagId)) {
      const tag = await ctx.db.get(row.tagId);
      if (tag && !tag.sealedName) known.set(row.tagId, (await ensureTag(ctx, to, tag.name, tag.color))._id);
    }
    const tagId = known.get(row.tagId);
    if (!tagId || have.has(tagId)) await ctx.db.delete(row._id);
    else await ctx.db.patch(row._id, { ...rescope(to), tagId });
    if (tagId) have.add(tagId);
  }
}

/** The note's files: their storage is given back to the old place and counted in the new one, once per stored file. */
async function moveFiles(ctx: MutationCtx, files: Doc<"files">[], to: Scope, profile: Doc<"profiles">, blobs: Set<string>): Promise<void> {
  for (const { _id } of files) {
    const file = await ctx.db.get(_id);
    if (!file) continue; // made for a published copy, which is gone
    if (file.status !== "ready") {
      await ctx.db.patch(file._id, rescope(to));
      continue;
    }
    await releaseNoteFile(ctx, file);
    // A row sharing bytes that another file of this move already counts goes on sharing them.
    const shares = blobs.has(file.storageId);
    blobs.add(file.storageId);
    const chargedTo = !shares && to.kind === "workspace" ? await storageChargeFor(ctx, to.workspaceId, profile._id, file.documentId) : undefined;
    await ctx.db.patch(file._id, { ...rescope(to), chargedTo, sharesBlob: shares ? true : undefined });
    if (shares) continue;
    await adjustStorageUsed(ctx, to, file.size, chargedTo);
    await bump(ctx, "storage_bytes", file.size);
  }
}

