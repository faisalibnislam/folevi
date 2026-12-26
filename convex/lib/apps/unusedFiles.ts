// A file an app added that never made it into its note (the line it was to follow is gone, a cover that isn't a
// picture, a change the person turned down): it would stay on the note unseen and count against their storage.
// Deleting is for good, so a file goes only when nothing could still show it; whenever that isn't certain it stays.
import { internal } from "../../_generated/api";
import type { Doc } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { isSealed } from "../e2ee/state";
import { deleteFileBlob, releaseNoteFile } from "../fileCopies";

/** Rows and characters looked through at most for one file (Convex limits what a function may read). */
const MAX_LINES = 8_000;
const MAX_CHARS = 5_000_000;

/**
 * Deletes `fileId` from `doc`'s files, unless the note could show it: a line has it (a deleted one too, which can
 * come back), a version was saved since it was added, another waiting change has it, or the note is encrypted and
 * can't be read here.
 */
export async function dropUnusedFile(ctx: MutationCtx, doc: Doc<"documents">, fileId: string, but?: string): Promise<void> {
  if (isSealed(doc)) return;
  const file = await ctx.db
    .query("files")
    .withIndex("by_public_id", (q) => q.eq("publicId", fileId))
    .unique();
  if (!file || file.documentId !== doc._id || doc.cover?.value === fileId) return;
  const version = await ctx.db
    .query("documentSnapshots")
    .withIndex("by_document", (q) => q.eq("documentId", doc._id))
    .order("desc")
    .first();
  if (version && version._creationTime >= file._creationTime) return;
  let left = MAX_CHARS;
  let lines = 0;
  for await (const b of ctx.db.query("blocks").withIndex("by_document", (q) => q.eq("documentId", doc._id))) {
    const props = JSON.stringify(b.props ?? {});
    left -= props.length + JSON.stringify(b.text ?? []).length;
    if (props.includes(fileId) || ++lines > MAX_LINES || left < 0) return;
  }
  for await (const p of ctx.db.query("proposals").withIndex("by_document", (q) => q.eq("documentId", doc._id))) {
    const blocks = JSON.stringify(p.blocks);
    left -= blocks.length + JSON.stringify(p.change ?? null).length;
    if (left < 0 || (p.publicId !== but && p.status === "pending" && blocks.includes(fileId))) return;
  }
  await deleteFileBlob(ctx, file);
  await releaseNoteFile(ctx, file);
  await ctx.db.delete(file._id);
}

/** After a change was turned down or expired: the file it would have shown is looked at on its own, a moment later. */
export async function dropProposedFile(ctx: MutationCtx, row: Doc<"proposals">): Promise<void> {
  const fileId = (row.change as { addedFile?: unknown } | undefined)?.addedFile;
  const doc = typeof fileId === "string" && row.documentId ? await ctx.db.get(row.documentId) : null;
  if (doc) await ctx.scheduler.runAfter(0, internal.appFiles.discard, { noteId: doc.publicId, fileId: fileId as string, proposalId: row.publicId });
}
