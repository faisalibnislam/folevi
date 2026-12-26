// A connected app or API token putting notes in order: names, folders, tags, stars, the archive, copies, Trash
// (convex/lib/mcp/tools.ts has the tools). Each goes through what the app's own buttons use, so the same access
// rules hold: a restricted page stays restricted, someone's own sub-page isn't trashed with its parent.
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { folderPath, normalizeForSearch, ulid, type SyncOp } from "@folevi/editor-schema";
import { descendantsOf, duplicateAs, restoreFromTrashAs, setStarredAs, setTrashState, snapshot, touchDoc } from "../../documents";
import { applyAsApp, encryptedPlace, link, opId, queueWrite, scopeArgOf, writePlace } from "../../mcp";
import { audienceChange, folderMoveOpens } from "../../folderSharing";
import { createFolderAs, deleteFolderAs, ensureTag, moveFolderAs, renameFolderAs, scopeFolders, setDocumentTagsAs, setFolderColorAs } from "../../organization";
import { proposeFolderDelete, proposeTrash } from "../../proposals";
import { documentAccessInfo, PageReader } from "../auth";
import { failE2ee, isSealed } from "../e2ee/state";
import { fail } from "../errors";
import { requireCreate } from "../ai/tools/propose";
import { scopeOfRow } from "../scope";
import { editable, folderHere, str, type AppHandler, type AppWrite } from "./types";

const NOT_YOURS = "That page was shared with you, so its people decide where it's kept. You can change its text.";
const NOT_YOURS_TO_DELETE = "That page was shared with you, so it can't be deleted from here.";

/** A note in one of the connection's places whose filing the person may change (members, not guests of one page). */
async function fileable(w: AppWrite, noteId: string): Promise<Doc<"documents">> {
  const doc = await editable(w.ctx, w, noteId, { own: NOT_YOURS });
  if (!(await documentAccessInfo(w.ctx, w.profile, doc)).inScope) fail("forbidden", NOT_YOURS);
  return doc;
}

const SHARES = "That folder is shared, so more people would see this. Move it in Folevi instead.";
const OPENS = "This page is inside a restricted page, and moving it out would let more people see it. Move it in Folevi instead.";

const FILING = ["folderId", "addTags", "removeTags", "archived"] as const;

export const updateNote: AppHandler = async (w) => {
  const { ctx, profile, a, writer, requestKey } = w;
  const fields = Object.keys(a).filter((k) => k !== "noteId");
  if (!fields.length) fail("invalid_argument", "Say what to change: title, folderId, addTags, removeTags, starred, archived, icon or coverFileId.");
  const filing = FILING.some((k) => a[k] !== undefined);
  const doc = filing ? await fileable(w, str(a.noteId)) : await editable(ctx, w, str(a.noteId));

  // An encrypted note's words are its title, icon, cover and tags: a device changes those. Where it's kept isn't sealed.
  const sealedWords = ["title", "icon", "coverFileId", "addTags", "removeTags"].filter((k) => a[k] !== undefined);
  let queued: Record<string, unknown> | null = null;
  if (isSealed(doc) && sealedWords.length) {
    if (sealedWords.some((k) => k === "coverFileId")) failE2ee("e2ee_device_only", "An encrypted note's cover can only be changed in Folevi.");
    queued = await queueWrite(ctx, profile, scopeOfRow(doc), { tool: "update_note", args: Object.fromEntries(["noteId", ...sealedWords].map((k) => [k, a[k]])), requestKey, writer, doc });
  }

  const patch: Extract<SyncOp, { kind: "document.update" }>["patch"] = {};
  if (!queued) {
    if (typeof a.title === "string") patch.title = a.title.trim().slice(0, 200);
    if (typeof a.icon === "string" && a.icon.trim()) patch.icon = a.icon.trim();
    if (a.coverFileId === null) patch.cover = { kind: "none" };
    else if (typeof a.coverFileId === "string") {
      const file = await ctx.db
        .query("files")
        .withIndex("by_public_id", (q) => q.eq("publicId", str(a.coverFileId)))
        .unique();
      if (!file || file.documentId !== doc._id) fail("not_found", "That picture isn't in this note. Add it first.");
      patch.cover = { kind: "image", value: file.publicId };
    }
  }
  if (a.folderId !== undefined) {
    // Never a way round "Share and publish": a move that lets more people see the note is the person's to make.
    const target = a.folderId === null ? null : (await folderHere(ctx, w.places, str(a.folderId))).folder;
    if ((await audienceChange(ctx, profile, doc, target)).opens) fail("forbidden", SHARES);
    if (doc.parentDocumentId !== undefined && doc.accessMode !== "restricted" && (await documentAccessInfo(ctx, profile, doc)).restricted) fail("forbidden", OPENS);
    patch.folderId = a.folderId === null ? null : str(a.folderId);
    // A page inside another page comes out of it: a folder holds notes, not pages within them.
    if (doc.parentDocumentId !== undefined) patch.parentDocumentId = null;
  }
  // The title, icon and cover are part of a version; where it's kept isn't.
  if (patch.title !== undefined || patch.icon !== undefined || patch.cover !== undefined) await snapshot(ctx, doc, profile._id, writer.reason);
  if (Object.keys(patch).length) await applyAsApp(ctx, profile, writer.device, [{ opId: opId(requestKey, 0), kind: "document.update", documentId: doc.publicId, patch, baseRevision: null }]);
  if (typeof a.archived === "boolean") {
    const now = (await ctx.db.get(doc._id))!;
    if (Boolean(now.archivedAt) !== a.archived) await touchDoc(ctx, now, { archivedAt: a.archived ? Date.now() : undefined }, profile._id);
  }
  if (typeof a.starred === "boolean") await setStarredAs(ctx, profile, { documentId: doc.publicId, starred: a.starred });
  if (!queued && (a.addTags !== undefined || a.removeTags !== undefined)) await changeTags(ctx, profile, doc, (a.addTags as string[]) ?? [], (a.removeTags as string[]) ?? []);

  const fresh = (await ctx.db.get(doc._id))!;
  return { result: { ...(queued ?? {}), noteId: doc.publicId, ...(isSealed(doc) ? {} : { title: fresh.title || "Untitled" }), updated: fields, url: link(doc.publicId) }, targets: [doc.publicId] };
};

const tagKey = (name: string) => normalizeForSearch(name.replace(/^#/, "").trim());

async function changeTags(ctx: MutationCtx, profile: Doc<"profiles">, doc: Doc<"documents">, add: string[], remove: string[]): Promise<void> {
  const links = await ctx.db
    .query("documentTags")
    .withIndex("by_document", (q) => q.eq("documentId", doc._id))
    .take(100);
  const off = new Set(remove.map(tagKey));
  const ids = new Set<string>();
  for (const l of links) {
    const tag = await ctx.db.get(l.tagId);
    if (tag && !off.has(tag.normalizedName)) ids.add(tag.publicId);
  }
  for (const name of add) if (!off.has(tagKey(name))) ids.add((await ensureTag(ctx, scopeOfRow(doc), name)).publicId);
  if (ids.size > 20) fail("limit_exceeded", "A note can have up to 20 tags.");
  await setDocumentTagsAs(ctx, profile, { documentId: doc.publicId, tagIds: [...ids] });
}

export const duplicateNote: AppHandler = async (w) => {
  const doc = await fileable(w, str(w.a.noteId));
  const copy = await duplicateAs(w.ctx, w.profile, { documentId: doc.publicId });
  return { result: { noteId: copy.id, title: copy.title || "Untitled", copyOf: doc.publicId, url: link(copy.id) }, targets: [copy.id] };
};

export const deleteNote: AppHandler = async (w) => {
  const { ctx, profile, writer, requestKey } = w;
  const doc = await editable(ctx, w, str(w.a.noteId), { own: NOT_YOURS_TO_DELETE });
  const title = isSealed(doc) ? {} : { title: doc.title || "Untitled" };
  if (profile.reviewAppEdits === true) return { result: { noteId: doc.publicId, ...title, ...(await proposeTrash(ctx, profile, doc, writer, requestKey)), url: link(doc.publicId) }, targets: [doc.publicId] };
  const stamp = Date.now();
  await setTrashState(ctx, doc, profile._id, true, stamp);
  const inside = (await descendantsOf(ctx, doc)).filter((d) => d.deletedAt === stamp).length;
  return { result: { noteId: doc.publicId, ...title, inTrash: true, ...(inside ? { pagesInside: inside } : {}), message: "In Trash. It can be restored for 30 days." }, targets: [doc.publicId] };
};

export const restoreNote: AppHandler = async (w) => {
  const doc = await editable(w.ctx, w, str(w.a.noteId), { own: NOT_YOURS, trashed: true });
  // With its page still in Trash it would come back on its own, at the top level. When that page is what keeps it
  // restricted, more people would see it, and that's the person's to decide (even for someone who manages it).
  if (doc.parentDocumentId !== undefined && doc.accessMode !== "restricted") {
    const parent = await w.ctx.db.get(doc.parentDocumentId);
    if ((!parent || parent.inTrash) && (await documentAccessInfo(w.ctx, w.profile, doc)).restricted) fail("forbidden", "This page was inside a restricted page that's in Trash. Restore that page first.");
  }
  await restoreFromTrashAs(w.ctx, w.profile, { documentId: doc.publicId });
  return { result: { noteId: doc.publicId, ...(isSealed(doc) ? {} : { title: doc.title || "Untitled" }), inTrash: false, url: link(doc.publicId) }, targets: [doc.publicId] };
};

// ---------------------------------------------------------------------------------------------------
// Folders
// ---------------------------------------------------------------------------------------------------

async function folderResult(ctx: MutationCtx, folder: Doc<"folders">, place: string) {
  const all = await scopeFolders(ctx, scopeOfRow(folder));
  const parent = folder.parentFolderId ? all.find((f) => f._id === folder.parentFolderId) : undefined;
  return { folderId: folder.publicId, name: folder.name, path: folderPath(all.map((f) => ({ id: f._id as string, name: f.name, parentFolderId: f.parentFolderId ?? null })), folder._id), parentFolderId: parent?.publicId ?? null, color: folder.color ?? null, place };
}

const byId = async (ctx: MutationCtx, id: Id<"folders">) => (await ctx.db.get(id))!;

export const createFolder: AppHandler = async (w) => {
  const { ctx, profile, a, writer, requestKey } = w;
  const place = writePlace(w.places, a.place);
  await requireCreate(ctx, profile, place.scope);
  if (a.parentFolderId !== undefined && (await folderHere(ctx, w.places, str(a.parentFolderId))).place.id !== place.id) fail("not_found", "That folder isn't in this place.");
  const id = ulid();
  if (await encryptedPlace(ctx, place.scope)) return { result: { ...(await queueWrite(ctx, profile, place.scope, { tool: "create_folder", args: { ...a, id }, requestKey, writer })), folderId: id }, targets: [id] };
  await createFolderAs(ctx, profile, { scope: scopeArgOf(place), name: str(a.name), id, ...(a.parentFolderId !== undefined ? { parentFolderId: str(a.parentFolderId) } : {}), ...(typeof a.icon === "string" && a.icon ? { icon: a.icon } : {}) });
  if (typeof a.color === "string") await setFolderColorAs(ctx, profile, { folderId: id, color: a.color });
  const { folder } = await folderHere(ctx, w.places, id);
  return { result: await folderResult(ctx, folder, place.name), targets: [id] };
};

export const updateFolder: AppHandler = async (w) => {
  const { ctx, profile, a, writer, requestKey } = w;
  const { folder, scope, place } = await folderHere(ctx, w.places, str(a.folderId));
  const folderId = folder.publicId;
  if (a.name === undefined && a.parentFolderId === undefined && a.color === undefined && a.icon === undefined) fail("invalid_argument", "Say what to change: name, parentFolderId, color or icon.");
  if (typeof a.parentFolderId === "string") {
    const target = (await folderHere(ctx, w.places, a.parentFolderId)).folder;
    if (await folderMoveOpens(ctx, folder, target)) fail("forbidden", SHARES);
  }
  if (a.parentFolderId !== undefined) await moveFolderAs(ctx, profile, { folderId, parentFolderId: a.parentFolderId === null ? null : str(a.parentFolderId) });
  if (a.color !== undefined) await setFolderColorAs(ctx, profile, { folderId, color: a.color === null ? null : str(a.color) });
  let queued: Record<string, unknown> | null = null;
  if (a.name !== undefined || a.icon !== undefined) {
    // An encrypted folder's name is sealed: a device changes it.
    if (folder.sealedName) queued = await queueWrite(ctx, profile, scope, { tool: "update_folder", args: { folderId, name: a.name, icon: a.icon }, requestKey, writer });
    else await renameFolderAs(ctx, profile, { folderId, name: a.name === undefined ? folder.name : str(a.name), ...(typeof a.icon === "string" ? { icon: a.icon } : {}) });
  }
  if (queued) return { result: { ...queued, folderId }, targets: [folderId] };
  return { result: await folderResult(ctx, await byId(ctx, folder._id), place.name), targets: [folderId] };
};

/** Notes a deleted folder's answer names, so an app can put them back. */
const LISTED = 200;

export const deleteFolder: AppHandler = async (w) => {
  const { ctx, profile, writer, requestKey } = w;
  const { folder, scope, place } = await folderHere(ctx, w.places, str(w.a.folderId));
  if (profile.reviewAppEdits === true) return { result: { folderId: folder.publicId, ...(folder.sealedName ? {} : { name: folder.name }), ...(await proposeFolderDelete(ctx, profile, folder, writer, requestKey)) }, targets: [folder.publicId] };
  const notes = await ctx.db
    .query("documents")
    .withIndex("by_folder", (q) => q.eq("folderId", folder._id))
    .take(LISTED + 1);
  const subfolders = await ctx.db
    .query("folders")
    .withIndex("by_parent", (q) => q.eq("parentFolderId", folder._id))
    .take(LISTED);
  // (Only the notes the person can open: someone's restricted page isn't theirs to know about.)
  const known = await (await PageReader.forScope(ctx, profile, scope)).filter(notes.slice(0, LISTED));
  await deleteFolderAs(ctx, profile, { folderId: folder.publicId });
  return {
    result: {
      folderId: folder.publicId,
      ...(folder.sealedName ? {} : { name: folder.name }),
      deleted: true,
      place: place.name,
      movedToDrafts: known.map((d) => d.publicId),
      ...(notes.length > LISTED ? { more: `Only the first ${LISTED} notes are listed.` } : {}),
      movedUp: subfolders.filter((f) => !f.deletedAt).map((f) => f.publicId),
    },
    targets: [folder.publicId],
  };
};
