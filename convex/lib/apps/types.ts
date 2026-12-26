// What a connected app's or API token's write runs with (convex/mcp.ts runWrite), and how a note it names is found.
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { untrusted } from "../ai/tools/untrusted";
import { accessAtLeast, documentAccess, getDocumentByPublicId } from "../auth";
import { fail } from "../errors";
import { inScope, type Scope } from "../scope";
import type { Place, Reach, Writer } from "../../mcp";

export interface AppWrite {
  ctx: MutationCtx;
  reach: Reach;
  profile: Doc<"profiles">;
  places: Place[];
  /** The tool's arguments, checked against its schema. */
  a: Record<string, unknown>;
  /** The same for a retried request, so nothing is made twice. */
  requestKey: string;
  writer: Writer;
}

export type AppResult = { result: Record<string, unknown>; targets: string[] };
export type AppHandler = (w: AppWrite) => Promise<AppResult>;

/** How note text goes back to the caller: marked as someone's words for an app's model, or as it is for a script. */
export type Wrap = typeof untrusted;

export const str = (v: unknown) => (typeof v === "string" ? v : "");

const NOT_HERE = "There's no note with that id that this connection can change.";

/** Whether the connection may change pages other people shared: both allowed by the person (Pages shared with you, Edit). */
export const editsShared = (reach: Reach) => reach.includeShared && reach.scopes.includes("notes:edit");

/**
 * A note this connection may change: in one of its places, or (where the person allowed it) shared with them from
 * elsewhere, and only where they can edit. `own` leaves shared pages out: what decides where a note lives, or
 * whether it's there at all, is for the people it belongs to. `trashed` finds one in Trash.
 */
export async function editable(ctx: QueryCtx, w: Pick<AppWrite, "reach" | "profile" | "places">, noteId: string, opts: { own?: string; trashed?: boolean; need?: "comment" } = {}): Promise<Doc<"documents">> {
  const doc = await getDocumentByPublicId(ctx, noteId);
  if (!doc || doc.kind === "template" || doc.kind === "synced" || doc.inTrash !== (opts.trashed === true) || (doc.deletedAt !== undefined && !doc.inTrash)) fail("not_found", NOT_HERE);
  const here = w.places.some((p) => inScope(doc, p.scope));
  if (!here && !w.reach.includeShared) fail("not_found", NOT_HERE);
  const access = await documentAccess(ctx, w.profile, doc);
  if (access === "none") fail("not_found", NOT_HERE);
  if (!here && opts.own) fail("forbidden", opts.own);
  if (!here && !editsShared(w.reach)) fail("not_found", NOT_HERE);
  if (!accessAtLeast(access, opts.need ?? "write")) fail("forbidden", opts.need ? "You can only read that note, so you can't comment on it." : "You can only read that note, so it can't be changed.");
  return doc;
}

/** A folder in one of the connection's places, and the place's scope. */
export async function folderHere(ctx: QueryCtx, places: Place[], folderId: string): Promise<{ folder: Doc<"folders">; scope: Scope; place: Place }> {
  const folder = await ctx.db
    .query("folders")
    .withIndex("by_public_id", (q) => q.eq("publicId", folderId))
    .unique();
  const place = folder && !folder.deletedAt ? places.find((p) => inScope(folder, p.scope)) : undefined;
  if (!folder || !place) fail("not_found", "There's no folder with that id that this connection can use. See list_folders.");
  return { folder, scope: place.scope, place };
}

/** What a note's Markdown may refer to as folevi-file:ID: the files that belong to it. */
export async function filesOf(ctx: QueryCtx, documentId: Id<"documents">): Promise<Map<string, Doc<"files">>> {
  const rows = await ctx.db
    .query("files")
    .withIndex("by_document", (q) => q.eq("documentId", documentId))
    .take(1000);
  return new Map(rows.filter((f) => f.status === "ready" && !f.sealed && !f.publishedCopy).map((f) => [f.publicId, f]));
}

export const fileFacts = (files: Map<string, Doc<"files">>) => (id: string) => {
  const f = files.get(id);
  return f ? { name: f.filename, size: f.size, mimeType: f.mimeType, image: f.kind === "image" || f.mimeType.startsWith("image/") } : null;
};
