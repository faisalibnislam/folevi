// Proposed changes (Changes, "Proposed"; docs/research/2026-10-14-competitive-analysis.md 9.1): a person can ask
// to review what connected apps change in their existing notes before it happens (Settings > Connected apps,
// profiles.reviewAppEdits). With that on, an app's change to an existing note's words, or a note or folder it
// deletes, is stored here instead of made, the app is told it's waiting for review, and the person hears about it in
// the bell. Publishing a note or inviting someone always waits, whatever the setting: that can't be taken back once
// someone has looked. Creating notes, tasks and folders stays direct, and so do names, moves and tags, and a task's
// own changes (complete_task, update_task).
//
//   list, count: the person's pending proposals (Changes, and its count in the sidebar).
//   accept:      makes the change as the app would have (the sync engine as its device, marked as the app's,
//                a version saved first). An append goes at the end of the note as it is now; an edit only if the
//                lines it changes are still as they were. Only the person whose app proposed it, while they can.
//   reject:      leaves everything as it is.
//   statusOf:    what became of one, for the app that asked (get_change).
//   sweep:       hourly, pending proposals past their 14 days expire; decided ones go after 30 days.
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { query } from "./_generated/server";
import { internalMutation, mutation } from "./lib/functions";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { LIMITS, plainText, rankSequence, ulid, type InlineNode, type NoteChanges, type SyncOp, type WireBlock } from "@folevi/editor-schema";
import { accessAtLeast, assertWritable, documentAccess, requireProfile } from "./lib/auth";
import { fail } from "./lib/errors";
import { liveBlocks } from "./lib/documents";
import { ReaderLabels } from "./lib/linkLabels";
import { MAX_BATCH, SyncEngine } from "./lib/syncEngine";
import { latestBlockSeq, restoreVersion, seenMark, setTrashState, snapshot } from "./documents";
import { deleteFolderAs } from "./organization";
import { grantAs, publishPrepared, type PreparedLink } from "./sharing";
import { decideHeld, inboxStatus } from "./e2ee/inbox";
import { clearProposalWords } from "./lib/proposalWords";
import { dropProposedFile } from "./lib/apps/unusedFiles";
import type { Writer } from "./mcp";
import type { ShareRole } from "./lib/auth";
import { failE2ee, isSealed } from "./lib/e2ee/state";

/** How long a proposal waits for the person before it expires. */
export const PROPOSAL_TTL = 14 * 24 * 60 * 60_000;
/** Decided and expired proposals are kept this long (then deleted by the sweep). */
const KEEP_DECIDED = 30 * 24 * 60 * 60_000;
/** Pending proposals listed at most. */
const MAX_LISTED = 50;

/** What the app hears when its change waits for review. */
export const PROPOSED_MESSAGE = "Proposed for review; the person will see it in Folevi's Changes page, where they can accept or reject it.";
/** What accepting says when the change can't be made on the note as it is now. */
const CANT_APPLY = "This note changed; the proposal can't be applied.";

export interface ProposalSource {
  source: "app" | "ai";
  name: string;
  grantId?: Id<"mcpGrants">;
  tokenId?: Id<"apiTokens">;
  device: string;
  reason: Doc<"proposals">["reason"];
}

/** "Add 2 lines at the end: “Buy milk…”" */
function summarize(blocks: WireBlock[]): string {
  const top = blocks.filter((b) => b.parentId === null).length || blocks.length;
  const first = blocks.map((b) => plainText((b.text ?? []) as InlineNode[]).trim()).find(Boolean) ?? "";
  const excerpt = first.length > 80 ? `${first.slice(0, 79)}…` : first;
  return `Add ${top} ${top === 1 ? "line" : "lines"} at the end${excerpt ? `: “${excerpt}”` : ""}`;
}

/** What an edit proposal keeps besides its new blocks: every line it changes or removes, as it was. */
export interface EditChange {
  writes: { base: number | null; fields: ("content" | "position")[] }[];
  deletes: { id: string; revision: number }[];
  /** The lines before (WireBlock[]), to show what goes. */
  before: WireBlock[];
  /** A file added for this change alone: deleted if it's never made (lib/apps/unusedFiles.ts). */
  addedFile?: string;
}

type Waiting = { proposed: true; status: "pending"; proposalId: string; expiresAt: string; message: string };

/** Bytes one proposal may hold (a Convex document takes 1 MiB). */
const MAX_PROPOSAL = 700_000;
/** Characters of proposals read in one go (Convex reads 16 MiB in one function; the notes they're about need room too). */
const MAX_READ = 6_000_000;

/** Rows in order, up to `limit` or as many as fit in what one function may read. */
async function within(rows: AsyncIterable<Doc<"proposals">>, limit: number, budget: { left: number }): Promise<{ rows: Doc<"proposals">[]; more: boolean }> {
  const out: Doc<"proposals">[] = [];
  for await (const r of rows) {
    out.push(r);
    budget.left -= JSON.stringify([r.blocks, r.change]).length;
    if (out.length >= limit || budget.left <= 0) return { rows: out, more: true };
  }
  return { rows: out, more: false };
}

/**
 * Stores a change for its person to review, and tells them in the bell. A retried request (the same `requestKey`)
 * finds the proposal it made, while that still waits, instead of making another.
 */
export async function propose(
  ctx: MutationCtx,
  profile: Doc<"profiles">,
  what: { doc?: Doc<"documents">; folder?: Doc<"folders">; kind: Doc<"proposals">["kind"]; blocks?: WireBlock[]; change?: unknown; summary: string; title: string },
  from: ProposalSource,
  requestKey: string,
): Promise<Waiting> {
  const waiting = (p: { publicId: string; expiresAt: number }): Waiting => ({ proposed: true, status: "pending", proposalId: p.publicId, expiresAt: new Date(p.expiresAt).toISOString(), message: PROPOSED_MESSAGE });
  const earlier = (
    await ctx.db
      .query("proposals")
      .withIndex("by_request", (q) => q.eq("requestKey", requestKey))
      .take(10)
  ).find((p) => p.profileId === profile._id && p.kind === what.kind && p.documentId === what.doc?._id && p.folderId === what.folder?._id && p.status === "pending" && p.expiresAt > Date.now());
  if (earlier) return waiting(earlier);
  if (JSON.stringify([what.blocks, what.change]).length > MAX_PROPOSAL) fail("limit_exceeded", "That's too much to review at once. Make smaller changes.");
  const now = Date.now();
  const publicId = ulid();
  const expiresAt = now + PROPOSAL_TTL;
  const id = await ctx.db.insert("proposals", {
    publicId,
    profileId: profile._id,
    ...(what.doc ? { documentId: what.doc._id } : {}),
    ...(what.folder ? { folderId: what.folder._id } : {}),
    source: from.source,
    sourceName: from.name.slice(0, 80) || "A connected app",
    ...(from.grantId ? { grantId: from.grantId } : {}),
    ...(from.tokenId ? { tokenId: from.tokenId } : {}),
    device: from.device.slice(0, 64),
    reason: from.reason,
    kind: what.kind,
    blocks: what.blocks ?? [],
    ...(what.change !== undefined ? { change: what.change } : {}),
    summary: what.summary,
    requestKey,
    status: "pending",
    createdAt: now,
    expiresAt,
  });
  const workspaceId = (what.doc ?? what.folder)?.workspaceId;
  await ctx.db.insert("notifications", {
    profileId: profile._id,
    ...(workspaceId ? { workspaceId } : {}),
    kind: "system",
    ...(what.doc ? { documentId: what.doc._id } : {}),
    proposalId: id,
    title: what.title,
    body: what.summary,
    createdAt: now,
  });
  return waiting({ publicId, expiresAt });
}

const sourceName = (from: { name: string }) => from.name.slice(0, 80) || "A connected app";
const proposedIn = (from: { name: string }, doc: Doc<"documents">) => `${sourceName(from)} proposed a change to “${isSealed(doc) ? "an encrypted note" : doc.title || "Untitled"}”. Review it in Changes.`;

/** An append to `doc`, for its person to review. */
export async function proposeAppend(ctx: MutationCtx, profile: Doc<"profiles">, doc: Doc<"documents">, blocks: WireBlock[], from: ProposalSource, requestKey: string): Promise<Waiting> {
  // A sealed note can't hold a plaintext proposal: an app's write to it waits in e2eeInbox for a device
  // (docs/E2EE_DESIGN.md §5.7, e2ee/inbox.ts).
  if (isSealed(doc)) failE2ee("e2ee_device_only");
  return await propose(ctx, profile, { doc, kind: "append", blocks, summary: summarize(blocks), title: proposedIn(from, doc) }, from, requestKey);
}

const sourceOf = (writer: Writer): ProposalSource => ({ source: "app", ...writer.app, device: writer.device, reason: writer.reason });

const lines = (n: number) => `${n} ${n === 1 ? "line" : "lines"}`;

/** Lines of `doc` changed, added and removed, for its person to review. */
export async function proposeEdit(ctx: MutationCtx, profile: Doc<"profiles">, doc: Doc<"documents">, rows: WireBlock[], changes: NoteChanges, writer: Writer, requestKey: string, addedFile?: string): Promise<Waiting> {
  if (isSealed(doc)) failE2ee("e2ee_device_only");
  const byId = new Map(rows.map((r) => [r.id, r]));
  const reworded = changes.writes.filter((w) => w.base !== null && w.fields.includes("content"));
  const moved = changes.writes.filter((w) => w.base !== null && !w.fields.includes("content"));
  const added = changes.writes.filter((w) => w.base === null);
  const change: EditChange = {
    writes: changes.writes.map(({ base, fields }) => ({ base, fields })),
    deletes: changes.deletes.map((id) => ({ id, revision: byId.get(id)?.revision ?? 0 })),
    before: [...reworded.map((w) => byId.get(w.block.id)!), ...changes.deletes.map((id) => byId.get(id)!)].filter(Boolean),
    ...(addedFile ? { addedFile } : {}),
  };
  const parts = [reworded.length ? `change ${lines(reworded.length)}` : "", added.length ? `add ${lines(added.length)}` : "", changes.deletes.length ? `remove ${lines(changes.deletes.length)}` : "", moved.length ? `move ${lines(moved.length)}` : ""].filter(Boolean);
  const said = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0]!;
  return await propose(ctx, profile, { doc, kind: "edit", blocks: changes.writes.map((w) => w.block), change, summary: said[0]!.toUpperCase() + said.slice(1), title: proposedIn(writer.app, doc) }, sourceOf(writer), requestKey);
}

/**
 * An app's change to an encrypted note's words, for its person to review. The words are sealed in the space's inbox
 * (`inboxId`), which their device opens to show them; here there's only that one waits.
 */
export async function proposeSealedEdit(ctx: MutationCtx, profile: Doc<"profiles">, doc: Doc<"documents">, inboxId: string, writer: Writer, requestKey: string): Promise<Waiting> {
  return await propose(ctx, profile, { doc, kind: "edit", change: { inboxId }, summary: "Change the text of this encrypted note", title: proposedIn(writer.app, doc) }, sourceOf(writer), requestKey);
}

const inboxIdOf = (r: Doc<"proposals">) => (r.change as { inboxId?: string } | undefined)?.inboxId;

/**
 * A public link to `doc`, for its person to accept: always, whatever their review setting. Only the link's hash is
 * kept, so a retried request (its answer was lost, and the address with it) gets a new address for the same proposal.
 */
export async function proposePublish(ctx: MutationCtx, profile: Doc<"profiles">, doc: Doc<"documents">, link: PreparedLink, writer: Writer, requestKey: string): Promise<Waiting> {
  const until = link.expiresAt ? ` until ${new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: profile.timeZone || "UTC" }).format(link.expiresAt)}` : "";
  const summary = `Publish this note to the web${until}. Anyone with the link${link.passwordHash ? " and its password" : ""} can read it.`;
  const waiting = await propose(ctx, profile, { doc, kind: "publish", change: { link }, summary, title: `${sourceName(writer.app)} wants to publish “${doc.title || "Untitled"}” to the web. Review it in Changes.` }, sourceOf(writer), requestKey);
  const row = await ctx.db
    .query("proposals")
    .withIndex("by_public_id", (q) => q.eq("publicId", waiting.proposalId))
    .unique();
  if (row?.status === "pending") await ctx.db.patch(row._id, { change: { link }, summary });
  return waiting;
}

const ROLE_WORDS = { viewer: "can view", commenter: "can comment", editor: "can edit" } as Record<string, string>;

/** Someone invited to `doc` by email, for its person to accept: always, whatever their review setting. */
export async function proposeInvite(ctx: MutationCtx, profile: Doc<"profiles">, doc: Doc<"documents">, invite: { email: string; role: ShareRole }, writer: Writer, requestKey: string): Promise<Waiting> {
  return await propose(ctx, profile, { doc, kind: "invite", change: { invite }, summary: `Share this note with ${invite.email} (${ROLE_WORDS[invite.role] ?? invite.role})`, title: `${sourceName(writer.app)} wants to share “${doc.title || "Untitled"}” with someone. Review it in Changes.` }, sourceOf(writer), requestKey);
}

/** An earlier version of `doc` put back, for its person to review. */
export async function proposeRestore(ctx: MutationCtx, profile: Doc<"profiles">, doc: Doc<"documents">, snap: Doc<"documentSnapshots">, writer: Writer, requestKey: string): Promise<Waiting> {
  const at = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: profile.timeZone || "UTC" }).format(snap.createdAt);
  return await propose(ctx, profile, { doc, kind: "restore", change: { snapshotId: snap._id }, summary: `Go back to the version from ${at}`, title: proposedIn(writer.app, doc) }, sourceOf(writer), requestKey);
}

/** `doc` to Trash, for its person to review. */
export async function proposeTrash(ctx: MutationCtx, profile: Doc<"profiles">, doc: Doc<"documents">, writer: Writer, requestKey: string): Promise<Waiting> {
  const name = isSealed(doc) ? "an encrypted note" : `“${doc.title || "Untitled"}”`;
  return await propose(ctx, profile, { doc, kind: "trash", summary: "Move this note to Trash", title: `${sourceName(writer.app)} wants to move ${name} to Trash. Review it in Changes.` }, sourceOf(writer), requestKey);
}

/** A folder deleted (its notes go to Drafts), for the person to review. */
export async function proposeFolderDelete(ctx: MutationCtx, profile: Doc<"profiles">, folder: Doc<"folders">, writer: Writer, requestKey: string): Promise<Waiting> {
  // (Changes shows which one. Its name stays out of the bell, where it would outlive the folder being encrypted.)
  return await propose(ctx, profile, { folder, kind: "folder_delete", summary: "Delete this folder. Its notes go to Drafts.", title: `${sourceName(writer.app)} wants to delete one of your folders. Review it in Changes.` }, sourceOf(writer), requestKey);
}

/** The caller's own proposal (anyone else's is "not found"). */
async function ownProposal(ctx: QueryCtx | MutationCtx, profile: Doc<"profiles">, proposalId: string): Promise<Doc<"proposals">> {
  const row = await ctx.db
    .query("proposals")
    .withIndex("by_public_id", (q) => q.eq("publicId", proposalId))
    .unique();
  if (!row || row.profileId !== profile._id) fail("not_found", "That proposal isn't there anymore.");
  return row;
}

async function pending(ctx: QueryCtx, profileId: Id<"profiles">, now: number, limit: number) {
  const waiting = ctx.db
    .query("proposals")
    .withIndex("by_profile_status", (q) => q.eq("profileId", profileId).eq("status", "pending"))
    .order("desc");
  return (await within(waiting, limit, { left: MAX_READ })).rows.filter((r) => r.expiresAt > now);
}

/**
 * The caller's pending proposals, newest first: the note, who proposed what, the lines it would add (with link
 * labels as the caller may see them), and whether they can accept it now (or why not). `now` is the client's
 * clock rounded to the minute, so the answer can be cached while expiry is still judged.
 */
export const list = query({
  args: { now: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const rows = await pending(ctx, profile._id, args.now ?? 0, MAX_LISTED);
    const labels = new ReaderLabels(ctx, profile);
    const out = [];
    for (const r of rows) {
      const doc = r.documentId ? await ctx.db.get(r.documentId) : null;
      const readable = doc && !doc.inTrash && doc.deletedAt === undefined ? await documentAccess(ctx, profile, doc) : "none";
      // A note encrypted since: its proposals can only be rejected (encrypting it expires them, §5.5). Moving one to
      // Trash needs none of its words.
      const sealed = Boolean(doc && isSealed(doc));
      const inboxId = inboxIdOf(r);
      const canRead = accessAtLeast(readable, "read") && (!sealed || r.kind === "trash" || inboxId !== undefined);
      const folder = r.folderId ? await ctx.db.get(r.folderId) : null;
      const before = (r.change as Partial<EditChange> | undefined)?.before ?? [];
      out.push({
        id: r.publicId,
        kind: r.kind,
        documentId: canRead ? doc!.publicId : null,
        title: r.folderId ? (folder && !folder.sealedName ? folder.name : "A folder") : canRead ? (sealed ? "An encrypted note" : doc!.title || "Untitled") : "A note you can't open",
        source: r.source,
        sourceName: r.sourceName,
        summary: r.summary,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
        blocks: canRead && !sealed ? await labels.blocks(r.blocks as WireBlock[]) : [],
        /** Lines it changes or removes, as they were (an edit). */
        before: canRead && !sealed ? await labels.blocks(before) : [],
        /** An encrypted note's change: the sealed inbox item this person's device opens to show it. */
        inboxId: canRead ? (inboxId ?? null) : null,
        /** Why it can't be accepted now (it can still be rejected), or null. */
        problem: r.folderId
          ? !folder || folder.deletedAt !== undefined
            ? "This folder is gone already."
            : null
          : !doc || doc.inTrash || doc.deletedAt !== undefined
            ? "This note is gone, so the proposal can't be applied."
            : sealed && r.kind !== "trash" && !inboxId
              ? "This note is end-to-end encrypted now, so the proposal can't be applied."
              : !accessAtLeast(readable, "write")
                ? "You can't edit this note anymore."
                : null,
      });
    }
    return out;
  },
});

/** How many proposals wait for the caller (Changes' count in the sidebar). */
export const count = query({
  args: { now: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    return (await pending(ctx, profile._id, args.now ?? 0, MAX_LISTED)).length;
  },
});

/**
 * Accepts a proposal: the change is made as the app (its device, marked as the app's in Changes and "Show editors"),
 * with a version saved first so it can be undone. Accepting twice changes nothing more. When it can't be made (the
 * note is gone, the lines it changes aren't as they were), it says so and the proposal stays, to reject.
 */
export const accept = mutation({
  args: { proposalId: v.string() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    const row = await ownProposal(ctx, profile, args.proposalId);
    const documentId = async () => (row.documentId ? ((await ctx.db.get(row.documentId))?.publicId ?? null) : null);
    if (row.status === "accepted") return { status: "accepted" as const, documentId: await documentId() };
    if (row.status === "rejected") fail("invalid_argument", "This proposal was rejected.");
    if (row.status === "expired" || row.expiresAt <= Date.now()) fail("invalid_argument", "This proposal has expired.");
    if (row.kind === "folder_delete") {
      const folder = row.folderId ? await ctx.db.get(row.folderId) : null;
      if (!folder || folder.deletedAt) fail("conflict", "This folder is gone already.");
      await deleteFolderAs(ctx, profile, { folderId: folder.publicId });
    } else {
      const doc = row.documentId ? await ctx.db.get(row.documentId) : null;
      if (!doc || doc.inTrash || doc.deletedAt !== undefined) fail("conflict", CANT_APPLY);
      if (!accessAtLeast(await documentAccess(ctx, profile, doc), "write")) fail("forbidden", "You can't edit this note anymore.");
      const inboxId = inboxIdOf(row);
      if (row.kind === "trash") await setTrashState(ctx, doc, profile._id, true, Date.now());
      else if (inboxId) {
        // One of their devices makes it now, against the note as it is then.
        if (!(await decideHeld(ctx, inboxId, true))) fail("conflict", "This change isn't waiting anymore. Reject it, and ask the app again.");
      }
      else {
        if (isSealed(doc)) failE2ee("e2ee_device_only");
        if (row.kind === "publish") await publishPrepared(ctx, profile, doc.publicId, (row.change as { link: PreparedLink }).link);
        else if (row.kind === "invite") await grantAs(ctx, profile, { documentId: doc.publicId, ...(row.change as { invite: { email: string; role: ShareRole } }).invite });
        else if (row.kind === "restore") {
          const snap = await ctx.db.get((row.change as { snapshotId: Id<"documentSnapshots"> }).snapshotId);
          if (!snap || snap.documentId !== doc._id) fail("conflict", "That version isn't there anymore, so the proposal can't be applied.");
          await restoreVersion(ctx, doc, snap, profile, "app");
        } else await acceptWords(ctx, profile, row, doc);
      }
    }
    await ctx.db.patch(row._id, { status: "accepted", decidedAt: Date.now() });
    return { status: "accepted" as const, documentId: await documentId() };
  },
});

/** The part of accepting that changes a note's text. */
async function acceptWords(ctx: MutationCtx, profile: Doc<"profiles">, row: Doc<"proposals">, doc: Doc<"documents">): Promise<void> {
  const rows = await liveBlocks(ctx, doc._id);
  const blocks = (row.blocks as WireBlock[]).map((b) => ({ ...b }));
  const have = new Map(rows.map((r) => [r.blockId, r]));
  const id = (i: number) => `prop${row.publicId.slice(0, 20)}${i.toString(36).padStart(4, "0")}`;
  let ops: SyncOp[];
  if (row.kind === "append") {
    // Placed at the end of the note as it is now, whatever happened to it since.
    if (blocks.some((b) => have.has(b.id))) fail("conflict", CANT_APPLY);
    const last = rows.filter((r) => r.parentId === null).reduce<string | null>((m, r) => (m === null || r.rank > m ? r.rank : m), null);
    const top = blocks.filter((b) => b.parentId === null);
    const ranks = rankSequence(top.length, last, null);
    top.forEach((b, i) => (b.rank = ranks[i]!));
    ops = blocks.map((b, i) => ({ opId: id(i), kind: "block.upsert", documentId: doc.publicId, block: b, baseRevision: null, fields: ["content", "position"] }));
  } else {
    const change = row.change as EditChange;
    // Every line it changes or removes is still there, as it was then.
    const same = (blockId: string, revision: number) => (have.get(blockId)?.revision ?? -1) === revision;
    if (blocks.some((b, i) => (change.writes[i]!.base === null ? have.has(b.id) : !same(b.id, change.writes[i]!.base!))) || change.deletes.some((d) => !same(d.id, d.revision))) fail("conflict", CANT_APPLY);
    const adding = new Set(blocks.map((b) => b.id));
    if (blocks.some((b) => b.parentId !== null && !have.has(b.parentId) && !adding.has(b.parentId))) fail("conflict", CANT_APPLY);
    let n = 0;
    ops = [
      ...blocks.map((b, i): SyncOp => ({ opId: id(n++), kind: "block.upsert", documentId: doc.publicId, block: b, baseRevision: change.writes[i]!.base, fields: change.writes[i]!.fields })),
      ...change.deletes.map((d): SyncOp => ({ opId: id(n++), kind: "block.delete", documentId: doc.publicId, blockId: d.id, baseRevision: d.revision })),
    ];
  }
  if (rows.length + blocks.filter((b) => !have.has(b.id)).length > LIMITS.maxBlocksPerDocument) fail("conflict", CANT_APPLY);

  // Seen up to now (nothing else new in it): what they accept doesn't come back as a change to look at.
  const recent = await ctx.db
    .query("recents")
    .withIndex("by_profile_document", (q) => q.eq("profileId", profile._id).eq("documentId", doc._id))
    .unique();
  const caughtUp = recent?.seenSeq !== undefined && recent.seenSeq >= (await latestBlockSeq(ctx, doc._id));

  await snapshot(ctx, doc, profile._id, row.reason);
  for (let i = 0; i < ops.length; i += MAX_BATCH) {
    const results = await new SyncEngine(ctx, profile, row.device, row.source === "ai" ? "ai" : "app").applyAll(null, ops.slice(i, i + MAX_BATCH));
    if (results.some((r) => r.status === "rejected" || r.status === "conflict")) fail("conflict", CANT_APPLY);
  }
  if (caughtUp && recent) {
    const fresh = (await ctx.db.get(doc._id))!;
    await ctx.db.patch(recent._id, await seenMark(ctx, fresh, true));
  }
}

/** What became of a proposal, for the connection or token that made it (anyone else's is null). */
export async function statusOf(ctx: QueryCtx, by: { grantId?: Id<"mcpGrants">; tokenId?: Id<"apiTokens"> }, proposalId: string): Promise<Record<string, unknown> | null> {
  const row = await ctx.db
    .query("proposals")
    .withIndex("by_public_id", (q) => q.eq("publicId", proposalId))
    .unique();
  if (!row || (by.grantId ? row.grantId !== by.grantId : !by.tokenId || row.tokenId !== by.tokenId)) return null;
  const doc = row.documentId ? await ctx.db.get(row.documentId) : null;
  let status: string = row.status === "pending" && row.expiresAt <= Date.now() ? "expired" : row.status;
  // Accepted for an encrypted note: made by a device, so it says how far that is.
  const inboxId = inboxIdOf(row);
  if (status === "accepted" && inboxId) {
    const at = await inboxStatus(ctx, inboxId);
    status = at === "waiting" ? "accepted_waiting_for_device" : (at ?? "accepted");
  }
  return { id: row.publicId, status, what: row.kind, ...(doc ? { noteId: doc.publicId } : {}), ...(row.decidedAt ? { decidedAt: new Date(row.decidedAt).toISOString() } : { expiresAt: new Date(row.expiresAt).toISOString() }) };
}

/** Rejects a proposal: the note stays as it is. Rejecting twice is fine; an accepted one can't be. */
export const reject = mutation({
  args: { proposalId: v.string() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    const row = await ownProposal(ctx, profile, args.proposalId);
    if (row.status === "accepted") fail("invalid_argument", "This proposal was already accepted. Undo it from the note's version history.");
    if (row.status === "pending") {
      const inboxId = inboxIdOf(row);
      if (inboxId) await decideHeld(ctx, inboxId, false);
      await dropProposedFile(ctx, row);
      await ctx.db.patch(row._id, { status: "rejected", decidedAt: Date.now() });
    }
    return null;
  },
});

/** The rest of an encrypted note's proposals (lib/proposalWords.ts), as many runs as it takes. */
export const forgetWords = internalMutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const doc = await ctx.db.get(documentId);
    if (!doc || !isSealed(doc)) return;
    if (await clearProposalWords(ctx, documentId)) await ctx.scheduler.runAfter(0, internal.proposals.forgetWords, { documentId });
  },
});

/** Pending proposals past their time expire; decided ones are deleted a while later (hourly). */
export const sweep = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const budget = { left: MAX_READ };
    const due = await within(ctx.db.query("proposals").withIndex("by_status_expires", (q) => q.eq("status", "pending").lte("expiresAt", now)), 200, budget);
    let more = due.more;
    for (const r of due.rows) {
      const inboxId = inboxIdOf(r);
      if (inboxId) await decideHeld(ctx, inboxId, false);
      await dropProposedFile(ctx, r);
      await ctx.db.patch(r._id, { status: "expired", decidedAt: now });
    }
    let removed = 0;
    for (const status of ["accepted", "rejected", "expired"] as const) {
      if (budget.left <= 0) break;
      const old = await within(ctx.db.query("proposals").withIndex("by_status_expires", (q) => q.eq("status", status).lte("expiresAt", now - KEEP_DECIDED)), 200, budget);
      more ||= old.more;
      for (const r of old.rows) {
        await ctx.db.delete(r._id);
        removed++;
      }
    }
    // The rest in a run of its own.
    if (more) await ctx.scheduler.runAfter(0, internal.proposals.sweep, {});
    return { expired: due.rows.length, removed };
  },
});
