import { v } from "convex/values";
import { SETTLE_MS, settlePending } from "./lib/editSettle";
import { paginationOptsValidator, type PaginationOptions, type PaginationResult } from "convex/server";
import { query } from "./_generated/server";
import { internalMutation, mutation } from "./lib/functions";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { isValidId, rankBetween, ulid, validateWireBlock, type WireBlock } from "@folevi/editor-schema";
import {
  accessAtLeast,
  assertWritable,
  documentAccess,
  documentAccessInfo,
  getDocumentByPublicId,
  membership,
  optionalProfile,
  requireDocument,
  requireProfile,
  requireRowScope,
  resolveScope,
  roleToAccess,
  levelAtLeast,
  maxShareRoleFor,
  memberAtLeast,
  MAX_PAGE_DEPTH,
  pageChain,
  PageReader,
  type Access,
} from "./lib/auth";
import { HomeFolders, IdResolver, liveBlocks, Placement, refreshDerived, syncTaskProjection, toWireBlock, type DocumentSummary, type HomeFolder } from "./lib/documents";
import { SyncEngine, refreshLinkLabels, syncLinks } from "./lib/syncEngine";
import { syncStudyCard } from "./lib/study";
import { ReaderLabels } from "./lib/linkLabels";
import { cloneBlocks, createDocument } from "./lib/create";
import { fail } from "./lib/errors";
import { consume } from "./lib/rateLimit";
import { SeqAllocator, nextSeq } from "./lib/seq";
import { copyCollectionsInto } from "./lib/collections";
import { FileCopies } from "./lib/fileCopies";
import { inScope, insertScoped, scopeOfRow, vScope, vScopeArg, type Scope } from "./lib/scope";
import { vDocumentKind, vDocumentStyle, vWireBlock } from "./lib/validators";
import { People } from "./lib/authors";
import { queueIndex } from "./lib/ai/indexing";
import { emitWebhook } from "./lib/webhooks";
import { referableBlocks, refreshSourcesShownBy } from "./lib/synced";
import { failE2ee, requirePlainWriteInScope } from "./lib/e2ee/state";
import { bytesToB64u, sealedFieldsOf } from "./lib/e2ee/sealedRows";
import { noteText } from "./lib/documentText";

/** A sealed note's sealed title and appearance next to the placeholders of a result row; nothing for a Standard note. */
function sealedOf(doc: Doc<"documents">): { sealed?: ReturnType<typeof sealedFieldsOf> } {
  const sealed = sealedFieldsOf(doc);
  return sealed ? { sealed } : {};
}

/** A sealed folder's or tag's sealed name; nothing for a Standard one. */
function sealedNameOf(row: { sealedName?: { c: ArrayBuffer; k: number } }): { sealedName?: { c: ArrayBuffer; k: number } } {
  return row.sealedName ? { sealedName: row.sealedName } : {};
}

export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

type ListView = "all" | "starred" | "archive" | "trash" | "templates" | "daily" | "unsorted" | "folder" | "tag";
type ListSort = "updated" | "created" | "title" | "manual";

/**
 * A scope's documents in or out of Trash, walked in `sort` order through its own index (Personal rows are
 * indexed by owner, workspace rows by workspace), so pagination covers the whole list in order.
 */
function scopeDocuments(ctx: QueryCtx | MutationCtx, scope: Scope, inTrash: boolean, sort: ListSort) {
  const base = ctx.db.query("documents");
  if (scope.kind === "personal") {
    const owner = scope.profileId;
    switch (sort) {
      case "created":
        return base.withIndex("by_owner_trash_created", (q) => q.eq("ownerProfileId", owner).eq("inTrash", inTrash)).order("desc");
      case "title":
        return base.withIndex("by_owner_trash_title", (q) => q.eq("ownerProfileId", owner).eq("inTrash", inTrash)).order("asc");
      case "manual":
        return base.withIndex("by_owner_trash_rank", (q) => q.eq("ownerProfileId", owner).eq("inTrash", inTrash)).order("asc");
      default:
        return base.withIndex("by_owner_trash", (q) => q.eq("ownerProfileId", owner).eq("inTrash", inTrash)).order("desc");
    }
  }
  const ws = scope.workspaceId;
  switch (sort) {
    case "created":
      return base.withIndex("by_workspace_trash_created", (q) => q.eq("workspaceId", ws).eq("inTrash", inTrash)).order("desc");
    case "title":
      return base.withIndex("by_workspace_trash_title", (q) => q.eq("workspaceId", ws).eq("inTrash", inTrash)).order("asc");
    case "manual":
      return base.withIndex("by_workspace_trash_rank", (q) => q.eq("workspaceId", ws).eq("inTrash", inTrash)).order("asc");
    default:
      return base.withIndex("by_workspace_trash", (q) => q.eq("workspaceId", ws).eq("inTrash", inTrash)).order("desc");
  }
}

/** A scope's daily notes of `owner` (retired feature; read-only). */
function scopeDailies(ctx: QueryCtx, scope: Scope, owner: Id<"profiles">, from: string, to: string) {
  const base = ctx.db.query("documents");
  return scope.kind === "personal"
    ? base.withIndex("by_owner_daily", (q) => q.eq("ownerProfileId", scope.profileId).eq("dailyOwnerId", owner).gte("dailyDate", from).lte("dailyDate", to))
    : base.withIndex("by_daily", (q) => q.eq("workspaceId", scope.workspaceId).eq("dailyOwnerId", owner).gte("dailyDate", from).lte("dailyDate", to));
}

/** Stars and scope tags loaded up front for a list (beyond these, withExtras looks each one up). */
const STAR_PRELOAD = 500;
const TAG_PRELOAD = 200;

/**
 * Each page's star, tags and home folder for the caller. For a list (`opts.scope`, several pages) the
 * caller's stars and the scope's tags are read once into maps, so a page costs one tag-link read; a
 * single page (or more stars or tags than are preloaded) is looked up one by one. `opts.starred` is the
 * complete set of starred page ids when the caller already has it (the Starred view).
 */
async function withExtras(ctx: QueryCtx, profile: Doc<"profiles">, ids: IdResolver, docs: Doc<"documents">[], opts: { scope?: Scope; starred?: Set<string> } = {}) {
  const out: (DocumentSummary & { starred: boolean; tags: { id: string; name: string; color: string; sealedName?: { c: ArrayBuffer; k: number } }[]; homeFolder: HomeFolder | null })[] = [];
  const homes = new HomeFolders(ctx);
  const place = new Placement(ctx, profile);
  let starred = opts.starred ?? null;
  const tags = new Map<string, Doc<"tags"> | null>();
  if (opts.scope && docs.length > 1) {
    if (!starred) {
      const stars = await ctx.db
        .query("stars")
        .withIndex("by_profile", (q) => q.eq("profileId", profile._id))
        .take(STAR_PRELOAD + 1);
      if (stars.length <= STAR_PRELOAD) starred = new Set(stars.map((s) => s.documentId as string));
    }
    const scope = opts.scope;
    const base = ctx.db.query("tags");
    const scopeTags = await (
      scope.kind === "personal" ? base.withIndex("by_owner", (q) => q.eq("ownerProfileId", scope.profileId)) : base.withIndex("by_workspace", (q) => q.eq("workspaceId", scope.workspaceId))
    ).take(TAG_PRELOAD);
    for (const t of scopeTags) tags.set(t._id, t);
  }
  for (const d of docs) {
    const star = starred
      ? starred.has(d._id)
      : Boolean(
          await ctx.db
            .query("stars")
            .withIndex("by_profile_document", (q) => q.eq("profileId", profile._id).eq("documentId", d._id))
            .unique(),
        );
    const tagLinks = await ctx.db
      .query("documentTags")
      .withIndex("by_document", (q) => q.eq("documentId", d._id))
      .take(20);
    const docTags = [];
    for (const l of tagLinks) {
      let t = tags.get(l.tagId);
      if (t === undefined) {
        t = await ctx.db.get(l.tagId);
        tags.set(l.tagId, t);
      }
      if (t) docTags.push({ id: t.publicId, name: t.name, color: t.color, ...sealedNameOf(t) });
    }
    out.push({ ...(await place.summary(ids, d)), starred: star, tags: docTags, homeFolder: await homes.of(d) });
  }
  return out;
}

/** A scope's templates (any sort; the caller orders them). */
function scopeTemplates(ctx: QueryCtx, scope: Scope) {
  const base = ctx.db.query("documents");
  return scope.kind === "personal"
    ? base.withIndex("by_owner_kind", (q) => q.eq("ownerProfileId", scope.profileId).eq("kind", "template"))
    : base.withIndex("by_workspace_kind", (q) => q.eq("workspaceId", scope.workspaceId).eq("kind", "template"));
}

/** A scope's Archive: archived top-level pages not in Trash (archivedAt is a time, so >= 0 means set). */
function scopeArchive(ctx: QueryCtx, scope: Scope) {
  const base = ctx.db.query("documents");
  return scope.kind === "personal"
    ? base.withIndex("by_owner_listed", (q) => q.eq("ownerProfileId", scope.profileId).eq("parentDocumentId", undefined).eq("inTrash", false).gte("archivedAt", 0))
    : base.withIndex("by_workspace_listed", (q) => q.eq("workspaceId", scope.workspaceId).eq("parentDocumentId", undefined).eq("inTrash", false).gte("archivedAt", 0));
}

/** The position an offset cursor names (a cursor from another kind of list starts over). */
function offsetOf(cursor: string | null): number {
  const n = cursor ? Number(cursor) : 0;
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/** Cursors of a small view that outgrew its cap and pages through its index (documents.list). */
const OVERFLOW = "i:";

type SmallView = "starred" | "folder" | "tag" | "templates" | "archive";
type SmallPage = { docs: Doc<"documents">[]; starred?: Set<string> };

/**
 * Where a small view's pages come from: `take` reads the whole list, or null when it has more rows than
 * its cap (then `paginate` walks the same index a page at a time, nothing left out). Filters that aren't
 * in the index (kind, Trash, scope) apply per row, so an overflow page can come back short. Each read
 * builds its query afresh (a Convex query runs once).
 */
async function smallViewSource(ctx: QueryCtx, profile: Doc<"profiles">, scope: Scope, view: SmallView, folderId?: string, tagId?: string) {
  type Rows<T> = { take(n: number): Promise<T[]>; paginate(opts: PaginationOptions): Promise<PaginationResult<T>> };
  const make = <T,>(cap: number, rows: () => Rows<T>, toDocs: (rows: T[]) => Promise<SmallPage>) => ({
    async take(): Promise<SmallPage | null> {
      const all = await rows().take(cap + 1);
      return all.length > cap ? null : toDocs(all);
    },
    async paginate(opts: PaginationOptions) {
      const r = await rows().paginate(opts);
      const { docs, starred } = await toDocs(r.page);
      return { page: docs, starred, isDone: r.isDone, continueCursor: r.continueCursor };
    },
  });
  const docsOf = async (list: Doc<"documents">[], keep: (d: Doc<"documents">) => boolean) => ({ docs: list.filter(keep) });

  if (view === "starred") {
    const stars = () => ctx.db.query("stars").withIndex("by_profile", (q) => q.eq("profileId", profile._id)).order("desc");
    return make(500, stars, async (rows) => {
      // Every page listed here is starred (withExtras needn't look the stars up again).
      const starred = new Set(rows.map((s) => s.documentId as string));
      const docs: Doc<"documents">[] = [];
      for (const s of rows) {
        const d = await ctx.db.get(s.documentId);
        if (d && inScope(d, scope) && !d.inTrash) docs.push(d);
      }
      return { docs, starred };
    });
  }
  if (view === "folder") {
    const folder = folderId
      ? await ctx.db
          .query("folders")
          .withIndex("by_public_id", (q) => q.eq("publicId", folderId))
          .unique()
      : null;
    if (!folder || !inScope(folder, scope)) fail("not_found", "Folder not found.");
    const listed = () =>
      ctx.db
        .query("documents")
        .withIndex("by_folder_listed", (q) => q.eq("folderId", folder._id).eq("parentDocumentId", undefined).eq("inTrash", false).eq("archivedAt", undefined))
        .order("desc");
    return make(1000, listed, (rows) => docsOf(rows, (d) => d.kind === "document" || d.kind === "daily"));
  }
  if (view === "templates") return make(2000, () => scopeTemplates(ctx, scope), (rows) => docsOf(rows, (d) => !d.inTrash));
  if (view === "archive") return make(2000, () => scopeArchive(ctx, scope), (rows) => docsOf(rows, () => true));
  const tag = tagId
    ? await ctx.db
        .query("tags")
        .withIndex("by_public_id", (q) => q.eq("publicId", tagId))
        .unique()
    : null;
  if (!tag || !inScope(tag, scope)) fail("not_found", "Tag not found.");
  const links = () => ctx.db.query("documentTags").withIndex("by_tag", (q) => q.eq("tagId", tag._id));
  return make(1000, links, async (rows) => {
    const docs: Doc<"documents">[] = [];
    for (const l of rows) {
      const d = await ctx.db.get(l.documentId);
      if (d && !d.inTrash) docs.push(d);
    }
    return { docs };
  });
}

/** Document lists of a scope (All, Starred, Archive, Trash, Templates, Daily, Drafts (no folder), folder, tag). */
export const list = query({
  args: {
    scope: vScopeArg,
    view: v.union(
      v.literal("all"),
      v.literal("starred"),
      v.literal("archive"),
      v.literal("trash"),
      v.literal("templates"),
      v.literal("daily"),
      v.literal("unsorted"),
      v.literal("folder"),
      v.literal("tag"),
    ),
    folderId: v.optional(v.string()),
    tagId: v.optional(v.string()),
    sort: v.optional(v.union(v.literal("updated"), v.literal("created"), v.literal("title"), v.literal("manual"))),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const standing = await resolveScope(ctx, profile, args.scope);
    const { scope } = standing;
    const reader = new PageReader(ctx, profile, standing);
    const view = args.view as ListView;
    const ids = new IdResolver(ctx);
    const sort = args.sort ?? "updated";

    // Views backed by small per-person/per-container sets (read through their own indexes) are fetched
    // whole, then sorted. One past its cap pages through its index instead (in the index's order, cursors
    // starting OVERFLOW), so a large folder, tag, Archive or Templates never leaves pages out.
    if (view === "starred" || view === "folder" || view === "tag" || view === "templates" || view === "archive") {
      const source = await smallViewSource(ctx, profile, scope, view, args.folderId, args.tagId);
      const cursor = args.paginationOpts.cursor;
      const overflowPage = async (from: string | null) => {
        const r = await source.paginate({ ...args.paginationOpts, cursor: from });
        const page = await reader.filter(r.page);
        return {
          page: await withExtras(ctx, profile, ids, page, { scope, starred: r.starred }),
          isDone: r.isDone,
          continueCursor: OVERFLOW + r.continueCursor,
        };
      };
      if (cursor?.startsWith(OVERFLOW)) return overflowPage(cursor.slice(OVERFLOW.length));
      // A folder by last edit is already in its index's order: page through it rather than reading it whole.
      if (view === "folder" && sort === "updated") return overflowPage(null);
      const whole = await source.take();
      if (!whole) return overflowPage(null);
      const docs = await reader.filter(whole.docs);
      const starred = whole.starred;
      // Templates and the Archive keep the order the scope's sort indexes give (as they did when walked
      // through them): titles byte-wise, re-sorted case-insensitively only when the list fits one page.
      const indexed = view === "templates" || view === "archive";
      docs.sort(indexed ? indexOrder(sort) : sorter(sort));
      const start = offsetOf(cursor);
      let page = docs.slice(start, start + args.paginationOpts.numItems);
      const end = start + page.length;
      if (indexed && sort === "title" && start === 0 && end >= docs.length) page = [...page].sort(sorter(sort));
      return {
        page: await withExtras(ctx, profile, ids, page, { scope, starred }),
        isDone: end >= docs.length,
        continueCursor: String(end),
      };
    }

    const inTrash = view === "trash";
    // Each sort has its own index so pagination walks the whole list in the requested order (sorting
    // one page at a time would only order within that page).
    const result = await scopeDocuments(ctx, scope, inTrash, sort)
      .filter((q) => {
        switch (view) {
          case "daily":
            return q.and(q.eq(q.field("kind"), "daily"), q.eq(q.field("dailyOwnerId"), profile._id));
          case "unsorted":
            // Daily notes (a retired feature) are ordinary pages now.
            return q.and(
              q.or(q.eq(q.field("kind"), "document"), q.eq(q.field("kind"), "daily")),
              q.eq(q.field("folderId"), undefined),
              q.eq(q.field("archivedAt"), undefined),
              q.eq(q.field("parentDocumentId"), undefined),
            );
          case "trash":
            // Synced content no note shows waits in Trash too, but isn't a page to list (lib/synced.ts).
            return q.neq(q.field("kind"), "synced");
          default:
            return q.and(
              q.or(q.eq(q.field("kind"), "document"), q.eq(q.field("kind"), "daily")),
              q.eq(q.field("archivedAt"), undefined),
              q.eq(q.field("parentDocumentId"), undefined),
            );
        }
      })
      .paginate(args.paginationOpts);
    // Titles are indexed byte-wise (capitals first). When the whole list fits in one page, order it
    // case-insensitively; across pages the index order is kept so pages never overlap or skip.
    let page = await reader.filter(result.page);
    if (sort === "title" && result.isDone && !args.paginationOpts.cursor) page = [...page].sort(sorter(sort));
    return { ...result, page: await withExtras(ctx, profile, ids, page, { scope }) };
  },
});

/** The order a scope's sort index walks pages in (ties by creation, in the index's direction). */
function indexOrder(sort: ListSort) {
  return (a: Doc<"documents">, b: Doc<"documents">) => {
    switch (sort) {
      case "created":
        return b.createdAt - a.createdAt || b._creationTime - a._creationTime;
      case "title":
        return a.title < b.title ? -1 : a.title > b.title ? 1 : a._creationTime - b._creationTime;
      case "manual":
        return a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : a._creationTime - b._creationTime;
      default:
        return b.updatedAt - a.updatedAt || b._creationTime - a._creationTime;
    }
  };
}

function sorter(sort: ListSort) {
  return (a: Doc<"documents">, b: Doc<"documents">) => {
    switch (sort) {
      case "created":
        return b.createdAt - a.createdAt;
      case "title":
        return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
      case "manual":
        return a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0;
      default:
        return b.updatedAt - a.updatedAt;
    }
  };
}

/** Document metadata, breadcrumbs and the caller's access. Blocks are a separate subscription (blocks.list). */
/** Notes one spotlightText call reads. */
export const SPOTLIGHT_TEXT_MAX = 50;
/** The most of a note's text Spotlight is given. */
export const SPOTLIGHT_TEXT_CHARS = 50_000;

/**
 * The Mac app's Spotlight index: each named note's whole text (its search text, title included), for notes the
 * caller can open. `text` is null for a note that's gone, in the Trash, or locked or end-to-end encrypted (those
 * never go into Spotlight).
 */
export const spotlightText = query({
  args: { ids: v.array(v.string()) },
  handler: async (ctx, args) => {
    if (args.ids.length > SPOTLIGHT_TEXT_MAX) fail("invalid_argument", `At most ${SPOTLIGHT_TEXT_MAX} notes at a time.`);
    const profile = await requireProfile(ctx);
    const out: { id: string; text: string | null }[] = [];
    for (const id of new Set(args.ids)) {
      const doc = await getDocumentByPublicId(ctx, id);
      const open = doc && !doc.inTrash && !doc.deletedAt && accessAtLeast(await documentAccess(ctx, profile, doc), "read");
      const sealed = doc && (doc.sealedAt !== undefined || sealedFieldsOf(doc) !== undefined || doc.locked === true || doc.lockedVia !== undefined);
      out.push({ id, text: open && !sealed ? (await noteText(ctx, doc._id)).slice(0, SPOTLIGHT_TEXT_CHARS) : null });
    }
    return out;
  },
});

export const get = query({
  args: { documentId: v.string() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const doc = await getDocumentByPublicId(ctx, args.documentId);
    if (!doc) return null;
    const access = await documentAccess(ctx, profile, doc);
    if (access === "none") return null;
    const ids = new IdResolver(ctx);
    const breadcrumbs: { id: string; title: string; icon: string | null; sealed?: ReturnType<typeof sealedFieldsOf> }[] = [];
    let cursor = doc.parentDocumentId ? await ctx.db.get(doc.parentDocumentId) : null;
    for (let i = 0; cursor && i < MAX_PAGE_DEPTH; i++) {
      if (accessAtLeast(await documentAccess(ctx, profile, cursor), "read")) {
        breadcrumbs.unshift({ id: cursor.publicId, title: cursor.title, icon: cursor.icon ?? null, ...sealedOf(cursor) });
      }
      cursor = cursor.parentDocumentId ? await ctx.db.get(cursor.parentDocumentId) : null;
    }
    const scope = scopeOfRow(doc);
    // In the document's scope (its Personal's owner, or a member of its workspace), not only a guest on it.
    const inItsScope = scope.kind === "personal" ? scope.profileId === profile._id : Boolean(await membership(ctx, profile._id, scope.workspaceId));
    // A guest sees the page, not how the workspace (or someone's Personal) is organized: no folder, tag
    // or home-folder names. Nobody gets a parent they can't open (withExtras → Placement).
    const [extras] = await withExtras(ctx, profile, ids, [doc]);
    const document = inItsScope ? extras! : { ...extras!, folderId: null, tags: [], homeFolder: null };
    // A nested page lives where its top-level note does (its own folder is never set).
    let top = doc;
    for (let i = 0; top.parentDocumentId && i < MAX_PAGE_DEPTH; i++) {
      const parent = await ctx.db.get(top.parentDocumentId);
      if (!parent) break;
      top = parent;
    }
    const folderId = doc.folderId ?? top.folderId;
    const folder = inItsScope && folderId ? await ctx.db.get(folderId) : null;
    const lastEditor = await ctx.db.get(doc.lastEditedBy);
    const creator = await ctx.db.get(doc.createdBy);
    return {
      document,
      access,
      isMember: inItsScope,
      folder: folder && !folder.deletedAt ? { id: folder.publicId, name: folder.name, ...sealedNameOf(folder) } : null,
      breadcrumbs,
      lastEditedBy: lastEditor?.displayName ?? null,
      createdByName: creator?.displayName ?? null,
      inTrash: doc.inTrash,
    };
  },
});

/** Titles/icons for a set of documents (page cards, links, breadcrumbs). Unreadable ids are omitted. */
export const titles = query({
  args: { documentIds: v.array(v.string()) },
  handler: async (ctx, args) => {
    const profile = await optionalProfile(ctx);
    if (!profile) return {};
    const out: Record<string, { title: string; icon: string | null; excerpt: string; inTrash: boolean; cover: Doc<"documents">["cover"]; style: Doc<"documents">["style"]; sealed?: ReturnType<typeof sealedFieldsOf> }> = {};
    for (const id of args.documentIds.slice(0, 200)) {
      const d = await getDocumentByPublicId(ctx, id);
      if (!d) continue;
      if (!accessAtLeast(await documentAccess(ctx, profile, d), "read")) continue;
      out[id] = { title: d.title, icon: d.icon ?? null, excerpt: d.excerpt, inTrash: d.inTrash, cover: d.cover, style: d.style, ...sealedOf(d) };
    }
    return out;
  },
});

export const children = query({
  args: { documentId: v.string() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const { doc } = await requireDocument(ctx, profile, args.documentId, "read");
    const kids = await ctx.db
      .query("documents")
      .withIndex("by_parent", (q) => q.eq("parentDocumentId", doc._id))
      .take(500);
    const ids = new IdResolver(ctx);
    const reader = await PageReader.forScope(ctx, profile, scopeOfRow(doc));
    const readable = await reader.filter(kids.filter((k) => !k.inTrash && k.kind !== "collectionRow"));
    // A guest gets no folder ids (and the parent is this page, which they can open).
    const place = new Placement(ctx, profile);
    const out: DocumentSummary[] = [];
    for (const k of readable) out.push(await place.summary(ids, k));
    return out;
  },
});

/** At most this many pages in a note's page tree (the sidebar lists them all, so it stays small). */
const PAGE_TREE_LIMIT = 300;

/**
 * A note and all its nested pages, for the page tree in a note's sidebar: the top-level note this page
 * belongs to (the highest parent this person can open, without skipping one they can't) and every page
 * under it they can open, parents before children, in the order they were made.
 */
export const pageTree = query({
  args: { documentId: v.string() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    // (A page made on this device may not have reached the server yet: no tree until it has.)
    const doc = await getDocumentByPublicId(ctx, args.documentId);
    if (!doc || !accessAtLeast(await documentAccess(ctx, profile, doc), "read")) return null;
    const reader = await PageReader.forScope(ctx, profile, scopeOfRow(doc));
    let root = doc;
    for (let i = 0; root.parentDocumentId && i < MAX_PAGE_DEPTH; i++) {
      const parent = await ctx.db.get(root.parentDocumentId);
      if (!parent || parent.inTrash || !(await reader.filter([parent])).length) break;
      root = parent;
    }
    const pages: { id: string; title: string; parentId: string | null; depth: number; sealed?: ReturnType<typeof sealedFieldsOf> }[] = [];
    let truncated = false;
    const walk = async (page: Doc<"documents">, parentId: string | null, depth: number): Promise<void> => {
      if (pages.length >= PAGE_TREE_LIMIT) {
        truncated = true;
        return;
      }
      pages.push({ id: page.publicId, title: page.title, parentId, depth, ...sealedOf(page) });
      if (depth >= 8) return;
      const kids = await ctx.db
        .query("documents")
        .withIndex("by_parent", (q) => q.eq("parentDocumentId", page._id))
        .take(100);
      const readable = await reader.filter(kids.filter((k) => !k.inTrash && k.kind !== "collectionRow"));
      for (const k of readable.sort((a, b) => a._creationTime - b._creationTime)) await walk(k, page.publicId, depth + 1);
    };
    await walk(root, null, 0);
    return { rootId: root.publicId, pages, truncated };
  },
});

/** Backlinks (documents linking here) and unlinked mentions (documents mentioning the title). */
export const backlinks = query({
  args: { documentId: v.string() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const doc = await getDocumentByPublicId(ctx, args.documentId);
    if (!doc || !accessAtLeast(await documentAccess(ctx, profile, doc), "read")) return { linked: [], unlinked: [] };
    const links = await ctx.db
      .query("documentLinks")
      .withIndex("by_target", (q) => q.eq("targetPublicId", doc.publicId))
      .take(200);
    const seen = new Set<string>();
    const linked: { id: string; title: string; icon: string | null; excerpt: string; sealed?: ReturnType<typeof sealedFieldsOf> }[] = [];
    for (const l of links) {
      if (seen.has(l.sourceDocumentId)) continue;
      seen.add(l.sourceDocumentId);
      const src = await ctx.db.get(l.sourceDocumentId);
      if (!src || src.inTrash) continue;
      if (!accessAtLeast(await documentAccess(ctx, profile, src), "read")) continue;
      linked.push({ id: src.publicId, title: src.title, icon: src.icon ?? null, excerpt: src.excerpt.slice(0, 140), ...sealedOf(src) });
    }
    const unlinked: typeof linked = [];
    const title = doc.title.trim();
    if (title.length >= 3) {
      const scope = scopeOfRow(doc);
      const phrase = `"${title.replace(/"/g, "")}"`;
      const hits = await ctx.db
        .query("documentText")
        .withSearchIndex("search_text", (q) =>
          scope.kind === "personal"
            ? q.search("searchText", phrase).eq("ownerProfileId", scope.profileId).eq("inTrash", false)
            : q.search("searchText", phrase).eq("workspaceId", scope.workspaceId).eq("inTrash", false),
        )
        .take(30);
      const needle = title.toLowerCase();
      for (const r of hits) {
        if (r.documentId === doc._id || seen.has(r.documentId) || !r.searchText.toLowerCase().includes(needle)) continue;
        const h = await ctx.db.get(r.documentId);
        if (!h || h.sealedAt !== undefined) continue;
        if (!accessAtLeast(await documentAccess(ctx, profile, h), "read")) continue;
        unlinked.push({ id: h.publicId, title: h.title, icon: h.icon ?? null, excerpt: h.excerpt.slice(0, 140) });
      }
    }
    return { linked, unlinked };
  },
});

/** Info inspector: counts, timestamps and recent activity (snapshots and editors). No content. */
export const info = query({
  args: { documentId: v.string() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const { doc } = await requireDocument(ctx, profile, args.documentId, "read");
    const snapshots = await ctx.db
      .query("documentSnapshots")
      .withIndex("by_document", (q) => q.eq("documentId", doc._id))
      .order("desc")
      .take(10);
    const activity = [];
    for (const s of snapshots) {
      const who = await ctx.db.get(s.createdBy);
      activity.push({ kind: "snapshot" as const, at: s.createdAt, by: who?.displayName ?? "Someone", reason: s.reason });
    }
    const creator = await ctx.db.get(doc.createdBy);
    const editor = await ctx.db.get(doc.lastEditedBy);
    return {
      wordCount: doc.wordCount,
      charCount: doc.charCount,
      blockCount: doc.blockCount,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      createdBy: creator?.displayName ?? "Someone",
      lastEditedBy: editor?.displayName ?? "Someone",
      activity,
    };
  },
});

export const recent = query({
  args: { scope: vScopeArg, limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const { scope } = await resolveScope(ctx, profile, args.scope);
    const rows = await ctx.db
      .query("recents")
      .withIndex("by_profile_viewed", (q) => q.eq("profileId", profile._id))
      .order("desc")
      .take(60);
    const ids = new IdResolver(ctx);
    const homes = new HomeFolders(ctx);
    const place = new Placement(ctx, profile);
    const out: (DocumentSummary & { homeFolder: HomeFolder | null })[] = [];
    for (const r of rows) {
      if (!inScope(r, scope)) continue;
      const d = await ctx.db.get(r.documentId);
      if (!d || d.inTrash) continue;
      if (!accessAtLeast(await documentAccess(ctx, profile, d), "read")) continue;
      out.push({ ...(await place.summary(ids, d)), homeFolder: await homes.of(d) });
      if (out.length >= Math.min(args.limit ?? 8, 30)) break;
    }
    return out;
  },
});

/** Opening a note again within this long of last seeing it (and without leaving it) is the same visit. */
const VISIT_GAP_MS = 30_000;

/** The newest block change in a note: its blocks' highest `seq` (0 while it has none). */
export async function latestBlockSeq(ctx: QueryCtx | MutationCtx, documentId: Id<"documents">): Promise<number> {
  const last = await ctx.db
    .query("blocks")
    .withIndex("by_document_seq", (q) => q.eq("documentId", documentId))
    .order("desc")
    .first();
  return last?.seq ?? 0;
}

/**
 * How far a person has now seen a note (recents.seenSeq, for Changes): its newest block change, and for people
 * who can edit it, the version holding it as it is now, so what others change after can be shown word by word
 * and undone. With `save` that version is saved now when the newest one is older (leaving the note, marking it
 * seen); without (opening it), the newest one is used only when it already holds the note as it is, so opening
 * a note never writes to it while its editor loads.
 */
export async function seenMark(ctx: MutationCtx, doc: Doc<"documents">, canEdit: boolean, save = true): Promise<{ seenSeq: number; seenAt: number; seenVersionId: Id<"documentSnapshots"> | undefined }> {
  let seenVersionId: Id<"documentSnapshots"> | undefined;
  if (canEdit && !doc.inTrash && !save) {
    const last = await ctx.db
      .query("documentSnapshots")
      .withIndex("by_document", (q) => q.eq("documentId", doc._id))
      .order("desc")
      .first();
    const waiting = await ctx.db
      .query("documentEdits")
      .withIndex("by_document", (q) => q.eq("documentId", doc._id))
      .first();
    if (last && !waiting && last.contentSeq === doc.contentSeq) seenVersionId = last._id;
  } else if (canEdit && !doc.inTrash) {
    const saved = await snapshot(ctx, doc, doc.lastEditedBy, "idle");
    const row = saved.id
      ? await ctx.db
          .query("documentSnapshots")
          .withIndex("by_public_id", (q) => q.eq("publicId", saved.id!))
          .unique()
      : null;
    seenVersionId = row?._id;
  }
  return { seenSeq: await latestBlockSeq(ctx, doc._id), seenAt: Date.now(), seenVersionId };
}

export const recordView = mutation({
  args: { documentId: v.string() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const doc = await getDocumentByPublicId(ctx, args.documentId);
    const access = doc ? await documentAccess(ctx, profile, doc) : "none";
    if (!doc || !accessAtLeast(access, "read")) return null;
    const canEdit = accessAtLeast(access, "write");
    const existing = await ctx.db
      .query("recents")
      .withIndex("by_profile_document", (q) => q.eq("profileId", profile._id).eq("documentId", doc._id))
      .unique();
    const now = Date.now();
    if (existing) {
      // Opening a note is seeing it: what changed in it is no longer new in Changes. A new visit (they left it,
      // or haven't been in it for a while) also starts "Since you were away" from where they'd seen it up to;
      // opening it again straight away (a reload) is the same visit.
      const stale = now - existing.viewedAt > 30_000;
      const unseen = existing.seenSeq !== (await latestBlockSeq(ctx, doc._id));
      const newVisit = existing.leftAt !== undefined || now - (existing.seenAt ?? 0) > VISIT_GAP_MS;
      if (stale || unseen || newVisit) {
        await ctx.db.patch(existing._id, {
          ...(stale ? { viewedAt: now } : {}),
          ...(newVisit ? { awaySeq: existing.seenSeq, awayAt: existing.seenAt, leftAt: undefined } : {}),
          ...(unseen ? await seenMark(ctx, doc, canEdit, false) : {}),
        });
      }
    } else {
      await insertScoped(ctx, "recents", scopeOfRow(doc), { profileId: profile._id, documentId: doc._id, viewedAt: now, ...(await seenMark(ctx, doc, canEdit, false)) });
    }
    // Opening a note removed from Recent notes brings it back there.
    const hidden = await ctx.db
      .query("recentHidden")
      .withIndex("by_profile_document", (q) => q.eq("profileId", profile._id).eq("documentId", doc._id))
      .unique();
    if (hidden) await ctx.db.delete(hidden._id);
    return null;
  },
});

/**
 * Home's "Recent notes": the scope's most recently edited notes, minus the ones this person removed
 * from the list (until they're edited again or reopened; see recentHidden in the schema).
 */
export const recentNotes = query({
  args: { scope: vScopeArg, limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const standing = await resolveScope(ctx, profile, args.scope);
    const { scope } = standing;
    const limit = Math.max(1, Math.min(args.limit ?? 10, 30));
    const hiddenBase = ctx.db.query("recentHidden");
    const hiddenRows = await (
      scope.kind === "personal"
        ? hiddenBase.withIndex("by_profile_owner", (q) => q.eq("profileId", profile._id).eq("ownerProfileId", scope.profileId))
        : hiddenBase.withIndex("by_profile_workspace", (q) => q.eq("profileId", profile._id).eq("workspaceId", scope.workspaceId))
    ).take(500);
    const hidden = new Map(hiddenRows.map((h) => [h.documentId, h.hiddenAt]));
    const candidates = await scopeDocuments(ctx, scope, false, "updated")
      .filter((q) =>
        q.and(
          q.or(q.eq(q.field("kind"), "document"), q.eq(q.field("kind"), "daily")),
          q.eq(q.field("archivedAt"), undefined),
          q.eq(q.field("parentDocumentId"), undefined),
        ),
      )
      .take(Math.min(200, limit * 2 + hidden.size));
    const shown = candidates.filter((d) => {
      const at = hidden.get(d._id);
      return at === undefined || d.updatedAt > at;
    });
    const page = (await new PageReader(ctx, profile, standing).filter(shown)).slice(0, limit);
    return await withExtras(ctx, profile, new IdResolver(ctx), page, { scope });
  },
});

const MAX_RECENT_BATCH = 50;

/** Removes notes from this person's Recent notes on Home (nobody else's list changes). */
export const hideFromRecent = mutation({
  args: { documentIds: v.array(v.string()) },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    if (args.documentIds.length > MAX_RECENT_BATCH) fail("limit_exceeded", `At most ${MAX_RECENT_BATCH} notes at a time.`);
    const now = Date.now();
    let hidden = 0;
    for (const id of new Set(args.documentIds)) {
      const doc = await getDocumentByPublicId(ctx, id);
      if (!doc || !accessAtLeast(await documentAccess(ctx, profile, doc), "read")) continue;
      const existing = await ctx.db
        .query("recentHidden")
        .withIndex("by_profile_document", (q) => q.eq("profileId", profile._id).eq("documentId", doc._id))
        .unique();
      if (existing) await ctx.db.patch(existing._id, { hiddenAt: now });
      else await insertScoped(ctx, "recentHidden", scopeOfRow(doc), { profileId: profile._id, documentId: doc._id, hiddenAt: now });
      hidden++;
    }
    return { hidden };
  },
});

/** Undoes hideFromRecent. Only ever touches the caller's own rows. */
export const showInRecent = mutation({
  args: { documentIds: v.array(v.string()) },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    if (args.documentIds.length > MAX_RECENT_BATCH) fail("limit_exceeded", `At most ${MAX_RECENT_BATCH} notes at a time.`);
    for (const id of new Set(args.documentIds)) {
      const doc = await getDocumentByPublicId(ctx, id);
      if (!doc) continue;
      const row = await ctx.db
        .query("recentHidden")
        .withIndex("by_profile_document", (q) => q.eq("profileId", profile._id).eq("documentId", doc._id))
        .unique();
      if (row) await ctx.db.delete(row._id);
    }
    return null;
  },
});

// ---------------------------------------------------------------- mutations

async function writableDoc(ctx: MutationCtx, publicId: string, need: "write" | "manage" = "write") {
  const profile = await requireProfile(ctx);
  await assertWritable(ctx, profile);
  const { doc } = await requireDocument(ctx, profile, publicId, need);
  return { profile, doc };
}

export async function touchDoc(ctx: MutationCtx, doc: Doc<"documents">, patch: Partial<Doc<"documents">>, actor: Id<"profiles">) {
  const seq = await nextSeq(ctx, scopeOfRow(doc));
  await ctx.db.patch(doc._id, { ...patch, seq, revision: doc.revision + 1, updatedAt: Date.now(), lastEditedBy: actor });
}

/**
 * Online document creation in a scope: the caller's Personal, or a workspace where they can edit (offline
 * clients use sync.push with a document.create op). A nested page goes to its parent's scope.
 */
export const create = mutation({
  args: {
    scope: vScopeArg,
    id: v.optional(v.string()),
    title: v.optional(v.string()),
    icon: v.optional(v.string()),
    kind: v.optional(vDocumentKind),
    parentDocumentId: v.optional(v.string()),
    folderId: v.optional(v.string()),
    templateId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    await resolveScope(ctx, profile, args.scope, "edit");
    const engine = new SyncEngine(ctx, profile, "server");
    const [result] = await engine.applyAll(args.scope, [
      {
        opId: ulid(),
        kind: "document.create",
        document: {
          id: args.id ?? ulid(),
          parentDocumentId: args.parentDocumentId ?? null,
          folderId: args.folderId ?? null,
          kind: args.kind === "template" ? "template" : "document",
          title: args.title ?? "",
          icon: args.icon ?? null,
          templateId: args.templateId ?? null,
        },
      },
    ]);
    if (!result || result.status === "rejected") fail("invalid_argument", result?.error?.message ?? "Could not create the document.");
    return result.document!;
  },
});

export async function setStarredAs(ctx: MutationCtx, profile: Doc<"profiles">, args: { documentId: string; starred: boolean }) {
  const { doc } = await requireDocument(ctx, profile, args.documentId, "read");
  const existing = await ctx.db
    .query("stars")
    .withIndex("by_profile_document", (q) => q.eq("profileId", profile._id).eq("documentId", doc._id))
    .unique();
  if (args.starred && !existing) {
    await insertScoped(ctx, "stars", scopeOfRow(doc), { profileId: profile._id, documentId: doc._id, createdAt: Date.now() });
  } else if (!args.starred && existing) {
    await ctx.db.delete(existing._id);
  }
  return null;
}

export const setStarred = mutation({
  args: { documentId: v.string(), starred: v.boolean() },
  handler: async (ctx, args) => {
    return await setStarredAs(ctx, await requireProfile(ctx), args);
  },
});

export const setArchived = mutation({
  args: { documentId: v.string(), archived: v.boolean() },
  handler: async (ctx, args) => {
    const { profile, doc } = await writableDoc(ctx, args.documentId);
    await touchDoc(ctx, doc, { archivedAt: args.archived ? Date.now() : undefined }, profile._id);
    return null;
  },
});

export async function descendantsOf(ctx: QueryCtx | MutationCtx, root: Doc<"documents">): Promise<Doc<"documents">[]> {
  const out: Doc<"documents">[] = [];
  const queue: Id<"documents">[] = [root._id];
  while (queue.length && out.length < 2000) {
    const id = queue.shift()!;
    const kids = await ctx.db
      .query("documents")
      .withIndex("by_parent", (q) => q.eq("parentDocumentId", id))
      .collect();
    for (const k of kids) {
      out.push(k);
      queue.push(k._id);
    }
  }
  return out;
}

/**
 * The pages under `root` that `profile` may not edit, each with everything below it: pages someone restricted
 * that they have no way into. Trashing or deleting a page doesn't reach those (see setTrashState and
 * canDeletePermanently). Nothing to look for when they manage the place, or when `root` is itself inside a
 * restriction: the people a restriction lets in reach every page under it. `below` is descendantsOf(root),
 * parents before their sub-pages (read here when not given).
 */
export async function unwritableUnder(ctx: QueryCtx | MutationCtx, profile: Doc<"profiles">, root: Doc<"documents">, below?: Doc<"documents">[]): Promise<Set<Id<"documents">>> {
  const blocked = new Set<Id<"documents">>();
  const info = await documentAccessInfo(ctx, profile, root);
  if (info.restricted || info.access === "manage") return blocked;
  // Pages under a restricted page they can edit: the same restriction, so the same answer (not asked again).
  const cleared = new Set<Id<"documents">>();
  for (const d of below ?? (await descendantsOf(ctx, root))) {
    if (d.parentDocumentId !== undefined && blocked.has(d.parentDocumentId)) blocked.add(d._id);
    else if (d.parentDocumentId !== undefined && cleared.has(d.parentDocumentId)) cleared.add(d._id);
    else if (d.accessMode === "restricted") (accessAtLeast(await documentAccess(ctx, profile, d), "write") ? cleared : blocked).add(d._id);
  }
  return blocked;
}

export async function setTrashState(ctx: MutationCtx, doc: Doc<"documents">, actor: Id<"profiles">, inTrash: boolean, stamp: number | undefined) {
  const seq = new SeqAllocator(ctx);
  const s = await seq.for(scopeOfRow(doc));
  const below = await descendantsOf(ctx, doc);
  // Moving a page to Trash takes its sub-pages along, but never a page the person couldn't edit (a restricted
  // page someone keeps under it): that one stays, with what's under it, and moves out to where its top-level
  // note was filed, still restricted, so it isn't deleted with a parent its people never trashed.
  const person = inTrash ? await ctx.db.get(actor) : null;
  const kept = person ? await unwritableUnder(ctx, person, doc, below) : new Set<Id<"documents">>();
  if (kept.size) {
    const home = (await pageChain(ctx, doc)).homeFolderId;
    for (const d of below) {
      if (!kept.has(d._id) || (d.parentDocumentId !== undefined && kept.has(d.parentDocumentId))) continue;
      await ctx.db.patch(d._id, { parentDocumentId: undefined, folderId: home, seq: s, revision: d.revision + 1, updatedAt: Date.now() });
    }
  }
  const all = [doc, ...below.filter((d) => !kept.has(d._id))];
  for (const d of all) {
    // Restoring only brings back pages trashed together with the root.
    if (!inTrash && d._id !== doc._id && d.deletedAt !== doc.deletedAt) continue;
    await ctx.db.patch(d._id, {
      inTrash,
      deletedAt: stamp,
      deletedBy: inTrash ? actor : undefined,
      seq: s,
      revision: d.revision + 1,
      updatedAt: Date.now(),
    });
    const tasks = await ctx.db
      .query("tasks")
      .withIndex("by_document", (q) => q.eq("documentId", d._id))
      .collect();
    for (const t of tasks) await ctx.db.patch(t._id, { documentInTrash: inTrash });
    // Semantic search drops a trashed note's chunks, and indexes a restored one again. A sealed note has
    // neither an index nor webhooks (docs/E2EE_DESIGN.md §5.7).
    if (d.sealedAt !== undefined) continue;
    await queueIndex(ctx, { ...d, inTrash, deletedAt: stamp });
    if (inTrash) await emitWebhook(ctx, "note.deleted", (await ctx.db.get(d._id))!);
  }
  // Synced content these notes show goes to Trash with the last of them, and comes back with them.
  await refreshSourcesShownBy(ctx, all.map((d) => d._id), actor);
}

export const moveToTrash = mutation({
  args: { documentId: v.string() },
  handler: async (ctx, args) => {
    const { profile, doc } = await writableDoc(ctx, args.documentId);
    if (doc.inTrash) return null;
    await setTrashState(ctx, doc, profile._id, true, Date.now());
    return null;
  },
});

const RESTORE_PARENT_FIRST = "This page is inside a restricted page that's in Trash. Restore that page first, or ask someone who manages it.";

/**
 * Whether restoring `doc` on its own would open it up: its parent is still in Trash (so it would come back at
 * the top level), it's only restricted through a page above it, and the person doesn't manage it. Taking a
 * page out from under a restricted page is for its managers, however it's done (lib/syncEngine.ts updateDoc).
 */
async function restoreWouldOpen(ctx: MutationCtx, profile: Doc<"profiles">, doc: Doc<"documents">): Promise<boolean> {
  if (!doc.inTrash || !doc.parentDocumentId || doc.accessMode === "restricted") return false;
  const parent = await ctx.db.get(doc.parentDocumentId);
  if (parent && !parent.inTrash) return false;
  const info = await documentAccessInfo(ctx, profile, doc);
  return info.restricted && !accessAtLeast(info.access, "manage");
}

/** Brings a trashed page back (with the pages trashed together with it). Callers check write access. */
export async function restoreDoc(ctx: MutationCtx, doc: Doc<"documents">, actor: Id<"profiles">) {
  if (!doc.inTrash) return;
  // If the parent is still in Trash, restore to the top level (never out of a restriction, see restoreWouldOpen).
  if (doc.parentDocumentId) {
    const parent = await ctx.db.get(doc.parentDocumentId);
    if (!parent || parent.inTrash) {
      const person = await ctx.db.get(actor);
      if (!person || (await restoreWouldOpen(ctx, person, doc))) fail("forbidden", RESTORE_PARENT_FIRST);
      await ctx.db.patch(doc._id, { parentDocumentId: undefined });
    }
  }
  await setTrashState(ctx, (await ctx.db.get(doc._id))!, actor, false, undefined);
}

export async function restoreFromTrashAs(ctx: MutationCtx, profile: Doc<"profiles">, args: { documentId: string }) {
  await assertWritable(ctx, profile);
  const doc = await getDocumentByPublicId(ctx, args.documentId);
  if (!doc) fail("not_found", "Document not found.");
  const access = await documentAccess(ctx, profile, doc);
  if (access === "none") fail("not_found", "Document not found.");
  if (!accessAtLeast(access, "write")) fail("forbidden", "You can't restore this document.");
  await restoreDoc(ctx, doc, profile._id);
  return null;
}

export const restoreFromTrash = mutation({
  args: { documentId: v.string() },
  handler: async (ctx, args) => {
    return await restoreFromTrashAs(ctx, await requireProfile(ctx), args);
  },
});

/**
 * Who may delete a page for good: whoever manages it, or the person who created it while they can still
 * edit it (a creator who was removed, made view-only, or whose workspace is closing can't).
 */
export async function canDeletePermanently(ctx: MutationCtx | QueryCtx, profile: Doc<"profiles">, doc: Doc<"documents">, access?: Access) {
  const a = access ?? (await documentAccess(ctx, profile, doc));
  if (!accessAtLeast(a, "manage") && !(doc.createdBy === profile._id && accessAtLeast(a, "write"))) return false;
  // Deleting a page takes the pages under it with it: not while one of them is a page they couldn't edit.
  return (await unwritableUnder(ctx, profile, doc)).size === 0;
}

/**
 * Queues a trashed page (and its nested pages) for permanent deletion by the deletion-job runner, which
 * works through the cascade (blocks, tasks, files, versions, comments…) in bounded batches. A page that
 * already has a job waiting isn't queued twice. Callers schedule the runner.
 */
async function queueDeletion(ctx: MutationCtx, doc: Doc<"documents">, requestedBy: Id<"profiles">, reason: string): Promise<void> {
  const existing = await ctx.db
    .query("deletionJobs")
    .withIndex("by_target", (q) => q.eq("kind", "document").eq("targetId", doc._id))
    .order("desc")
    .first();
  if (existing && (existing.status === "scheduled" || existing.status === "running")) return;
  await ctx.db.insert("deletionJobs", {
    kind: "document",
    targetId: doc._id,
    requestedBy,
    requestedByAdmin: false,
    reason,
    scheduledFor: Date.now(),
    status: "scheduled",
    progress: 0,
    createdAt: Date.now(),
  });
}

/** Permanent deletion is irreversible: requires manage access, the document to be in Trash, and the title typed back. */
export const deletePermanently = mutation({
  args: { documentId: v.string(), confirmTitle: v.string() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    const doc = await getDocumentByPublicId(ctx, args.documentId);
    if (!doc) fail("not_found", "Document not found.");
    const access = await documentAccess(ctx, profile, doc);
    if (access === "none") fail("not_found", "Document not found.");
    if (!(await canDeletePermanently(ctx, profile, doc, access))) fail("forbidden", "Only the owner or a workspace admin can delete permanently.");
    if (!doc.inTrash) fail("invalid_argument", "Move the document to Trash first.");
    // A sealed note's title is checked on the device, which sends "sealed" (docs/E2EE_DESIGN.md §5.7).
    const expected = doc.sealedAt !== undefined ? "sealed" : doc.title.trim() || "Untitled";
    if (args.confirmTitle.trim() !== expected) fail("invalid_argument", "Type the document title to confirm.");
    await queueDeletion(ctx, doc, profile._id, "user_request");
    await ctx.scheduler.runAfter(0, internal.maintenance.runDeletionJobs, {});
    return null;
  },
});

/** The top of a trashed page's trashed ancestry: the page whose deletion takes this one with it. */
async function trashRoot(ctx: QueryCtx | MutationCtx, doc: Doc<"documents">): Promise<Doc<"documents">> {
  let root = doc;
  for (let i = 0; root.parentDocumentId && i < MAX_PAGE_DEPTH; i++) {
    const parent = await ctx.db.get(root.parentDocumentId);
    if (!parent || !parent.inTrash) break;
    root = parent;
  }
  return root;
}

const TRASH_COUNT_CAP = 500;

/**
 * How many pages in this scope's Trash the caller can open (`total`) and how many emptying it would delete
 * for them (pages they can't delete stay), over the newest TRASH_COUNT_CAP trashed pages, with `more` set
 * beyond it. For the "Empty Trash" confirmation. A restricted page the caller can't open is never counted.
 */
export const trashSummary = query({
  args: { scope: vScopeArg },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const standing = await resolveScope(ctx, profile, args.scope);
    const { scope, level } = standing;
    const fetched = (await scopeDocuments(ctx, scope, true, "created").take(TRASH_COUNT_CAP + 1)).filter((d) => d.kind !== "synced");
    const trashed = await new PageReader(ctx, profile, standing).filter(fetched);
    let deletable = 0;
    if (levelAtLeast(level, "edit")) {
      const verdicts = new Map<Id<"documents">, boolean>();
      for (const d of trashed.slice(0, TRASH_COUNT_CAP)) {
        const root = await trashRoot(ctx, d);
        let ok = verdicts.get(root._id);
        if (ok === undefined) {
          ok = await canDeletePermanently(ctx, profile, root);
          verdicts.set(root._id, ok);
        }
        if (ok) deletable++;
      }
    }
    return { total: Math.min(trashed.length, TRASH_COUNT_CAP), deletable, more: trashed.length > TRASH_COUNT_CAP };
  },
});

const EMPTY_TRASH_PAGE = 100;

/**
 * One page of "Empty Trash": queues deletion of the trashed pages (roots of trashed trees) the person may
 * delete. A large Trash continues in follow-up mutations so no single one runs into Convex's limits.
 */
async function emptyTrashPage(ctx: MutationCtx, profile: Doc<"profiles">, scope: Scope, cursor: string | null) {
  const page = await scopeDocuments(ctx, scope, true, "created").paginate({ cursor, numItems: EMPTY_TRASH_PAGE });
  let queued = 0;
  for (const d of page.page) {
    if (d.parentDocumentId) {
      const parent = await ctx.db.get(d.parentDocumentId);
      if (parent?.inTrash) continue; // deleted with its root
    }
    if (!(await canDeletePermanently(ctx, profile, d))) continue;
    await queueDeletion(ctx, d, profile._id, "empty_trash");
    queued++;
  }
  if (queued) await ctx.scheduler.runAfter(0, internal.maintenance.runDeletionJobs, {});
  if (!page.isDone) await ctx.scheduler.runAfter(0, internal.documents.emptyTrashContinue, { profileId: profile._id, scope, cursor: page.continueCursor });
  return { queued, done: page.isDone };
}

export const emptyTrash = mutation({
  args: { scope: vScopeArg },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    const { scope } = await resolveScope(ctx, profile, args.scope, "edit");
    await consume(ctx, "bulk", profile._id);
    const r = await emptyTrashPage(ctx, profile, scope, null);
    return { scheduled: r.queued, continuing: !r.done };
  },
});

/** Follow-up pages of emptyTrash. Re-checks that the person may still do this before each page. */
/** A page's derived fields (search text, excerpt, counts, preview), refreshed after a large batch of edits. */
/** The end of a note's settle window (lib/editSettle.ts): writes a waiting edit and opens the next window. */
export const settleEdits = internalMutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, args) => {
    if (await settlePending(ctx, args.documentId)) await ctx.scheduler.runAfter(SETTLE_MS, internal.documents.settleEdits, { documentId: args.documentId });
    return null;
  },
});

export const refreshDerivedLater = internalMutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, args) => {
    const doc = await ctx.db.get(args.documentId);
    if (doc) await refreshDerived(ctx, doc);
    return null;
  },
});

export const emptyTrashContinue = internalMutation({
  args: { profileId: v.id("profiles"), scope: vScope, cursor: v.string() },
  handler: async (ctx, args) => {
    const profile = await ctx.db.get(args.profileId);
    if (!profile || profile.status !== "active") return null;
    const scope = args.scope;
    if (scope.kind === "personal") {
      if (scope.profileId !== profile._id) return null;
    } else {
      const member = await membership(ctx, profile._id, scope.workspaceId);
      if (!memberAtLeast(member, "edit")) return null;
    }
    await emptyTrashPage(ctx, profile, scope, args.cursor);
    return null;
  },
});

export const move = mutation({
  args: { documentId: v.string(), folderId: v.optional(v.union(v.string(), v.null())), parentDocumentId: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    const { doc } = await requireDocument(ctx, profile, args.documentId, "write");
    const engine = new SyncEngine(ctx, profile, "server");
    const patch: { folderId?: string | null; parentDocumentId?: string | null } = {};
    if (args.folderId !== undefined) patch.folderId = args.folderId;
    if (args.parentDocumentId !== undefined) patch.parentDocumentId = args.parentDocumentId;
    const [r] = await engine.applyAll(null, [
      { opId: ulid(), kind: "document.update", documentId: doc.publicId, patch, baseRevision: doc.revision },
    ]);
    if (r?.status === "rejected") fail("invalid_argument", r.error?.message ?? "Could not move the document.");
    return null;
  },
});

export const MAX_BULK = 50;

/**
 * One action on several notes at once (multi-select in lists, dragging to a folder): move to a folder,
 * star, archive, move to Trash, restore, or delete permanently. Each note is authorized on its own, as
 * the single-note mutations do; notes the caller can't change are skipped and counted, never fatal.
 * `previousFolders` (for "move") lets the client undo. Clients send at most MAX_BULK ids per call.
 */
export const bulkUpdate = mutation({
  args: {
    documentIds: v.array(v.string()),
    action: v.union(
      v.object({ kind: v.literal("move"), folderId: v.union(v.string(), v.null()) }),
      v.object({ kind: v.literal("star"), starred: v.boolean() }),
      v.object({ kind: v.literal("archive"), archived: v.boolean() }),
      v.object({ kind: v.literal("trash") }),
      v.object({ kind: v.literal("restore") }),
      v.object({ kind: v.literal("delete") }),
    ),
  },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const action = args.action;
    // Starring is personal (read access is enough), as in setStarred.
    if (action.kind !== "star") await assertWritable(ctx, profile);
    let ids = [...new Set(args.documentIds)];
    if (ids.length > MAX_BULK) fail("limit_exceeded", `At most ${MAX_BULK} notes at a time.`);
    if (action.kind === "restore") {
      // Parents before their nested pages, so a restored page lands back under its parent instead of at
      // the top level (restoring a page whose parent is still in Trash moves it out).
      const depth = new Map<string, number>();
      for (const id of ids) {
        let d = 0;
        let cursor = await getDocumentByPublicId(ctx, id);
        while (cursor?.parentDocumentId && d < MAX_PAGE_DEPTH) {
          cursor = await ctx.db.get(cursor.parentDocumentId);
          d++;
        }
        depth.set(id, d);
      }
      ids = [...ids].sort((a, b) => depth.get(a)! - depth.get(b)!);
    }
    const done: string[] = [];
    const previousFolders: Record<string, string | null> = {};
    if (!ids.length) return { done, skipped: 0, previousFolders };
    await consume(ctx, "bulk", profile._id);
    const need = action.kind === "star" ? "read" : "write";
    let skipped = 0;
    const moves: Doc<"documents">[] = [];
    for (const id of ids) {
      const found = await getDocumentByPublicId(ctx, id);
      const access = found ? await documentAccess(ctx, profile, found) : "none";
      if (!found || !accessAtLeast(access, need)) {
        skipped++;
        continue;
      }
      // Re-read: an earlier note in this batch may have taken this one with it (a nested page).
      const doc = (await ctx.db.get(found._id))!;
      let ok = true;
      switch (action.kind) {
        case "move":
          // Applied together below; counted there.
          if (!doc.inTrash) {
            moves.push(doc);
            continue;
          }
          ok = false;
          break;
        case "star": {
          const existing = await ctx.db
            .query("stars")
            .withIndex("by_profile_document", (q) => q.eq("profileId", profile._id).eq("documentId", doc._id))
            .unique();
          if (action.starred && !existing) await insertScoped(ctx, "stars", scopeOfRow(doc), { profileId: profile._id, documentId: doc._id, createdAt: Date.now() });
          else if (!action.starred && existing) await ctx.db.delete(existing._id);
          break;
        }
        case "archive":
          if (doc.inTrash) ok = false;
          else if (Boolean(doc.archivedAt) !== action.archived) await touchDoc(ctx, doc, { archivedAt: action.archived ? Date.now() : undefined }, profile._id);
          break;
        case "trash":
          if (!doc.inTrash) await setTrashState(ctx, doc, profile._id, true, Date.now());
          break;
        case "restore":
          // (A page that can't come back on its own is skipped, as restoreFromTrash refuses it.)
          if (await restoreWouldOpen(ctx, profile, doc)) ok = false;
          else await restoreDoc(ctx, doc, profile._id);
          break;
        case "delete":
          if (!doc.inTrash || !(await canDeletePermanently(ctx, profile, doc))) ok = false;
          // Exactly this page and its nested pages, as deletePermanently does.
          else await queueDeletion(ctx, doc, profile._id, "user_request");
          break;
      }
      if (ok) done.push(id);
      else skipped++;
    }
    if (moves.length) {
      // Moves take the same document.update path as a single move (and as offline clients).
      const resolver = new IdResolver(ctx);
      for (const d of moves) previousFolders[d.publicId] = await resolver.folder(d.folderId);
      const folderId = action.kind === "move" ? action.folderId : null;
      const engine = new SyncEngine(ctx, profile, "server");
      const results = await engine.applyAll(
        null,
        moves.map((d) => ({ opId: ulid(), kind: "document.update" as const, documentId: d.publicId, patch: { folderId }, baseRevision: d.revision })),
      );
      results.forEach((r, i) => {
        const id = moves[i]!.publicId;
        if (r.status === "rejected") {
          skipped++;
          delete previousFolders[id];
        } else done.push(id);
      });
    }
    if (action.kind === "delete" && done.length) await ctx.scheduler.runAfter(0, internal.maintenance.runDeletionJobs, {});
    return { done, skipped, previousFolders };
  },
});

export const reorder = mutation({
  args: { documentId: v.string(), afterDocumentId: v.union(v.string(), v.null()), beforeDocumentId: v.union(v.string(), v.null()) },
  handler: async (ctx, args) => {
    const { doc } = await writableDoc(ctx, args.documentId);
    const after = args.afterDocumentId ? await getDocumentByPublicId(ctx, args.afterDocumentId) : null;
    const before = args.beforeDocumentId ? await getDocumentByPublicId(ctx, args.beforeDocumentId) : null;
    let rank: string;
    try {
      rank = rankBetween(after?.rank ?? null, before?.rank ?? null);
    } catch {
      rank = rankBetween(after?.rank ?? null, null);
    }
    // Arranging pages is not an edit: bump revision/seq so clients refresh, but keep "last edited" as is.
    await ctx.db.patch(doc._id, { rank, seq: await nextSeq(ctx, scopeOfRow(doc)), revision: doc.revision + 1 });
    return { rank };
  },
});

/**
 * A copy made next to a page (Duplicate, a copy of a version) is never more open than the page: the copy of a
 * page under a restriction is restricted itself, wherever it lands (a template sits at the top level, and a
 * top-level page's copy next to it). `keep` then makes sure the person still opens their copy: where they
 * made the restriction it's now under they manage it; otherwise they get on it the access they had on the
 * original, never more (a grant that was on the original page alone doesn't reach its copy).
 */
export async function copyAccess(ctx: MutationCtx, profile: Doc<"profiles">, doc: Doc<"documents">): Promise<{ accessMode?: "restricted"; keep: (copy: Doc<"documents">) => Promise<void> }> {
  const info = await documentAccessInfo(ctx, profile, doc);
  if (!info.restricted) return { keep: async () => undefined };
  const keep = async (copy: Doc<"documents">) => {
    const role = maxShareRoleFor(info.access);
    if (!role || accessAtLeast(await documentAccess(ctx, profile, copy), roleToAccess(role))) return;
    await insertScoped(ctx, "documentPermissions", scopeOfRow(copy), { documentId: copy._id, profileId: profile._id, role, grantedBy: profile._id, createdAt: Date.now() });
  };
  return { accessMode: "restricted", keep };
}

export async function duplicateAs(ctx: MutationCtx, profile: Doc<"profiles">, args: { documentId: string; asTemplate?: boolean }) {
  await assertWritable(ctx, profile);
  const { doc } = await requireDocument(ctx, profile, args.documentId, "read");
  // A copy stays in the page's scope, so it needs the right to add pages there (a guest can't).
  const { scope } = await requireRowScope(ctx, profile, doc, "edit", "Document not found.");
  // Duplicating a sealed note (or into an encrypted space) is composed on the device (§6.7).
  if (doc.sealedAt !== undefined) failE2ee("e2ee_device_only");
  await requirePlainWriteInScope(ctx, scope);
  // The copy owns its files, so deleting the original for good leaves its images in place.
  const files = new FileCopies(ctx, profile);
  const blocks = await files.blocks(cloneBlocks((await liveBlocks(ctx, doc._id)).map(toWireBlock)));
  const closed = await copyAccess(ctx, profile, doc);
  const copy = await createDocument(ctx, {
    scope,
    actor: profile,
    title: args.asTemplate ? doc.title : `${doc.title || "Untitled"} (copy)`,
    icon: doc.icon,
    kind: args.asTemplate ? "template" : doc.kind === "template" ? "template" : "document",
    folderId: doc.folderId,
    parentDocumentId: args.asTemplate ? undefined : doc.parentDocumentId,
    style: doc.style,
    cover: await files.cover(doc.cover),
    accessMode: closed.accessMode,
    blocks,
  });
  await closed.keep(copy);
  await files.commit(copy);
  await copyCollectionsInto(ctx, copy);
  return await new Placement(ctx, profile).summary(new IdResolver(ctx), copy);
}

export const duplicate = mutation({
  args: { documentId: v.string(), asTemplate: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    return await duplicateAs(ctx, await requireProfile(ctx), args);
  },
});

// ---------------------------------------------------------------- daily notes
// Retired feature: kept read-only for clients that haven't updated yet. Quick Add uses the Inbox page.

export const daily = query({
  args: { scope: vScopeArg, date: v.string() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const { scope } = await resolveScope(ctx, profile, args.scope);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(args.date)) fail("invalid_argument", "Invalid date.");
    const doc = await scopeDailies(ctx, scope, profile._id, args.date, args.date).first();
    return doc && !doc.inTrash ? await new Placement(ctx, profile).summary(new IdResolver(ctx), doc) : null;
  },
});

export const dailyDates = query({
  args: { scope: vScopeArg, from: v.string(), to: v.string() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const { scope } = await resolveScope(ctx, profile, args.scope);
    const docs = await scopeDailies(ctx, scope, profile._id, args.from, args.to).take(400);
    return docs.filter((d) => !d.inTrash).map((d) => ({ id: d.publicId, date: d.dailyDate!, title: d.title, wordCount: d.wordCount, ...sealedOf(d) }));
  },
});

// ---------------------------------------------------------------- snapshots / version history

/** Version content is stored in chunks of at most this many characters: at 4 bytes a character at most, under the 1 MiB a row may hold. */
const SNAPSHOT_CHUNK = 250_000;
const MAX_VERSION_NAME = 80;

/**
 * What a stored version holds. `authors` (who last changed each block, and when) and `removed` (who deleted
 * the blocks that are gone since the version before) are on versions saved since who-edited-what was added;
 * they carry internal profile ids, so they never leave the backend as stored (see versionContent).
 */
interface VersionContent {
  title: string;
  icon: string | null;
  style?: Doc<"documents">["style"];
  blocks: WireBlock[];
  authors?: Record<string, [Id<"profiles">, number]>;
  removed?: Record<string, [Id<"profiles">, number]>;
}

/**
 * A version of an end-to-end encrypted note (docs/E2EE_DESIGN.md §5.4): its sealed title, appearance, meta
 * and blocks copied as they are (base64url ciphertext), so automatic versions, "before restore" versions and
 * retention keep working without the server reading anything. Devices open it (WP7 decoders). `authors` and
 * `removed` are the same per-block maps as in VersionContent (who and when only, never content).
 */
export interface SealedVersionContent {
  e2ee: 1;
  title: { c: string; k: number; mac?: string };
  appearance: { c: string; k: number };
  meta?: { c: string; k: number };
  blocks: { id: string; parentId: string | null; rank: string; c: string; k: number; mac: string; collapsed?: true }[];
  authors?: Record<string, [Id<"profiles">, number]>;
  removed?: Record<string, [Id<"profiles">, number]>;
}

/** Whether stored version content is a SealedVersionContent. */
function isSealedVersion(parsed: unknown): parsed is SealedVersionContent {
  return Boolean(parsed && typeof parsed === "object" && (parsed as { e2ee?: unknown }).e2ee === 1);
}

/** Refuses the server-side version tools that need plaintext (copy, restore, rewrite) for a sealed note. */
function deviceOnlyForSealed(doc: Doc<"documents">, snap?: Doc<"documentSnapshots">) {
  if (doc.sealedAt !== undefined || snap?.sealed) failE2ee("e2ee_device_only");
}

async function snapshotText(ctx: QueryCtx | MutationCtx, snap: Doc<"documentSnapshots">): Promise<string | null> {
  if (snap.content !== undefined) return snap.content;
  if (!snap.chunkCount) return null;
  const chunks = await ctx.db
    .query("snapshotChunks")
    .withIndex("by_snapshot", (q) => q.eq("snapshotId", snap._id))
    .collect();
  return chunks
    .sort((a, b) => a.index - b.index)
    .map((c) => c.data)
    .join("");
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function versionName(raw: string | undefined): string | undefined {
  const name = (raw ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_VERSION_NAME);
  return name || undefined;
}

/**
 * History belongs to the people who can edit the page, as in Google Docs: an old version can hold text that
 * was deleted on purpose, which someone who may only read the page shouldn't get back.
 */
async function historyDocument(ctx: QueryCtx | MutationCtx, publicId: string) {
  const profile = await requireProfile(ctx);
  const { doc } = await requireDocument(ctx, profile, publicId, "write");
  return { profile, doc };
}

async function versionByPublicId(ctx: QueryCtx | MutationCtx, publicId: string) {
  const snap = await ctx.db
    .query("documentSnapshots")
    .withIndex("by_public_id", (q) => q.eq("publicId", publicId))
    .unique();
  if (!snap) fail("not_found", "Version not found.");
  const doc = await ctx.db.get(snap.documentId);
  if (!doc) fail("not_found", "Version not found.");
  const { profile } = await historyDocument(ctx, doc.publicId);
  return { snap, doc, profile };
}

export const createSnapshot = mutation({
  args: {
    documentId: v.string(),
    reason: v.union(v.literal("idle"), v.literal("close"), v.literal("manual")),
    /** Names the version ("Name current version"); with no changes since the last version, that one is named. */
    name: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { profile, doc } = await writableDoc(ctx, args.documentId);
    // A sealed note's version is made blind; its name is sealed afterwards (e2ee.content.nameVersion).
    if (doc.sealedAt !== undefined && args.name) failE2ee("e2ee_required");
    return await snapshot(ctx, doc, profile._id, args.reason, versionName(args.name));
  },
});

/** An imported version's content at most (its title, look and blocks as JSON), and how many a note keeps. */
export const MAX_IMPORTED_SNAPSHOT_BYTES = 2_000_000;
export const MAX_IMPORTED_SNAPSHOT_BLOCKS = 5000;
export const MAX_IMPORTED_SNAPSHOTS_PER_NOTE = 200;

/**
 * A version brought along from somewhere else (a library moved from "Keep notes on my devices" into the
 * account, docs/LOCAL_MODE_PLAN.md §6.1): kept as it was, with the time it was saved there, reason "import".
 * Only the note's owner (a note of their own Personal), only so big, and rate limited. `id` is the client's
 * (a ULID): sending the same version again returns the one it made, so a move that stopped can go on.
 */
export const importSnapshot = mutation({
  args: {
    documentId: v.string(),
    id: v.string(),
    title: v.string(),
    icon: v.union(v.string(), v.null()),
    style: v.optional(vDocumentStyle),
    blocks: v.array(vWireBlock),
    createdAt: v.number(),
    name: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { profile, doc } = await writableDoc(ctx, args.documentId);
    if (doc.ownerProfileId !== profile._id) fail("forbidden", "Only the note's owner can bring in its history.");
    // A sealed note's history comes in sealed (e2ee.content.importVersion).
    if (doc.sealedAt !== undefined) failE2ee("e2ee_required");
    if (!isValidId(args.id)) fail("invalid_argument", "Invalid version id.");
    const existing = await ctx.db
      .query("documentSnapshots")
      .withIndex("by_public_id", (q) => q.eq("publicId", args.id))
      .unique();
    if (existing) {
      if (existing.documentId !== doc._id) fail("invalid_argument", "That version id is taken.");
      return { id: existing.publicId, created: false };
    }
    if (args.blocks.length > MAX_IMPORTED_SNAPSHOT_BLOCKS) fail("limit_exceeded", "That version has too many blocks to bring in.");
    const stored: VersionContent = { title: args.title.slice(0, 300), icon: args.icon, ...(args.style ? { style: args.style } : {}), blocks: args.blocks as WireBlock[] };
    const content = JSON.stringify(stored);
    if (content.length > MAX_IMPORTED_SNAPSHOT_BYTES) fail("limit_exceeded", "That version is too big to bring in.");
    // What a version holds becomes the note when it's restored: its blocks are checked like any block that's
    // saved, and each id is used once. (An id that belongs to another note gets a new one on restore, rewritePage.)
    const importedIds = new Set<string>();
    for (const b of args.blocks as WireBlock[]) {
      const issues = validateWireBlock(b);
      if (issues.length) fail("invalid_block", `${issues[0]!.path}: ${issues[0]!.message}`);
      if (importedIds.has(b.id)) fail("invalid_block", "id: used twice");
      importedIds.add(b.id);
    }
    const imported = (
      await ctx.db
        .query("documentSnapshots")
        .withIndex("by_document", (q) => q.eq("documentId", doc._id))
        .take(MAX_IMPORTED_SNAPSHOTS_PER_NOTE * 2)
    ).filter((r) => r.reason === "import").length;
    if (imported >= MAX_IMPORTED_SNAPSHOTS_PER_NOTE) fail("limit_exceeded", "This note already has as much imported history as it can keep.");
    await consume(ctx, "snapshotImport", profile._id);
    const chunks = content.match(new RegExp(`[\\s\\S]{1,${SNAPSHOT_CHUNK}}`, "gu")) ?? [""];
    const now = Date.now();
    const snapshotId = await insertScoped(ctx, "documentSnapshots", scopeOfRow(doc), {
      documentId: doc._id,
      publicId: args.id,
      reason: "import",
      title: stored.title,
      chunkCount: chunks.length,
      blockCount: args.blocks.length,
      sizeBytes: content.length,
      // Never the note's own: an imported version is never taken for "nothing changed since".
      contentSeq: -1,
      createdBy: profile._id,
      // When it was saved where it came from (never in the future).
      createdAt: Number.isFinite(args.createdAt) ? Math.max(0, Math.min(args.createdAt, now)) : now,
      name: versionName(args.name),
      editors: [profile._id],
    });
    for (const [index, data] of chunks.entries()) await ctx.db.insert("snapshotChunks", { snapshotId, index, data });
    return { id: args.id, created: true };
  },
});

/**
 * Saves a version of a page (when it changed since the last one). Versions saved before a restore or an
 * AI agent's changes ("ai_run") are always new, so restoring them brings back exactly that moment.
 */
export async function snapshot(
  ctx: MutationCtx,
  doc: Doc<"documents">,
  actor: Id<"profiles">,
  reason: Doc<"documentSnapshots">["reason"],
  name?: string,
): Promise<{ created: boolean; id?: string }> {
  // An edit still waiting to reach the note's row is part of this version.
  if (await settlePending(ctx, doc._id)) doc = (await ctx.db.get(doc._id))!;
  const last = await ctx.db
    .query("documentSnapshots")
    .withIndex("by_document", (q) => q.eq("documentId", doc._id))
    .order("desc")
    .first();
  // A sealed note's title is ciphertext: "nothing changed" is its content counter and no edit since that version.
  const unchanged = doc.sealedAt !== undefined ? last?.sealed === true && last.contentSeq === doc.contentSeq && doc.updatedAt <= last.createdAt : last?.title === doc.title && last.contentSeq === doc.contentSeq;
  if (last && unchanged && reason !== "before_restore" && reason !== "ai_run") {
    // Nothing new to keep: naming "the current version" names the one that already holds it.
    if (name && last.name !== name) await ctx.db.patch(last._id, { name });
    return { created: false, id: last.publicId };
  }
  // Who did what since the version before: each block's last editor, and who deleted what's gone since.
  // "Since" includes its own moment: time stands still within a mutation, so a restore's changes carry the
  // same time as the version it saves first, and belong to the next one.
  const since = last?.createdAt ?? 0;
  const rows = await liveBlocks(ctx, doc._id);
  const blocks = rows.map(toWireBlock);
  const authors: Record<string, [Id<"profiles">, number]> = {};
  const changes = new Map<Id<"profiles">, number>();
  const count = (who: Id<"profiles">) => changes.set(who, (changes.get(who) ?? 0) + 1);
  for (const r of rows) {
    authors[r.blockId] = [r.updatedBy, r.updatedAt];
    if (r.updatedAt >= since) count(r.updatedBy);
  }
  const removed: Record<string, [Id<"profiles">, number]> = {};
  if (last) {
    const gone = await ctx.db
      .query("blocks")
      .withIndex("by_document_deleted", (q) => q.eq("documentId", doc._id).gte("deletedAt", since))
      .take(2000);
    for (const r of gone) {
      removed[r.blockId] = [r.updatedBy, r.deletedAt!];
      count(r.updatedBy);
    }
    if (doc.title !== last.title) count(doc.lastEditedBy);
  } else if (!changes.size) count(doc.lastEditedBy);
  const editors = [...changes.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([id]) => id);
  const sealed = doc.sealedAt !== undefined;
  const stored: VersionContent | SealedVersionContent = sealed ? sealedVersionOf(doc, rows, authors, removed) : { title: doc.title, icon: doc.icon ?? null, style: doc.style, blocks, authors, removed };
  const content = JSON.stringify(stored);
  // Always in snapshotChunks, never on the version's own row: listing versions reads whole rows, and
  // hundreds of versions of a long page held inline would pass the 16 MiB a query may read.
  // (By whole characters: a chunk never ends in half of one.)
  const chunks = content.match(new RegExp(`[\\s\\S]{1,${SNAPSHOT_CHUNK}}`, "gu")) ?? [""];
  const publicId = ulid();
  const snapshotId = await insertScoped(ctx, "documentSnapshots", scopeOfRow(doc), {
    documentId: doc._id,
    publicId,
    reason,
    title: doc.title,
    chunkCount: chunks.length,
    blockCount: blocks.length,
    sizeBytes: content.length,
    contentSeq: doc.contentSeq,
    createdBy: actor,
    createdAt: Date.now(),
    name: sealed ? undefined : name,
    editors,
    ...(sealed ? { sealed: true } : {}),
  });
  for (const [index, data] of chunks.entries()) await ctx.db.insert("snapshotChunks", { snapshotId, index, data });
  return { created: true, id: publicId };
}

/** A sealed note's version content, from its rows' ciphertext (no decryption). */
function sealedVersionOf(doc: Doc<"documents">, rows: Doc<"blocks">[], authors: SealedVersionContent["authors"], removed: SealedVersionContent["removed"]): SealedVersionContent {
  const out: SealedVersionContent = {
    e2ee: 1,
    title: { c: bytesToB64u(doc.sealedTitle!.c), k: doc.sealedTitle!.k, mac: doc.sealedTitle!.mac },
    appearance: { c: bytesToB64u(doc.sealedAppearance!.c), k: doc.sealedAppearance!.k },
    // Blocks not sealed yet (a note half way through its migration) are left out: a version never holds plaintext of a sealed note.
    blocks: rows
      .filter((r) => r.sealed !== undefined)
      .map((r) => {
        const b: SealedVersionContent["blocks"][number] = { id: r.blockId, parentId: r.parentId, rank: r.rank, c: bytesToB64u(r.sealed!.c), k: r.sealed!.k, mac: r.sealed!.mac };
        if ((r.props as { collapsed?: unknown } | null)?.collapsed === true) b.collapsed = true;
        return b;
      }),
    authors,
    removed,
  };
  if (doc.sealedMeta) out.meta = { c: bytesToB64u(doc.sealedMeta.c), k: doc.sealedMeta.k };
  return out;
}

/**
 * The automatic version for a stretch of editing, scheduled by the first edit after a version (sync push,
 * lib/syncEngine.ts). It doesn't depend on any app staying open: long sessions, crashed tabs and other
 * devices all get their history.
 */
export const autoVersion = internalMutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const doc = await ctx.db.get(documentId);
    if (!doc) return null;
    await ctx.db.patch(doc._id, { versionDueAt: undefined });
    if (doc.inTrash) return null;
    await snapshot(ctx, doc, doc.lastEditedBy, "idle");
    return null;
  },
});

/** The version list as older clients read it (the archived Swift Mac app). The web app uses `versions`. */
export const snapshots = query({
  args: { documentId: v.string() },
  handler: async (ctx, args) => {
    const { doc } = await historyDocument(ctx, args.documentId);
    const rows = await ctx.db
      .query("documentSnapshots")
      .withIndex("by_document", (q) => q.eq("documentId", doc._id))
      .order("desc")
      .take(100);
    const out = [];
    for (const r of rows) {
      const who = await ctx.db.get(r.createdBy);
      out.push({ id: r.publicId, reason: r.reason, title: r.title, blockCount: r.blockCount, createdAt: r.createdAt, createdBy: who?.displayName ?? "Someone" });
    }
    return out;
  },
});

/** A page's versions, newest first, with their names and who edited in each (people as keys into `people`). */
export const versions = query({
  args: { documentId: v.string(), namedOnly: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const { doc } = await historyDocument(ctx, args.documentId);
    const rows = args.namedOnly
      ? (
          await ctx.db
            .query("documentSnapshots")
            .withIndex("by_document_name", (q) => q.eq("documentId", doc._id).gt("name", ""))
            .take(200)
        ).sort((a, b) => b.createdAt - a.createdAt)
      : await ctx.db
          .query("documentSnapshots")
          .withIndex("by_document", (q) => q.eq("documentId", doc._id))
          .order("desc")
          .take(200);
    const people = new People(ctx);
    // The version each one is compared with: the one saved just before it (a named version's isn't listed).
    const previous = async (i: number) => {
      if (!args.namedOnly && i + 1 < rows.length) return rows[i + 1]!.publicId;
      const r = rows[i]!;
      const before = await ctx.db
        .query("documentSnapshots")
        .withIndex("by_document", (q) => q.eq("documentId", doc._id).lt("createdAt", r.createdAt))
        .order("desc")
        .first();
      return before?.publicId ?? null;
    };
    const out = [];
    for (const [i, r] of rows.entries()) {
      const editors = r.editors ?? [r.createdBy];
      out.push({
        id: r.publicId,
        previousId: await previous(i),
        reason: r.reason,
        name: r.name ?? null,
        title: r.title,
        blockCount: r.blockCount,
        createdAt: r.createdAt,
        editors: await Promise.all(editors.map(async (e) => (await people.get(e)).key)),
        // A sealed version: its title and content are ciphertext, its name is sealed (devices open both).
        ...(r.sealed ? { sealed: true as const, sealedName: r.sealedName ?? null } : {}),
      });
    }
    return { versions: out, people: await people.all(), current: { contentSeq: doc.contentSeq, latestContentSeq: rows[0]?.contentSeq ?? null } };
  },
});

/** Turns stored version content into what a client may see: links labelled for this reader, people as keys. */
async function versionContent(ctx: QueryCtx, profile: Doc<"profiles">, raw: string) {
  const parsed = JSON.parse(raw) as VersionContent | SealedVersionContent;
  if (!Array.isArray(parsed.blocks)) throw new Error("no blocks");
  if (isSealedVersion(parsed)) return await sealedVersionContent(ctx, parsed);
  const people = new People(ctx);
  // As lists of [block id, person key, time]: an object keyed by block can't go over the wire past 1024 blocks.
  const attribution = async (map: VersionContent["authors"]) => {
    const out: [string, string, number][] = [];
    for (const [blockId, [who, at]] of Object.entries(map ?? {})) out.push([blockId, (await people.get(who)).key, at]);
    return out;
  };
  const authors = await attribution(parsed.authors);
  const removed = await attribution(parsed.removed);
  // Links in an old version show labels this person may see, like the live page (lib/linkLabels.ts).
  const blocks = await new ReaderLabels(ctx, profile).blocks(parsed.blocks);
  return {
    content: JSON.stringify({ title: parsed.title, icon: parsed.icon, style: parsed.style, blocks }),
    authors: parsed.authors ? authors : null,
    removed: parsed.removed ? removed : null,
    people: await people.all(),
  };
}

/** A sealed version as it reaches the device: the ciphertext as stored, people as keys (§5.7 Blind). */
async function sealedVersionContent(ctx: QueryCtx, parsed: SealedVersionContent) {
  const people = new People(ctx);
  const attribution = async (map: SealedVersionContent["authors"]) => {
    const out: [string, string, number][] = [];
    for (const [blockId, [who, at]] of Object.entries(map ?? {})) out.push([blockId, (await people.get(who)).key, at]);
    return out;
  };
  const { authors, removed, ...content } = parsed;
  return {
    content: JSON.stringify(content),
    authors: authors ? await attribution(authors) : null,
    removed: removed ? await attribution(removed) : null,
    people: await people.all(),
    sealed: true as const,
  };
}

export const snapshotContent = query({
  args: { snapshotId: v.string() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const snap = await ctx.db
      .query("documentSnapshots")
      .withIndex("by_public_id", (q) => q.eq("publicId", args.snapshotId))
      .unique();
    if (!snap) return null;
    const doc = await ctx.db.get(snap.documentId);
    if (!doc || !accessAtLeast(await documentAccess(ctx, profile, doc), "write")) return null;
    const raw = await snapshotText(ctx, snap);
    if (raw === null) return { content: null, authors: null, removed: null, people: {} };
    try {
      return await versionContent(ctx, profile, raw);
    } catch {
      return { content: null, authors: null, removed: null, people: {} };
    }
  },
});

/**
 * Who last changed each block of the page as it is now (the "Show editors" view, and the current version),
 * and with `since` (a version), who deleted what since that version.
 */
export const blockAuthors = query({
  args: { documentId: v.string(), since: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { doc } = await historyDocument(ctx, args.documentId);
    const people = new People(ctx);
    // Lists of [block id, person key, time], not objects keyed by block (at most 1024 fields per object).
    const authors: [string, string, number][] = [];
    for (const r of await liveBlocks(ctx, doc._id)) authors.push([r.blockId, (await people.get(r.updatedBy)).key, r.updatedAt]);
    // And, for version history, who deleted what since the version it's compared with (the current version's
    // removed lines). "Show editors" doesn't ask, so its keystroke-by-keystroke updates stay light.
    const latest = args.since
      ? await ctx.db
          .query("documentSnapshots")
          .withIndex("by_public_id", (q) => q.eq("publicId", args.since!))
          .unique()
      : null;
    const removed: [string, string, number][] = [];
    if (latest && latest.documentId === doc._id) {
      const gone = await ctx.db
        .query("blocks")
        .withIndex("by_document_deleted", (q) => q.eq("documentId", doc._id).gte("deletedAt", latest.createdAt))
        .take(2000);
      for (const r of gone) removed.push([r.blockId, (await people.get(r.updatedBy)).key, r.deletedAt!]);
    }
    return { authors, removed, people: await people.all() };
  },
});

/** Names a version, or clears its name (an empty name). */
export const nameVersion = mutation({
  args: { snapshotId: v.string(), name: v.string() },
  handler: async (ctx, args) => {
    const { snap, doc, profile } = await versionByPublicId(ctx, args.snapshotId);
    await assertWritable(ctx, profile);
    // A sealed note's version names are sealed too (e2ee.content.nameVersion).
    if (doc.sealedAt !== undefined || snap.sealed) failE2ee("e2ee_required");
    await ctx.db.patch(snap._id, { name: versionName(args.name) });
    return null;
  },
});

/** A new page holding a version's content, next to the original ("Make a copy"). */
export const copyVersion = mutation({
  args: { snapshotId: v.string() },
  handler: async (ctx, args) => {
    const { snap, doc, profile } = await versionByPublicId(ctx, args.snapshotId);
    await assertWritable(ctx, profile);
    deviceOnlyForSealed(doc, snap);
    const { scope } = await requireRowScope(ctx, profile, doc, "edit", "Document not found.");
    const raw = await snapshotText(ctx, snap);
    if (!raw) fail("not_found", "Version content is unavailable.");
    const parsed = JSON.parse(raw) as VersionContent;
    const files = new FileCopies(ctx, profile);
    const closed = await copyAccess(ctx, profile, doc);
    const copy = await createDocument(ctx, {
      scope,
      actor: profile,
      title: `${snap.name ?? parsed.title ?? "Untitled"} (copy)`.slice(0, 500),
      icon: parsed.icon ?? doc.icon,
      kind: doc.kind === "template" ? "template" : "document",
      folderId: doc.folderId,
      parentDocumentId: doc.parentDocumentId,
      style: parsed.style ?? doc.style,
      cover: await files.cover(doc.cover),
      accessMode: closed.accessMode,
      blocks: await files.blocks(cloneBlocks(parsed.blocks)),
    });
    await closed.keep(copy);
    // Its files and databases are its own, as with Duplicate: rows edited in the copy don't change the original.
    await files.commit(copy);
    await copyCollectionsInto(ctx, copy);
    return await new Placement(ctx, profile).summary(new IdResolver(ctx), copy);
  },
});

/** Restores a snapshot: snapshots the current state first, then rewrites blocks to match (ids preserved). */
export const restoreSnapshot = mutation({
  args: { snapshotId: v.string() },
  handler: async (ctx, args) => {
    const { snap, doc: writable, profile } = await versionByPublicId(ctx, args.snapshotId);
    await assertWritable(ctx, profile);
    return await restoreVersion(ctx, writable, snap, profile);
  },
});

/**
 * Puts a page back as a version holds it (title, icon, style and blocks, ids kept), after saving the page as
 * it is now, so the restore can itself be undone. Callers check the person may edit the page.
 */
export async function restoreVersion(ctx: MutationCtx, writable: Doc<"documents">, snap: Doc<"documentSnapshots">, profile: Doc<"profiles">, via?: Doc<"blocks">["updatedVia"]): Promise<{ undoVersionId: string | null }> {
  deviceOnlyForSealed(writable, snap);
  const raw = await snapshotText(ctx, snap);
  if (!raw) fail("not_found", "Version content is unavailable.");
  const parsed = JSON.parse(raw) as VersionContent;
  // A version brought in from elsewhere holds what a client sent: checked again here, for the ones brought in
  // before importSnapshot checked them.
  if (snap.reason === "import") {
    if (!Array.isArray(parsed.blocks)) fail("not_found", "Version content is unavailable.");
    for (const b of parsed.blocks) {
      const issues = validateWireBlock(b);
      if (issues.length) fail("invalid_block", `${issues[0]!.path}: ${issues[0]!.message}`);
    }
  }
  return await rewritePage(ctx, writable, parsed, profile, via);
}

/**
 * A sealed version's content as devices read it (ciphertext only, no who-changed-what), or null for a plain
 * version or one that can't be read. Changes uses it so the device can undo changes in a sealed note itself.
 */
export async function sealedVersionContentOf(ctx: QueryCtx | MutationCtx, snap: Doc<"documentSnapshots">): Promise<Omit<SealedVersionContent, "authors" | "removed"> | null> {
  if (!snap.sealed) return null;
  const raw = await snapshotText(ctx, snap);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as SealedVersionContent;
    if (!isSealedVersion(parsed)) return null;
    const { authors: _a, removed: _r, ...content } = parsed;
    void _a;
    void _r;
    return content;
  } catch {
    return null;
  }
}

/** A stored version's blocks (null when it's gone or can't be read). */
export async function versionBlocks(ctx: QueryCtx | MutationCtx, snap: Doc<"documentSnapshots">): Promise<WireBlock[] | null> {
  // A sealed version's blocks are ciphertext: nothing on the server can use them as blocks.
  if (snap.sealed) return null;
  const raw = await snapshotText(ctx, snap);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as VersionContent;
    return Array.isArray(parsed.blocks) ? parsed.blocks : null;
  } catch {
    return null;
  }
}

/**
 * The blocks rewritePage may write into `page`, from what a version holds:
 * - each id once (a second block with an id already taken in the list is left out);
 * - a block id is a block's for good, in one note: one that isn't this page's and exists in another note
 *   gets a new id here (with the lines under it following), so nothing ever writes a second row with an id
 *   someone else's block has;
 * - a synced block the page doesn't have already stays only when its content is the person's to show
 *   (lib/synced.ts referableBlocks), and never inside synced content.
 */
async function blocksForPage(ctx: MutationCtx, page: Doc<"documents">, wanted: WireBlock[], own: Map<string, Doc<"blocks">>, profile: Doc<"profiles">): Promise<WireBlock[]> {
  const seen = new Set<string>();
  const once = wanted.filter((b) => (seen.has(b.id) ? false : (seen.add(b.id), true)));
  const renamed = new Map<string, string>();
  for (const b of once) {
    if (own.has(b.id)) continue;
    const elsewhere = await ctx.db
      .query("blocks")
      .withIndex("by_block_id", (q) => q.eq("blockId", b.id))
      .first();
    if (elsewhere) renamed.set(b.id, ulid());
  }
  const placed = renamed.size ? once.map((b) => ({ ...b, id: renamed.get(b.id) ?? b.id, parentId: b.parentId !== null ? (renamed.get(b.parentId) ?? b.parentId) : null })) : once;
  // (A synced block never goes inside synced content.)
  if (page.kind === "synced") return placed.filter((b) => b.type !== "synced");
  return await referableBlocks(ctx, profile, placed, (blockId, sourceId) => {
    const row = own.get(blockId);
    return row !== undefined && row.type === "synced" && (row.props as { sourceId?: unknown } | null)?.sourceId === sourceId;
  });
}

/**
 * Rewrites a page to hold exactly `parsed` (title, icon, style when given, and blocks, ids kept), after saving
 * the page as it is now, so it can be undone. A whole version (restoreVersion), or the page with some of its
 * lines put back as they were (Changes, "Undo this change"). Callers check the person may edit the page.
 */
export async function rewritePage(ctx: MutationCtx, writable: Doc<"documents">, parsed: Pick<VersionContent, "title" | "icon" | "style" | "blocks">, profile: Doc<"profiles">, via?: Doc<"blocks">["updatedVia"]): Promise<{ undoVersionId: string | null }> {
  // Composed on the device for a sealed note (§6.7).
  deviceOnlyForSealed(writable);
  // The page as it is now is kept first, so a restore can be undone (by restoring that version).
  const before = await snapshot(ctx, writable, profile._id, "before_restore");
  const seq = await nextSeq(ctx, scopeOfRow(writable));
  const now = Date.now();
  const current = await ctx.db
    .query("blocks")
    .withIndex("by_document", (q) => q.eq("documentId", writable._id))
    .collect();
  const byId = new Map(current.map((b) => [b.blockId, b]));
  const blocks = await blocksForPage(ctx, writable, parsed.blocks, byId, profile);
  const keep = new Set(blocks.map((b) => b.id));
  for (const b of blocks) {
    const existing = byId.get(b.id);
    if (existing) {
      // Lines that are already as they were stay untouched: they keep who wrote them ("Show editors"), and
      // edits made offline to them don't come back as conflicts.
      const sameContent = existing.type === b.type && sameJson(existing.text, b.text) && sameJson(existing.props, b.props);
      const samePlace = existing.deletedAt === undefined && existing.parentId === b.parentId && existing.rank === b.rank;
      if (sameContent && samePlace) continue;
      const revision = existing.revision + 1;
      await ctx.db.patch(existing._id, {
        parentId: b.parentId,
        rank: b.rank,
        type: b.type,
        schemaVersion: b.schemaVersion,
        text: b.text,
        props: b.props,
        deletedAt: undefined,
        revision,
        ...(sameContent ? {} : { contentRev: revision }),
        ...(samePlace ? {} : { positionRev: revision }),
        seq,
        updatedAt: now,
        updatedBy: profile._id,
        updatedVia: via,
      });
    } else {
      await insertScoped(ctx, "blocks", scopeOfRow(writable), {
        blockId: b.id,
        documentId: writable._id,
        parentId: b.parentId,
        rank: b.rank,
        type: b.type,
        schemaVersion: b.schemaVersion,
        text: b.text,
        props: b.props,
        revision: 1,
        contentRev: 1,
        positionRev: 1,
        seq,
        createdAt: now,
        updatedAt: now,
        updatedBy: profile._id,
        ...(via ? { updatedVia: via } : {}),
      });
    }
  }
  for (const b of current) {
    if (!keep.has(b.blockId) && b.deletedAt === undefined) {
      await ctx.db.patch(b._id, { deletedAt: now, revision: b.revision + 1, seq, updatedAt: now, updatedBy: profile._id, updatedVia: undefined });
    }
  }
  const revision = writable.revision + 1;
  await ctx.db.patch(writable._id, {
    title: parsed.title,
    icon: parsed.icon ?? undefined,
    // The page's look as it was then too (versions saved before styles were kept leave it as it is).
    ...(parsed.style !== undefined ? { style: parsed.style } : {}),
    revision,
    titleRev: revision,
    seq,
    contentSeq: writable.contentSeq + 1,
    updatedAt: now,
    lastEditedBy: profile._id,
  });
  const fresh = (await ctx.db.get(writable._id))!;
  const rows = await ctx.db
    .query("blocks")
    .withIndex("by_document", (q) => q.eq("documentId", writable._id))
    .collect();
  for (const r of rows) {
    await syncTaskProjection(ctx, r, fresh, profile._id);
    await syncStudyCard(ctx, r, fresh);
    await syncLinks(ctx, fresh, r);
  }
  await refreshDerived(ctx, fresh);
  if (fresh.title !== writable.title || (fresh.icon ?? null) !== (writable.icon ?? null)) await refreshLinkLabels(ctx, fresh, profile._id);
  await queueIndex(ctx, fresh);
  return { undoVersionId: before.id ?? null };
}

/** Old snapshots looked at per run of purgeSnapshots (each run then hands on to the next). */
const SNAPSHOT_PURGE_BATCH = 100;

export const purgeSnapshots = internalMutation({
  // A run started by the cron passes nothing; each follow-up carries the same cutoff and where to go on.
  args: { cursor: v.optional(v.string()), cutoff: v.optional(v.number()) },
  handler: async (ctx, args) => {
    // Keep the newest 50 per document, anything younger than 30 days and every named version. The old ones are walked oldest
    // first with a cursor, so snapshots that are kept never stop the walk from reaching the rest.
    const cutoff = args.cutoff ?? Date.now() - 30 * 24 * 60 * 60 * 1000;
    const { page: old, isDone, continueCursor } = await ctx.db
      .query("documentSnapshots")
      .withIndex("by_created", (q) => q.lt("createdAt", cutoff))
      .paginate({ numItems: SNAPSHOT_PURGE_BATCH, cursor: args.cursor ?? null });
    // Per document: the time of its 50th newest snapshot. Anything older has 50 newer ones and goes.
    const keepFrom = new Map<string, number>();
    let removed = 0;
    for (const s of old) {
      let from = keepFrom.get(s.documentId);
      if (from === undefined) {
        const newest = await ctx.db
          .query("documentSnapshots")
          .withIndex("by_document", (q) => q.eq("documentId", s.documentId))
          .order("desc")
          .take(50);
        from = newest.length >= 50 ? newest[49]!.createdAt : -Infinity;
        keepFrom.set(s.documentId, from);
      }
      // A named version is someone's deliberate checkpoint: it stays as long as the page does.
      if (s.createdAt < from && !s.name) {
        const chunks = await ctx.db
          .query("snapshotChunks")
          .withIndex("by_snapshot", (q) => q.eq("snapshotId", s._id))
          .collect();
        for (const c of chunks) await ctx.db.delete(c._id);
        await ctx.db.delete(s._id);
        removed++;
      }
    }
    if (!isDone) await ctx.scheduler.runAfter(0, internal.documents.purgeSnapshots, { cursor: continueCursor, cutoff });
    return removed;
  },
});
