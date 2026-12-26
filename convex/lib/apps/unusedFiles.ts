// A file an app added that never made it into its note (the line it was to follow is gone, a cover that isn't a
// picture, a change the person turned down): it would stay on the note unseen and count against their storage.
import type { Doc } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { liveBlocks } from "../documents";
import { isSealed } from "../e2ee/state";
import { deleteFileBlob, releaseNoteFile } from "../fileCopies";

/**
 * Deletes `fileId` from `doc`'s files, unless the note shows it or another waiting change (not `but`) would. An
 * encrypted note's lines can't be read here, so its files are left alone.
 */
export async function dropUnusedFile(ctx: MutationCtx, doc: Doc<"documents">, fileId: string, but?: Doc<"proposals">): Promise<void> {
  if (isSealed(doc)) return;
  const file = await ctx.db
    .query("files")
    .withIndex("by_public_id", (q) => q.eq("publicId", fileId))
    .unique();
  if (!file || file.documentId !== doc._id) return;
  if (doc.cover?.value === fileId || (await liveBlocks(ctx, doc._id)).some((b) => JSON.stringify(b.props ?? {}).includes(fileId))) return;
  const others = await ctx.db
    .query("proposals")
    .withIndex("by_document", (q) => q.eq("documentId", doc._id))
    .take(500);
  if (others.some((p) => p._id !== but?._id && p.status === "pending" && JSON.stringify(p.blocks).includes(fileId))) return;
  await deleteFileBlob(ctx, file);
  await releaseNoteFile(ctx, file);
  await ctx.db.delete(file._id);
}

/** The same for a change that won't happen: the file it would have shown. */
export async function dropProposedFile(ctx: MutationCtx, row: Doc<"proposals">): Promise<void> {
  const fileId = (row.change as { addedFile?: unknown } | undefined)?.addedFile;
  const doc = typeof fileId === "string" && row.documentId ? await ctx.db.get(row.documentId) : null;
  if (doc) await dropUnusedFile(ctx, doc, fileId as string, row);
}
