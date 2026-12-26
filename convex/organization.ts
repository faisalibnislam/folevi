// Folders (nested up to MAX_FOLDER_DEPTH levels) and tags.
import { v } from "convex/values";
import { query } from "./_generated/server";
import { mutation } from "./lib/functions";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { MAX_FOLDER_DEPTH, canNestFolderIn, folderMoveProblem, isValidId, normalizeForSearch, rankBetween, ulid, type FolderLink } from "@folevi/editor-schema";
import { assertWritable, documentAccessInfo, PageReader, requireDocument, requireProfile, requireRowScope, resolveScope } from "./lib/auth";
import { fail } from "./lib/errors";
import { nextSeq } from "./lib/seq";
import { inScope, insertScoped, sameScopeRows, scopeOfRow, vScopeArg, type Scope, type ScopeArg } from "./lib/scope";
import { isFolderColor, randomFolderColor } from "./lib/folderColors";
import { failE2ee, requirePlainWriteInScope, spaceE2ee } from "./lib/e2ee/state";
import { lockOfFolder, sealedFieldsOf } from "./lib/e2ee/sealedRows";
import { applyDocumentTags, relockFolder } from "./e2ee/content";
import { writeTombstone } from "./lib/e2ee/sealedWrites";
import { draftStats, inDrafts, inFolderList, PREVIEWS, scopeStats, type ListStats } from "./lib/listStats";

/** A sealed folder's or tag's sealed name next to its placeholder; nothing for a Standard one (docs/E2EE_DESIGN.md §5.2). */
const sealedName = (row: { sealedName?: { c: ArrayBuffer; k: number }; locked?: boolean }) => ({
  ...(row.sealedName ? { sealedName: row.sealedName } : {}),
  ...(row.locked ? { locked: true as const } : {}),
});

/** A sealed name can only change sealed (e2ee.content.renameFolder / updateTag); an old client is told to update. */
async function requirePlainName(ctx: MutationCtx, row: Doc<"folders"> | Doc<"tags">) {
  if (row.sealedName) failE2ee("e2ee_required");
  await requirePlainWriteInScope(ctx, scopeOfRow(row));
}

const TAG_COLORS = ["accent", "moss", "marigold", "plum", "coral", "muted"];

/** A scope's folders (Personal: by owner; a workspace: by workspace). */
export async function scopeFolders(ctx: QueryCtx, scope: Scope): Promise<Doc<"folders">[]> {
  const base = ctx.db.query("folders");
  return await (scope.kind === "personal" ? base.withIndex("by_owner", (q) => q.eq("ownerProfileId", scope.profileId)) : base.withIndex("by_workspace", (q) => q.eq("workspaceId", scope.workspaceId))).collect();
}

/** A scope's live folders as a tree the shared folder helpers walk (ids are the Convex ids). */
export function folderLinks(folders: Doc<"folders">[]): FolderLink[] {
  return folders.filter((f) => !f.deletedAt).map((f) => ({ id: f._id, parentFolderId: f.parentFolderId ?? null }));
}

export const TOO_DEEP = `Folders can be nested up to ${MAX_FOLDER_DEPTH} levels deep.`;

/** A scope's tags. */
async function scopeTags(ctx: QueryCtx, scope: Scope): Promise<Doc<"tags">[]> {
  const base = ctx.db.query("tags");
  return await (scope.kind === "personal" ? base.withIndex("by_owner", (q) => q.eq("ownerProfileId", scope.profileId)) : base.withIndex("by_workspace", (q) => q.eq("workspaceId", scope.workspaceId))).collect();
}

/** A tag of a scope by its normalized name. */
async function tagNamed(ctx: QueryCtx, scope: Scope, normalizedName: string): Promise<Doc<"tags"> | null> {
  const base = ctx.db.query("tags");
  return await (
    scope.kind === "personal"
      ? base.withIndex("by_owner_name", (q) => q.eq("ownerProfileId", scope.profileId).eq("normalizedName", normalizedName))
      : base.withIndex("by_workspace_name", (q) => q.eq("workspaceId", scope.workspaceId).eq("normalizedName", normalizedName))
  ).first();
}

function cleanName(name: string, max = 80): string {
  const n = name.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, max);
  if (!n) fail("invalid_argument", "Name can't be empty.");
  return n;
}

export const sidebar = query({
  args: { scope: vScopeArg },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const { scope } = await resolveScope(ctx, profile, args.scope);
    const folders = (await scopeFolders(ctx, scope)).filter((f) => !f.deletedAt);
    const idToPublic = new Map(folders.map((f) => [f._id, f.publicId]));
    const tags = await scopeTags(ctx, scope);
    return {
      folders: folders
        .sort((a, b) => (a.rank < b.rank ? -1 : 1))
        .map((f) => ({
          id: f.publicId,
          name: f.name,
          color: f.color ?? null,
          parentFolderId: f.parentFolderId ? (idToPublic.get(f.parentFolderId) ?? null) : null,
          rank: f.rank,
          ...sealedName(f),
        })),
      tags: tags.sort((a, b) => a.name.localeCompare(b.name)).map((t) => ({ id: t.publicId, name: t.name, color: t.color, ...sealedName(t) })),
    };
  },
});

/** A folder's listed pages (top level, not trashed or archived), most recently edited first. */
function folderPages(ctx: QueryCtx, folderId: Id<"folders">) {
  return ctx.db
    .query("documents")
    .withIndex("by_folder_listed", (q) => q.eq("folderId", folderId).eq("parentDocumentId", undefined).eq("inTrash", false).eq("archivedAt", undefined))
    .order("desc");
}

/**
 * One folder of the All folders view / Home: its page count, last change and previews, counting only the
 * pages this person can open (a restricted page they can't open is neither counted nor previewed).
 */
/** Each folder's direct subfolders, most recently changed first (a folder card draws up to two behind it). */
function childrenByParent(folders: Doc<"folders">[]) {
  const kids = new Map<string, Doc<"folders">[]>();
  for (const f of folders) {
    if (!f.parentFolderId) continue;
    const list = kids.get(f.parentFolderId) ?? [];
    list.push(f);
    kids.set(f.parentFolderId, list);
  }
  for (const list of kids.values()) list.sort((a, b) => b.updatedAt - a.updatedAt);
  return kids;
}

/** A folder card's fields that don't depend on its pages. */
function folderBase(f: Doc<"folders">, idToPublic: Map<Id<"folders">, string>, kids: Map<string, Doc<"folders">[]>) {
  const children = kids.get(f._id) ?? [];
  return {
    id: f.publicId,
    name: f.name,
    color: f.color ?? null,
    parentFolderId: f.parentFolderId ? (idToPublic.get(f.parentFolderId) ?? null) : null,
    rank: f.rank,
    ...sealedName(f),
    createdAt: f.createdAt,
    // Direct subfolders: how many, and the colours of the two most recently changed (drawn stacked behind the card).
    childCount: children.length,
    childColors: children.slice(0, 2).map((c) => c.color ?? null),
  };
}

/**
 * A note peeking out of a folder card, with what its own card shows (FolderCardArt.tsx draws it as that card):
 * style, first blocks, page shape, kind and last edit. An entry stored before 28 November 2026 has no style,
 * preview, shape or kind until the note is next saved (the card then uses the default look).
 */
type FolderPreview = {
  cover: Doc<"documents">["cover"];
  title: string;
  createdAt: number;
  updatedAt: number;
  excerpt: string;
  style?: Doc<"documents">["style"];
  preview?: Doc<"documents">["preview"];
  shape?: string;
  kind?: string;
  sealed?: ReturnType<typeof sealedFieldsOf>;
};

/** A note as its folder card's preview (from a stats entry or the note itself). */
function previewOf(e: { cover: FolderPreview["cover"]; title: string; createdAt: number; updatedAt: number; excerpt: string; style?: FolderPreview["style"]; preview?: FolderPreview["preview"]; shape?: string; kind?: string }, sealed: unknown): FolderPreview {
  return {
    cover: e.cover,
    title: e.title,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
    excerpt: e.excerpt.slice(0, 280),
    ...(e.style ? { style: e.style } : {}),
    ...(e.preview ? { preview: e.preview } : {}),
    ...(e.shape ? { shape: e.shape } : {}),
    ...(e.kind ? { kind: e.kind } : {}),
    ...(sealed ? { sealed: sealed as FolderPreview["sealed"] } : {}),
  };
}

/**
 * Folders (by id, "" for Drafts) whose stats this person can't use: they hold a listed page that is restricted
 * (or synced content) they can't open, so those are counted from their pages. null: count every one that way.
 */
async function hiddenFrom(ctx: QueryCtx, reader: PageReader, scope: Scope): Promise<Set<string> | null> {
  const out = new Set<string>();
  if (await reader.opensAllInScope()) return out;
  if (scope.kind === "personal" || !reader.hasStanding) return null;
  const base = () => ctx.db.query("documents");
  const limit = 500;
  const restricted = await base()
    .withIndex("by_workspace_access", (q) => q.eq("workspaceId", scope.workspaceId).eq("accessMode", "restricted"))
    .take(limit + 1);
  const synced = await base()
    .withIndex("by_workspace_kind", (q) => q.eq("workspaceId", scope.workspaceId).eq("kind", "synced"))
    .take(limit + 1);
  if (restricted.length > limit || synced.length > limit) return null;
  for (const d of [...restricted, ...synced]) {
    if (!inFolderList(d) && !inDrafts(d)) continue;
    if (!(await reader.canOpen(d))) out.add(d.folderId ?? "");
  }
  return out;
}

/**
 * One folder of the All folders view / Home: its page count, last change and previews, counting only the
 * pages this person can open (a restricted page they can't open is neither counted nor previewed). From the
 * folder's stats (lib/listStats.ts) when it has them and they hold nothing hidden from this person; otherwise
 * from its pages.
 */
async function folderRow(
  ctx: QueryCtx,
  reader: PageReader,
  f: Doc<"folders">,
  idToPublic: Map<Id<"folders">, string>,
  kids: Map<string, Doc<"folders">[]>,
  stats: ListStats | undefined,
) {
  const base = folderBase(f, idToPublic, kids);
  if (stats) {
    const previews: FolderPreview[] = stats.previews.map((e) => previewOf(e, e.sealed));
    return { ...base, updatedAt: Math.max(f.updatedAt, stats.lastEditedAt ?? 0), documentCount: stats.count, previews };
  }
  const docs = await reader.filter((await folderPages(ctx, f._id).take(2000)).filter((d) => d.kind !== "template"));
  return {
    ...base,
    updatedAt: Math.max(f.updatedAt, ...docs.map((d) => d.updatedAt)),
    documentCount: docs.length,
    // The most recently edited notes inside that this person can read: style, title and opening text,
    // shown as small pages peeking out of the folder.
    previews: [...docs]
      .sort((a, b) => b.updatedAt - a.updatedAt || a._creationTime - b._creationTime)
      .slice(0, PREVIEWS)
      .map((d): FolderPreview => previewOf({ ...d, shape: d.shape ?? undefined, preview: d.preview ?? undefined }, sealedFieldsOf(d))),
  };
}

/** The stats a person can use for each folder (none where hiddenFrom says the folder is counted from its pages). */
async function usableStats(ctx: QueryCtx, reader: PageReader, scope: Scope): Promise<(folderId: string) => ListStats | undefined> {
  const hidden = await hiddenFrom(ctx, reader, scope);
  if (hidden === null) return () => undefined;
  const stats = await scopeStats(ctx, scope);
  return (folderId) => (hidden.has(folderId) ? undefined : stats.get(folderId));
}

/**
 * Every folder and tag with its page count and dates, for the All folders / All tags views (the
 * sidebar shows only the first few). Counts are pages the person can see in lists: not trashed, not
 * archived, top-level in the folder, and only pages they can open (a restricted page they can't open
 * is neither counted nor previewed). `only` leaves the other half out (each view shows one).
 */
export const index = query({
  args: { scope: vScopeArg, only: v.optional(v.union(v.literal("folders"), v.literal("tags"))) },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const standing = await resolveScope(ctx, profile, args.scope);
    const { scope } = standing;
    const reader = new PageReader(ctx, profile, standing);
    const folderRows = [];
    if (args.only !== "tags") {
      const folders = (await scopeFolders(ctx, scope)).filter((f) => !f.deletedAt);
      const idToPublic = new Map(folders.map((f) => [f._id, f.publicId]));
      const kids = childrenByParent(folders);
      const statsOf = await usableStats(ctx, reader, scope);
      for (const f of folders) folderRows.push(await folderRow(ctx, reader, f, idToPublic, kids, statsOf(f._id)));
    }
    const tagRows = [];
    if (args.only !== "folders") {
      // Someone who opens every page here counts every tagged page; anyone else only the ones they can open.
      const all = await reader.opensAllInScope();
      for (const t of await scopeTags(ctx, scope)) {
        const links = await ctx.db
          .query("documentTags")
          .withIndex("by_tag", (q) => q.eq("tagId", t._id))
          .take(2000);
        let documentCount = links.length;
        if (!all) {
          documentCount = 0;
          for (const l of links) if (await reader.canOpenId(l.documentId)) documentCount++;
        }
        tagRows.push({ id: t.publicId, name: t.name, color: t.color, createdAt: t.createdAt, documentCount, ...sealedName(t) });
      }
    }
    return { folders: folderRows, tags: tagRows };
  },
});

/**
 * Home's Recent folders: the `limit` most recently changed folders (as the All folders view rows), how
 * many folders there are, and each one's parent folder name. Only those few are counted in full; for the
 * rest it reads just the newest page each can show.
 */
export const recentFolders = query({
  args: { scope: vScopeArg, limit: v.number() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const standing = await resolveScope(ctx, profile, args.scope);
    const reader = new PageReader(ctx, profile, standing);
    const folders = (await scopeFolders(ctx, standing.scope)).filter((f) => !f.deletedAt);
    const idToPublic = new Map(folders.map((f) => [f._id, f.publicId]));
    const byId = new Map(folders.map((f) => [f._id as string, f]));
    const statsOf = await usableStats(ctx, reader, standing.scope);
    // A folder's last change: its own, or its most recently edited page this person can open.
    const latest = new Map<string, number>();
    for (const f of folders) {
      let at = f.updatedAt;
      const stats = statsOf(f._id);
      if (stats) at = Math.max(at, stats.lastEditedAt ?? 0);
      else
        for await (const d of folderPages(ctx, f._id)) {
          if (d.kind === "template" || !(await reader.canOpen(d))) continue;
          at = Math.max(at, d.updatedAt);
          break;
        }
      latest.set(f._id, at);
    }
    const limit = Math.max(0, Math.min(Math.floor(args.limit), 100));
    const kids = childrenByParent(folders);
    const recent = [...folders].sort((a, b) => latest.get(b._id)! - latest.get(a._id)!).slice(0, limit);
    const rows = [];
    for (const f of recent) {
      const parent = f.parentFolderId ? byId.get(f.parentFolderId) : undefined;
      rows.push({ ...(await folderRow(ctx, reader, f, idToPublic, kids, statsOf(f._id))), parentName: parent?.name ?? null, ...(parent?.sealedName ? { parentSealedName: parent.sealedName } : {}) });
    }
    return { total: folders.length, folders: rows };
  },
});

/**
 * `id`: the folder's id, chosen by the client (a folder made offline is named, moved into and filled before
 * the server has it). Sending the same create again (its answer was lost) returns the folder it made, once.
 */
export async function createFolderAs(ctx: MutationCtx, profile: Doc<"profiles">, args: { scope: ScopeArg; name: string; parentFolderId?: string; icon?: string; id?: string }) {
  await assertWritable(ctx, profile);
  const { scope } = await resolveScope(ctx, profile, args.scope, "edit");
  // An encrypted space's folder names are sealed (e2ee.content.createFolder).
  await requirePlainWriteInScope(ctx, scope);
  if (args.id !== undefined) {
    if (!isValidId(args.id)) fail("invalid_argument", "Invalid folder id.");
    const existing = await ctx.db
      .query("folders")
      .withIndex("by_public_id", (q) => q.eq("publicId", args.id!))
      .unique();
    if (existing) {
      if (existing.createdBy !== profile._id || !inScope(existing, scope)) fail("invalid_argument", "That folder id is taken.");
      return { id: existing.publicId };
    }
  }
  let parentFolderId: Id<"folders"> | undefined;
  if (args.parentFolderId) {
    const parent = await ctx.db
      .query("folders")
      .withIndex("by_public_id", (q) => q.eq("publicId", args.parentFolderId!))
      .unique();
    if (!parent || !inScope(parent, scope) || parent.deletedAt) fail("not_found", "Folder not found.");
    parentFolderId = parent._id;
  }
  const siblings = await scopeFolders(ctx, scope);
  if (parentFolderId && !canNestFolderIn(folderLinks(siblings), parentFolderId)) fail("invalid_argument", TOO_DEEP);
  const last = siblings.map((f) => f.rank).sort().pop() ?? null;
  const publicId = args.id ?? ulid();
  const now = Date.now();
  await insertScoped(ctx, "folders", scope, {
    publicId,
    parentFolderId,
    name: cleanName(args.name),
    icon: args.icon?.slice(0, 16),
    // Every folder gets a colour; people can change it from the folder menu.
    color: randomFolderColor(),
    rank: rankBetween(last, null),
    createdBy: profile._id,
    createdAt: now,
    updatedAt: now,
    seq: await nextSeq(ctx, scope),
  });
  return { id: publicId };
}

export const createFolder = mutation({
  args: { scope: vScopeArg, name: v.string(), parentFolderId: v.optional(v.string()), icon: v.optional(v.string()), id: v.optional(v.string()) },
  handler: async (ctx, args) => {
    return await createFolderAs(ctx, await requireProfile(ctx), args);
  },
});

async function folderFor(ctx: QueryCtx, profile: Doc<"profiles">, folderPublicId: string) {
  const folder = await ctx.db
    .query("folders")
    .withIndex("by_public_id", (q) => q.eq("publicId", folderPublicId))
    .unique();
  if (!folder || folder.deletedAt) fail("not_found", "Folder not found.");
  // Your own Personal, or a workspace where you can edit; someone else's Personal reads as not found.
  const { scope } = await requireRowScope(ctx, profile, folder, "edit", "Folder not found.");
  return { folder, scope };
}

export async function renameFolderAs(ctx: MutationCtx, profile: Doc<"profiles">, args: { folderId: string; name: string; icon?: string }) {
  const { folder } = await folderFor(ctx, profile, args.folderId);
  await assertWritable(ctx, profile);
  await requirePlainName(ctx, folder);
  await ctx.db.patch(folder._id, {
    name: cleanName(args.name),
    icon: args.icon === undefined ? folder.icon : args.icon.slice(0, 16),
    updatedAt: Date.now(),
    seq: await nextSeq(ctx, scopeOfRow(folder)),
  });
  return null;
}

export const renameFolder = mutation({
  args: { folderId: v.string(), name: v.string(), icon: v.optional(v.string()) },
  handler: async (ctx, args) => {
    return await renameFolderAs(ctx, await requireProfile(ctx), args);
  },
});

/** Sets a folder's colour (one of FOLDER_COLORS), or back to the default with null. */
export async function setFolderColorAs(ctx: MutationCtx, profile: Doc<"profiles">, args: { folderId: string; color: string | null }) {
  const { folder } = await folderFor(ctx, profile, args.folderId);
  await assertWritable(ctx, profile);
  if (args.color !== null && !isFolderColor(args.color)) fail("invalid_argument", "Unknown folder color.");
  await ctx.db.patch(folder._id, { color: args.color ?? undefined, updatedAt: Date.now(), seq: await nextSeq(ctx, scopeOfRow(folder)) });
  return null;
}

export const setFolderColor = mutation({
  args: { folderId: v.string(), color: v.union(v.string(), v.null()) },
  handler: async (ctx, args) => {
    return await setFolderColorAs(ctx, await requireProfile(ctx), args);
  },
});

/** How many pages are in Drafts (not in any folder, top level, not archived or trashed) that the person can open. */
export const draftCount = query({
  args: { scope: vScopeArg },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const standing = await resolveScope(ctx, profile, args.scope);
    const { scope } = standing;
    const reader = new PageReader(ctx, profile, standing);
    // The kept count (lib/listStats.ts) when nothing in Drafts is hidden from this person.
    const hidden = await hiddenFrom(ctx, reader, scope);
    if (hidden && !hidden.has("")) {
      const stats = await draftStats(ctx, scope);
      if (stats) return stats.count;
    }
    const base = ctx.db.query("documents");
    // Only the Drafts themselves are read (not nested pages, Trash or the Archive, which share "no folder").
    const rows = await (
      scope.kind === "personal"
        ? base.withIndex("by_owner_listed", (q) =>
            q.eq("ownerProfileId", scope.profileId).eq("parentDocumentId", undefined).eq("inTrash", false).eq("archivedAt", undefined).eq("folderId", undefined),
          )
        : base.withIndex("by_workspace_listed", (q) =>
            q.eq("workspaceId", scope.workspaceId).eq("parentDocumentId", undefined).eq("inTrash", false).eq("archivedAt", undefined).eq("folderId", undefined),
          )
    ).take(5000);
    const drafts = rows.filter((d) => d.kind === "document" || d.kind === "daily");
    return (await reader.filter(drafts)).length;
  },
});

export async function moveFolderAs(ctx: MutationCtx, profile: Doc<"profiles">, args: { folderId: string; parentFolderId: string | null; afterFolderId?: string | null }) {
  const { folder, scope } = await folderFor(ctx, profile, args.folderId);
  await assertWritable(ctx, profile);
  let parentFolderId: Id<"folders"> | undefined;
  if (args.parentFolderId) {
    const parent = await ctx.db
      .query("folders")
      .withIndex("by_public_id", (q) => q.eq("publicId", args.parentFolderId!))
      .unique();
    // Only into a folder of the same Personal or workspace (anything else reads as not found).
    if (!parent || !inScope(parent, scope) || parent.deletedAt) fail("not_found", "Folder not found.");
    parentFolderId = parent._id;
  }
  const all = await scopeFolders(ctx, scope);
  // The folder moves with everything inside it: never into itself or one of its subfolders, and never so
  // that its deepest subfolder ends up past the deepest level.
  const problem = folderMoveProblem(folderLinks(all), folder._id, parentFolderId ?? null);
  if (problem === "self" || problem === "descendant") fail("invalid_argument", "A folder can't go inside itself or one of its subfolders.");
  if (problem === "depth") fail("invalid_argument", TOO_DEEP);
  const siblings = all.filter((f) => f._id !== folder._id && (f.parentFolderId ?? null) === (parentFolderId ?? null) && !f.deletedAt).sort((a, b) => (a.rank < b.rank ? -1 : 1));
  let rank = folder.rank;
  if (args.afterFolderId !== undefined) {
    const idx = args.afterFolderId === null ? -1 : siblings.findIndex((s) => s.publicId === args.afterFolderId);
    const prev = idx >= 0 ? siblings[idx]!.rank : null;
    const next = siblings[idx + 1]?.rank ?? null;
    rank = rankBetween(prev, next);
  }
  // Locks follow folders (docs/E2EE_DESIGN.md §5.7): into a locked folder only once every note inside is sealed.
  const space = await spaceE2ee(ctx, scope);
  const lockBefore = space ? await lockOfFolder(ctx, folder._id) : undefined;
  await ctx.db.patch(folder._id, { parentFolderId, rank, updatedAt: Date.now(), seq: await nextSeq(ctx, scope) });
  if (space) {
    const lockAfter = await lockOfFolder(ctx, folder._id);
    if (lockAfter !== lockBefore) {
      const docs = await relockFolder(ctx, (await ctx.db.get(folder._id))!);
      if (lockAfter !== undefined && docs.some((d) => d.sealedAt === undefined)) failE2ee("e2ee_required", "Encrypt the notes in this folder before moving it into an always encrypted folder.");
    }
  }
  return null;
}

export const moveFolder = mutation({
  args: { folderId: v.string(), parentFolderId: v.union(v.string(), v.null()), afterFolderId: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, args) => {
    return await moveFolderAs(ctx, await requireProfile(ctx), args);
  },
});

/** A folder going away takes its sharing with it: who it was shared with, and invitations nobody answered. */
export async function endFolderSharing(ctx: MutationCtx, folderId: Id<"folders">): Promise<void> {
  for (const g of await ctx.db.query("folderPermissions").withIndex("by_folder", (q) => q.eq("folderId", folderId)).take(500)) await ctx.db.delete(g._id);
  for (const i of await ctx.db.query("folderInvites").withIndex("by_folder", (q) => q.eq("folderId", folderId)).take(500)) if (i.status === "pending") await ctx.db.patch(i._id, { status: "revoked" });
}

/**
 * Deleting a folder never deletes documents: they become unsorted (Drafts). Its subfolders aren't deleted
 * either: they move up a level, into the deleted folder's parent (or to the top level), with everything
 * inside them as it was.
 */
export async function deleteFolderAs(ctx: MutationCtx, profile: Doc<"profiles">, args: { folderId: string }) {
  const { folder } = await folderFor(ctx, profile, args.folderId);
  await assertWritable(ctx, profile);
  const seq = await nextSeq(ctx, scopeOfRow(folder));
  const children = await ctx.db
    .query("folders")
    .withIndex("by_parent", (q) => q.eq("parentFolderId", folder._id))
    .collect();
  const parent = folder.parentFolderId ? await ctx.db.get(folder.parentFolderId) : null;
  const newParent = parent && !parent.deletedAt ? parent._id : undefined;
  for (const c of children) if (!c.deletedAt) await ctx.db.patch(c._id, { parentFolderId: newParent, updatedAt: Date.now(), seq });
  const docs = await ctx.db
    .query("documents")
    .withIndex("by_folder", (q) => q.eq("folderId", folder._id))
    .collect();
  for (const d of docs) await ctx.db.patch(d._id, { folderId: undefined, seq, revision: d.revision + 1, ...(d.lockedVia !== undefined ? { lockedVia: undefined } : {}) });
  // Their sub-pages lived in the folder too: a lock they inherited from it goes with it.
  const queue = docs.filter((d) => d.lockedVia !== undefined).map((d) => d._id);
  for (let i = 0; i < queue.length && i < 2000; i++) {
    for (const kid of await ctx.db.query("documents").withIndex("by_parent", (q) => q.eq("parentDocumentId", queue[i]!)).take(200)) {
      if (kid.lockedVia !== undefined) await ctx.db.patch(kid._id, { lockedVia: undefined });
      queue.push(kid._id);
    }
  }
  await ctx.db.patch(folder._id, { deletedAt: Date.now(), seq });
  // Its sharing goes with it (docs/SHARING.md): its notes are in Drafts now, its subfolders a level up.
  await endFolderSharing(ctx, folder._id);
  // A locked folder that goes: its notes stay sealed (Drafts), its subfolders' notes follow their new place.
  if (folder.locked) {
    const space = await spaceE2ee(ctx, scopeOfRow(folder));
    if (space) await ctx.db.patch(space._id, { lockedCount: Math.max(0, space.lockedCount - 1), seq });
    for (const c of children) if (!c.deletedAt) await relockFolder(ctx, (await ctx.db.get(c._id))!);
  }
  return null;
}

export const deleteFolder = mutation({
  args: { folderId: v.string() },
  handler: async (ctx, args) => {
    return await deleteFolderAs(ctx, await requireProfile(ctx), args);
  },
});

export const createTag = mutation({
  args: { scope: vScopeArg, name: v.string(), color: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    const { scope } = await resolveScope(ctx, profile, args.scope, "edit");
    // An encrypted space's tag names are sealed (e2ee.content.createTag).
    await requirePlainWriteInScope(ctx, scope);
    return { id: (await ensureTag(ctx, scope, args.name, args.color)).publicId };
  },
});

/** The scope's tag with this name, made if there's none (createTag; an import's tags, imports.importText). */
export async function ensureTag(ctx: MutationCtx, scope: Scope, rawName: string, color?: string): Promise<Doc<"tags">> {
  const name = cleanName(rawName.replace(/^#/, ""), 40);
  const normalizedName = normalizeForSearch(name);
  const existing = await tagNamed(ctx, scope, normalizedName);
  if (existing) return existing;
  const id = await insertScoped(ctx, "tags", scope, {
    publicId: ulid(),
    name,
    normalizedName,
    color: TAG_COLORS.includes(color ?? "") ? color! : TAG_COLORS[Math.floor(Math.random() * 5)]!,
    createdAt: Date.now(),
    seq: await nextSeq(ctx, scope),
  });
  return (await ctx.db.get(id))!;
}

async function tagFor(ctx: Parameters<typeof requireProfile>[0], tagPublicId: string) {
  const profile = await requireProfile(ctx);
  const tag = await ctx.db
    .query("tags")
    .withIndex("by_public_id", (q) => q.eq("publicId", tagPublicId))
    .unique();
  if (!tag) fail("not_found", "Tag not found.");
  const { scope } = await requireRowScope(ctx, profile, tag, "edit", "Tag not found.");
  return { profile, tag, scope };
}

export const updateTag = mutation({
  args: { tagId: v.string(), name: v.optional(v.string()), color: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { profile, tag, scope } = await tagFor(ctx, args.tagId);
    await assertWritable(ctx, profile);
    if (args.name !== undefined) await requirePlainName(ctx, tag);
    else if (tag.sealedName) {
      // Only the colour changes: the sealed name stays as it is.
      if (args.color !== undefined && !TAG_COLORS.includes(args.color)) fail("invalid_argument", "Unknown tag color.");
      await ctx.db.patch(tag._id, { color: args.color ?? tag.color, seq: await nextSeq(ctx, scope) });
      return null;
    }
    const name = args.name !== undefined ? cleanName(args.name.replace(/^#/, ""), 40) : tag.name;
    const normalizedName = normalizeForSearch(name);
    if (normalizedName !== tag.normalizedName) {
      const clash = await tagNamed(ctx, scope, normalizedName);
      if (clash && clash._id !== tag._id) fail("invalid_argument", `There's already a tag called #${clash.name}.`);
    }
    if (args.color !== undefined && !TAG_COLORS.includes(args.color)) fail("invalid_argument", "Unknown tag color.");
    await ctx.db.patch(tag._id, {
      name,
      normalizedName,
      color: args.color ?? tag.color,
      seq: await nextSeq(ctx, scope),
    });
    return null;
  },
});

export const deleteTag = mutation({
  args: { tagId: v.string() },
  handler: async (ctx, args) => {
    const { profile, tag, scope } = await tagFor(ctx, args.tagId);
    await assertWritable(ctx, profile);
    const links = await ctx.db
      .query("documentTags")
      .withIndex("by_tag", (q) => q.eq("tagId", tag._id))
      .collect();
    for (const l of links) await ctx.db.delete(l._id);
    await ctx.db.delete(tag._id);
    // Replicas of an encrypted space forget it through a tombstone (e2ee.pull `removed`).
    await writeTombstone(ctx, scope, "tag", tag.publicId, await nextSeq(ctx, scope));
    return null;
  },
});

export async function setDocumentTagsAs(ctx: MutationCtx, profile: Doc<"profiles">, args: { documentId: string; tagIds: string[] }) {
  await assertWritable(ctx, profile);
  const { doc } = await requireDocument(ctx, profile, args.documentId, "write");
  // Tags belong to the page's Personal or workspace: guests (who can edit a shared page) don't see them
  // and can't change them.
  if (!(await documentAccessInfo(ctx, profile, doc)).inScope) fail("forbidden", "Only members can tag pages.");
  // A sealed note's tag links carry the change's seq, so replicas see them (docs/E2EE_DESIGN.md §5.2).
  if (doc.sealedAt !== undefined) {
    await applyDocumentTags(ctx, doc, args.tagIds);
    return null;
  }
  const wanted = new Map<string, Id<"tags">>();
  for (const id of args.tagIds.slice(0, 20)) {
    const tag = await ctx.db
      .query("tags")
      .withIndex("by_public_id", (q) => q.eq("publicId", id))
      .unique();
    if (!tag || !sameScopeRows(tag, doc)) fail("not_found", "Tag not found.");
    wanted.set(tag._id, tag._id);
  }
  const existing = await ctx.db
    .query("documentTags")
    .withIndex("by_document", (q) => q.eq("documentId", doc._id))
    .collect();
  for (const e of existing) if (!wanted.has(e.tagId)) await ctx.db.delete(e._id);
  const have = new Set(existing.map((e) => e.tagId as string));
  for (const t of wanted.keys()) if (!have.has(t)) await insertScoped(ctx, "documentTags", scopeOfRow(doc), { documentId: doc._id, tagId: wanted.get(t)! });
  await ctx.db.patch(doc._id, { seq: await nextSeq(ctx, scopeOfRow(doc)), updatedAt: Date.now() });
  return null;
}

export const setDocumentTags = mutation({
  args: { documentId: v.string(), tagIds: v.array(v.string()) },
  handler: async (ctx, args) => {
    return await setDocumentTagsAs(ctx, await requireProfile(ctx), args);
  },
});
