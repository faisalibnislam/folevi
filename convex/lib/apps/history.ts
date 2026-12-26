// A connected app looking at a note's earlier versions and putting one back (list_versions, get_version,
// restore_version), and its comments (list_comments, add_comment, resolve_comment). Versions are for people who can
// edit the note, as in the app: an old one can hold text that was taken out on purpose.
import type { Doc } from "../../_generated/dataModel";
import type { QueryCtx } from "../../_generated/server";
import { blocksToMarkdown, FILE_REF, parseInlineMarkdown, plainText, ulid, type InlineNode } from "@folevi/editor-schema";
import { createCommentAs, replyAs, setResolvedAs } from "../../comments";
import { restoreVersion, versionBlocks } from "../../documents";
import { link, type Place, type Reach } from "../../mcp";
import { proposeRestore } from "../../proposals";
import { untrusted } from "../ai/tools/untrusted";
import { failE2ee, isSealed } from "../e2ee/state";
import { fail } from "../errors";
import { ReaderLabels } from "../linkLabels";
import { versionOf } from "./edit";
import { editable, str, type AppHandler } from "./types";

type Reader = { reach: Reach; profile: Doc<"profiles">; places: Place[] };

const notSealed = (doc: Doc<"documents">, what: string) => {
  if (isSealed(doc)) failE2ee("e2ee_unavailable", `${what} of encrypted notes can only be used in Folevi.`);
};

/** Why a version was saved, in words. */
const REASONS: Partial<Record<Doc<"documentSnapshots">["reason"], string>> = {
  idle: "saved automatically",
  close: "saved automatically",
  manual: "saved by hand",
  before_restore: "before an earlier version was restored",
  import: "imported",
  mcp: "before a connected app changed it",
  api: "before a script changed it",
  ai_run: "before Foli AI changed it",
};

export async function listVersions(ctx: QueryCtx, w: Reader, a: Record<string, unknown>, limit: number): Promise<Record<string, unknown>> {
  const doc = await editable(ctx, w, str(a.noteId));
  notSealed(doc, "Versions");
  const rows = await ctx.db
    .query("documentSnapshots")
    .withIndex("by_document", (q) => q.eq("documentId", doc._id))
    .order("desc")
    .take(limit);
  return {
    noteId: doc.publicId,
    versions: rows.filter((r) => !r.sealed).map((r) => ({ versionId: r.publicId, title: r.title || "Untitled", ...(r.name ? { name: r.name } : {}), savedAt: new Date(r.createdAt).toISOString(), why: REASONS[r.reason] ?? r.reason, lines: r.blockCount })),
  };
}

/** A version of `doc`, by its id. */
async function versionIn(ctx: QueryCtx, doc: Doc<"documents">, versionId: string): Promise<Doc<"documentSnapshots">> {
  const snap = await ctx.db
    .query("documentSnapshots")
    .withIndex("by_public_id", (q) => q.eq("publicId", versionId))
    .unique();
  if (!snap || snap.documentId !== doc._id || snap.sealed) fail("not_found", "This note has no version with that id. See list_versions.");
  return snap;
}

export async function getVersion(ctx: QueryCtx, w: Reader, a: Record<string, unknown>, max: number): Promise<Record<string, unknown>> {
  const doc = await editable(ctx, w, str(a.noteId));
  notSealed(doc, "Versions");
  const snap = await versionIn(ctx, doc, str(a.versionId));
  const blocks = await versionBlocks(ctx, snap);
  if (!blocks) fail("not_found", "That version's text isn't available.");
  const title = snap.title || "Untitled";
  const markdown = blocksToMarkdown(await new ReaderLabels(ctx, w.profile).blocks(blocks), { resolveFile: (id) => FILE_REF + id });
  return {
    noteId: doc.publicId,
    versionId: snap.publicId,
    title,
    savedAt: new Date(snap.createdAt).toISOString(),
    ...(markdown.length > max ? { truncated: `Showing the first ${max} of ${markdown.length} characters.` } : {}),
    markdown: untrusted("note", { id: doc.publicId, title }, markdown.slice(0, max) || "(empty note)"),
  };
}

export const restore: AppHandler = async (w) => {
  const { ctx, profile, a, writer, requestKey } = w;
  const doc = await editable(ctx, w, str(a.noteId));
  notSealed(doc, "Versions");
  const snap = await versionIn(ctx, doc, str(a.versionId));
  const base = { noteId: doc.publicId, url: link(doc.publicId) };
  if (profile.reviewAppEdits === true) return { result: { ...base, ...(await proposeRestore(ctx, profile, doc, snap, writer, requestKey)) }, targets: [doc.publicId] };
  const { undoVersionId } = await restoreVersion(ctx, doc, snap, profile, "app");
  const now = (await ctx.db.get(doc._id))!;
  return { result: { ...base, title: now.title || "Untitled", restored: snap.publicId, ...(undoVersionId ? { undoVersionId } : {}), version: await versionOf(ctx, now) }, targets: [doc.publicId] };
};

// ---------------------------------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------------------------------

export async function listComments(ctx: QueryCtx, w: Reader, a: Record<string, unknown>): Promise<Record<string, unknown>> {
  const doc = await editable(ctx, w, str(a.noteId), { need: "comment" });
  notSealed(doc, "Comments");
  const rows = await ctx.db
    .query("commentThreads")
    .withIndex("by_document", (q) => q.eq("documentId", doc._id))
    .order("desc")
    .take(100);
  const out: Record<string, unknown>[] = [];
  for (const t of rows) {
    if (a.resolved !== true && t.status !== "open") continue;
    const comments: Record<string, unknown>[] = [];
    for (const c of await ctx.db.query("comments").withIndex("by_thread", (q) => q.eq("threadId", t._id)).take(100)) {
      if (c.deletedAt !== undefined || c.sealedBody) continue;
      const by = await ctx.db.get(c.authorId);
      const text = plainText(c.body as InlineNode[]);
      comments.push({ by: by && by.status !== "deleted" ? by.displayName : "Former member", ...(c.via ? { via: c.via } : {}), at: new Date(c.createdAt).toISOString(), text: untrusted("note", { id: doc.publicId, comment: c.publicId }, text) });
    }
    if (comments.length) out.push({ threadId: t.publicId, ...(t.blockId ? { lineId: t.blockId } : {}), resolved: t.status !== "open", comments });
  }
  return { noteId: doc.publicId, threads: out };
}

export const addComment: AppHandler = async (w) => {
  const { ctx, profile, a, writer } = w;
  const doc = await editable(ctx, w, str(a.noteId), { need: "comment" });
  notSealed(doc, "Comments");
  const body = parseInlineMarkdown(str(a.text).trim());
  const via = writer.app.name;
  const commentId = ulid();
  if (a.threadId !== undefined) {
    if (a.lineId !== undefined) fail("invalid_argument", "Use threadId to reply or lineId to start a new thread, not both.");
    await threadIn(ctx, doc, str(a.threadId));
    await replyAs(ctx, profile, { threadId: str(a.threadId), body, commentId, via });
    return { result: { noteId: doc.publicId, threadId: str(a.threadId), commentId, url: link(doc.publicId) }, targets: [doc.publicId] };
  }
  const made = await createCommentAs(ctx, profile, { documentId: doc.publicId, body, commentId, via, ...(a.lineId !== undefined ? { blockId: str(a.lineId) } : {}) });
  return { result: { noteId: doc.publicId, threadId: made.threadId, commentId, url: link(doc.publicId) }, targets: [doc.publicId] };
};

async function threadIn(ctx: QueryCtx, doc: Doc<"documents">, threadId: string): Promise<void> {
  const t = await ctx.db
    .query("commentThreads")
    .withIndex("by_public_id", (q) => q.eq("publicId", threadId))
    .unique();
  if (!t || t.documentId !== doc._id) fail("not_found", "This note has no comment thread with that id. See list_comments.");
}

export const resolveComment: AppHandler = async (w) => {
  const doc = await editable(w.ctx, w, str(w.a.noteId), { need: "comment" });
  notSealed(doc, "Comments");
  await threadIn(w.ctx, doc, str(w.a.threadId));
  const resolved = w.a.resolved !== false;
  await setResolvedAs(w.ctx, w.profile, { threadId: str(w.a.threadId), resolved });
  return { result: { noteId: doc.publicId, threadId: str(w.a.threadId), resolved }, targets: [doc.publicId] };
};
