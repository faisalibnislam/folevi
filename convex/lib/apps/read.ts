// What a connected app reads before it changes something: a note's lines with their ids (edit_note), and the notes of
// one folder, the archive or Trash.
import type { Doc } from "../../_generated/dataModel";
import type { QueryCtx } from "../../_generated/server";
import { blocksToMarkdown, FILE_REF, flattenTree } from "@folevi/editor-schema";
import { link, type Place } from "../../mcp";
import { scopeFolders } from "../../organization";
import type { Wrap } from "./types";
import { PageReader } from "../auth";
import { liveBlocks, toWireBlock } from "../documents";
import { failE2ee, isSealed, readableFor } from "../e2ee/state";
import { fail } from "../errors";
import { ReaderLabels } from "../linkLabels";

/** A note's lines as `[id] Markdown`, indented as they're nested, from line `from` on, up to `max` characters. */
export async function lineList(ctx: QueryCtx, profile: Doc<"profiles">, doc: Doc<"documents">, title: string, from: number, max: number, wrap: Wrap): Promise<Record<string, unknown>> {
  if (isSealed(doc)) failE2ee("e2ee_unavailable", "An encrypted note's lines have no ids for apps. Read it as Markdown, and change it with replace_text or rewrite_note.");
  // The note's own lines: what a synced block shows is another note's, and isn't changed from here.
  const blocks = await new ReaderLabels(ctx, profile).blocks((await liveBlocks(ctx, doc._id)).map(toWireBlock));
  const lines = flattenTree(blocks).map(({ block, depth }) => {
    const text = blocksToMarkdown([{ ...block, parentId: null }], { resolveFile: (id) => FILE_REF + id }).trim();
    return `${"  ".repeat(depth)}[${block.id}] ${text || `(${block.type === "paragraph" ? "empty line" : block.type})`}`;
  });
  const out: string[] = [];
  let size = 0;
  let at = from - 1;
  let cut = 0;
  for (; at < lines.length; at++) {
    if (out.length && size + lines[at]!.length > max) break;
    if (lines[at]!.length > max) cut = at + 1;
    out.push(lines[at]!.slice(0, max));
    size += lines[at]!.length + 1;
  }
  return {
    lineCount: lines.length,
    ...(at < lines.length ? { truncated: `Lines ${from} to ${at} of ${lines.length}. Read on with fromLine: ${at + 1}.` } : cut ? { truncated: `Line ${cut} is longer than ${max} characters, so its end isn't shown.` } : {}),
    lines: wrap("note", { id: doc.publicId, title }, out.join("\n") || "(empty note)"),
  };
}

/** Notes of one folder (or none), of the archive or of Trash, newest first. */
export async function listNotes(ctx: QueryCtx, profile: Doc<"profiles">, places: Place[], opts: { folderId?: string; where: "notes" | "archive" | "trash"; limit: number }): Promise<Record<string, unknown>[]> {
  const out: { id: string; title: string; place: string; at: number; url: string }[] = [];
  for (const place of places) {
    const { scope } = place;
    const trashed = opts.where === "trash";
    let rows: Doc<"documents">[];
    if (opts.folderId !== undefined && opts.folderId !== "none") {
      const folder = (await scopeFolders(ctx, scope)).find((f) => f.publicId === opts.folderId && !f.deletedAt);
      if (!folder) fail("not_found", "There's no folder with that id here. See list_folders.");
      rows = await ctx.db
        .query("documents")
        .withIndex("by_folder", (q) => q.eq("folderId", folder._id))
        .take(1000);
    } else {
      rows = await (
        scope.kind === "personal"
          ? ctx.db.query("documents").withIndex("by_owner_trash", (q) => q.eq("ownerProfileId", scope.profileId).eq("inTrash", trashed))
          : ctx.db.query("documents").withIndex("by_workspace_trash", (q) => q.eq("workspaceId", scope.workspaceId).eq("inTrash", trashed))
      )
        .order("desc")
        .take(1000);
    }
    const wanted = rows.filter(
      (d) =>
        (d.kind === "document" || d.kind === "daily") &&
        d.inTrash === trashed &&
        (trashed || Boolean(d.archivedAt) === (opts.where === "archive")) &&
        (opts.folderId !== "none" || (d.folderId === undefined && d.parentDocumentId === undefined)),
    );
    const reader = await PageReader.forScope(ctx, profile, scope);
    for (const d of (await reader.filter(wanted)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, opts.limit)) {
      const title = isSealed(d) ? (await readableFor(ctx, d, "apps"))?.title : d.title;
      if (title !== undefined) out.push({ id: d.publicId, title: title || "Untitled", place: place.name, at: d.updatedAt, url: link(d.publicId) });
    }
  }
  return out
    .sort((a, b) => b.at - a.at)
    .slice(0, opts.limit)
    .map(({ at, ...n }) => ({ ...n, updatedAt: new Date(at).toISOString() }));
}
