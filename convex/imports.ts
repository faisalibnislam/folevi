import { v } from "convex/values";
import { mutation } from "./lib/functions";
import { query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import {
  editedSinceImport,
  importContentHash,
  importedDates,
  linkImportedPages,
  markdownToBlocks,
  mergeImportedAttachments,
  plainTextToBlocks,
  reimportAction,
  validateWireBlock,
  type ImportSource,
  type WireBlock,
} from "@folevi/editor-schema";
import { accessAtLeast, assertWritable, documentAccess, getDocumentByPublicId, requireProfile, resolveScope } from "./lib/auth";
import { fail } from "./lib/errors";
import { consume } from "./lib/rateLimit";
import { createDocument } from "./lib/create";
import { IdResolver, liveBlocks, sanitizeTitle, toSummary, toWireBlock } from "./lib/documents";
import { inScope, insertScoped, scopeOfRow, vScopeArg, type Scope } from "./lib/scope";
import { failE2ee, isLocked, isSealed } from "./lib/e2ee/state";
import { isEncryptedSpace } from "./lib/e2ee/coreGuards";
import { lockFor } from "./lib/e2ee/sealedRows";
import { ensureTag } from "./organization";
import { rewritePage } from "./documents";

const MAX_IMPORT_CHARS = 2_000_000;
const MAX_IMPORT_KEY = 400;
/** A page from an import edited here since: changed more than this after it was made (imports before keys were kept). */
const LEGACY_EDIT_SLACK_MS = 60_000;

/**
 * The page an earlier import made from this note: by the note's key, or (an import before keys were kept) by its
 * folder and title. Only a page the person can edit: a restricted one with that title isn't theirs to update, and
 * saying it's there would give it away.
 */
async function previousImport(ctx: QueryCtx | MutationCtx, profile: Doc<"profiles">, scope: Scope, key: string, folderId: Doc<"folders">["_id"] | undefined, title: string): Promise<Doc<"documents"> | null> {
  const live = (d: Doc<"documents">) => inScope(d, scope) && d.deletedAt === undefined && !d.inTrash && d.kind === "document";
  const theirs = async (d: Doc<"documents">) => accessAtLeast(await documentAccess(ctx, profile, d), "write");
  for (const d of await ctx.db.query("documents").withIndex("by_import_key", (q) => q.eq("importKey", key)).take(20)) if (live(d) && (await theirs(d))) return d;
  if (!folderId) return null;
  const want = sanitizeTitle(title);
  const inFolder = await ctx.db
    .query("documents")
    .withIndex("by_folder_listed", (q) => q.eq("folderId", folderId).eq("parentDocumentId", undefined).eq("inTrash", false))
    .take(5000);
  // The oldest page of that title that no other note claimed.
  for (const d of inFolder.filter((d) => live(d) && d.importKey === undefined && d.title === want).sort((a, b) => a._creationTime - b._creationTime)) if (await theirs(d)) return d;
  return null;
}

const importSourceOf = (doc: Doc<"documents">): ImportSource | undefined => doc.importSource;
/**
 * A page edited here keeps the fingerprint of what the import wrote (it's the import's content, not the page's),
 * so it stays "edited" for every later import; one from before fingerprints were kept gets one nothing matches.
 */
const EDITED_HERE = "edited";

/**
 * Imports one Markdown or plain-text file as a new document in a scope (your Personal, or a workspace
 * where you can edit). Unsupported constructs are reported back as warnings (and kept as text), never
 * silently dropped.
 */
const ULID_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/;
const safeDecode = (s: string) => {
  try {
    return decodeURI(s);
  } catch {
    return s;
  }
};

export const importText = mutation({
  args: {
    scope: vScopeArg,
    filename: v.string(),
    content: v.string(),
    format: v.union(v.literal("markdown"), v.literal("text")),
    folderId: v.optional(v.string()),
    imageMap: v.optional(v.record(v.string(), v.string())),
    /**
     * For a batch of pages that link to each other (a Notion export): this page's id, chosen by the
     * importer so the others can link to it before it exists; the page it's nested under (imported
     * earlier in the batch); and which link targets are pages of the batch (target → page id).
     */
    publicId: v.optional(v.string()),
    parentId: v.optional(v.string()),
    links: v.optional(v.record(v.string(), v.string())),
    /** The note's original dates in the app it came from (ms since 1970; Apple Notes): kept, made safe (importedDates). */
    createdAt: v.optional(v.number()),
    updatedAt: v.optional(v.number()),
    /** Its attachments, uploaded first: a link on its own line to one of these srcs becomes a file block. */
    fileMap: v.optional(v.record(v.string(), v.object({ fileId: v.string(), name: v.string(), size: v.number(), mimeType: v.string() }))),
    /** Tag names to put on it (made in the scope when missing; at most 20). */
    tags: v.optional(v.array(v.string())),
    /**
     * The note in the app it comes from ("apple-notes:" and Notes' note id): importing it again updates the page
     * an earlier import made (or adds what it's missing) instead of making another one (importSync.ts).
     */
    importKey: v.optional(v.string()),
    /** The note's last change at the source (ms since 1970), to tell next time whether it changed. */
    importModified: v.optional(v.number()),
    /** Which attachment of the source each image or file src is (its id there), to tell later which it holds. */
    attachmentKeys: v.optional(v.record(v.string(), v.string())),
    /** Attachments the import couldn't bring: a later import tries them again. */
    missingAttachments: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<{ document: Awaited<ReturnType<typeof toSummary>>; warnings: { line: number; code: string; message: string }[]; frontMatterKeys: string[]; blockCount: number; outcome: "created" | "updated" | "merged" | "unchanged" }> => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    const { scope } = await resolveScope(ctx, profile, args.scope, "edit");
    if (args.content.length > MAX_IMPORT_CHARS) fail("limit_exceeded", "That file is too large to import (2 MB of text max).");
    // Each call makes a whole note (up to 2 MB of text). Its own generous budget: bringing a library in from
    // another app is hundreds of files in a row, which the bulk rule (60 a minute) would stop part-way.
    await consume(ctx, "importNote", profile._id);
    // A new note in an encrypted space, or in a locked folder or page, must be sealed: the device parses and
    // seals it (the local import handler), docs/E2EE_DESIGN.md §5.7.
    if (await isEncryptedSpace(ctx, scope)) failE2ee("e2ee_device_only");
    let folderId;
    if (args.folderId) {
      const folder = await ctx.db
        .query("folders")
        .withIndex("by_public_id", (q) => q.eq("publicId", args.folderId!))
        .unique();
      if (!folder || !inScope(folder, scope)) fail("not_found", "Folder not found.");
      // A locked folder (or one inside it) takes only sealed notes.
      if (folder.sealedName || (await lockFor(ctx, folder._id, null))) failE2ee("e2ee_device_only");
      folderId = folder._id;
    }
    const baseName = args.filename.replace(/\.(md|markdown|txt|text)$/i, "").slice(0, 200) || "Imported";
    let title = baseName;
    let blocks;
    let warnings: { line: number; code: string; message: string }[] = [];
    let frontMatter: Record<string, string> = {};
    if (args.format === "markdown") {
      const map = args.imageMap ?? {};
      const files = args.fileMap ?? {};
      const result = markdownToBlocks(args.content, { resolveImage: (src) => (map[src] ? { fileId: map[src]! } : null), resolveFile: (src) => files[src] ?? null });
      blocks = result.blocks;
      warnings = result.warnings;
      frontMatter = result.frontMatter;
      if (result.title) title = result.title;
    } else {
      blocks = plainTextToBlocks(args.content);
    }
    if (blocks.length > 5000) fail("limit_exceeded", "That file has too many blocks to import.");
    if (args.links) {
      const links = args.links;
      linkImportedPages(blocks, (href) => {
        // Parsing gives a bare relative path ("Home/Projects.md") an https:// prefix; the export's own
        // links are relative, so look them up without it too.
        const bare = href.replace(/^https:\/\//, "");
        const id = links[href] ?? links[safeDecode(href)] ?? links[bare] ?? links[safeDecode(bare)];
        return id && ULID_RE.test(id) ? id : null;
      });
    }
    if (args.publicId !== undefined && !ULID_RE.test(args.publicId)) fail("invalid_argument", "Invalid page id.");
    let parentDocumentId;
    if (args.parentId) {
      const parent = await getDocumentByPublicId(ctx, args.parentId);
      if (!parent || parent.deletedAt !== undefined || !inScope(parent, scope)) fail("not_found", "The page to put it in isn't here.");
      if (!accessAtLeast(await documentAccess(ctx, profile, parent), "write")) fail("forbidden", "You can't add pages inside that one.");
      if (isSealed(parent) || (await isLocked(ctx, parent)) || (await lockFor(ctx, undefined, parent))) failE2ee("e2ee_device_only");
      parentDocumentId = parent._id;
    }
    const key = args.importKey?.slice(0, MAX_IMPORT_KEY);
    // Which source attachment each block shows (by the file it points at).
    const keyByFile = new Map<string, string>();
    for (const [src, k] of Object.entries(args.attachmentKeys ?? {})) {
      const fileId = args.imageMap?.[src] ?? args.fileMap?.[src]?.fileId;
      if (fileId) keyByFile.set(fileId, k.slice(0, MAX_IMPORT_KEY));
    }
    const keyOf = (b: WireBlock) => (typeof b.props?.fileId === "string" ? (keyByFile.get(b.props.fileId) ?? null) : null);
    const missing = Math.max(0, Math.round(args.missingAttachments ?? 0));
    const tagIt = async (doc: Doc<"documents">) => {
      // Its tags: linked here (not through setDocumentTags), so the note keeps its original dates.
      const tagged = new Set<string>();
      for (const raw of (args.tags ?? []).slice(0, 20)) {
        if (!raw.replace(/^#/, "").trim()) continue;
        const tag = await ensureTag(ctx, scope, raw);
        if (tagged.has(tag._id)) continue;
        tagged.add(tag._id);
        const linked = await ctx.db
          .query("documentTags")
          .withIndex("by_document", (q) => q.eq("documentId", doc._id))
          .filter((q) => q.eq(q.field("tagId"), tag._id))
          .first();
        if (!linked) await insertScoped(ctx, "documentTags", scopeOfRow(doc), { documentId: doc._id, tagId: tag._id });
      }
    };
    /** Records the import on the page: its key, the source's date, the page's fingerprint now and what it holds. */
    const stamp = async (doc: Doc<"documents">, attachments: Iterable<string>, keepHash?: string) => {
      if (!key) return;
      const rows = await liveBlocks(ctx, doc._id);
      const source: ImportSource = { ...(args.importModified !== undefined ? { modified: args.importModified } : {}), hash: keepHash ?? importContentHash(rows.map(toWireBlock)), attachments: [...new Set(attachments)].slice(0, 2000), missing };
      await ctx.db.patch(doc._id, { importKey: key, importSource: source });
    };
    const answer = async (doc: Doc<"documents">, outcome: "created" | "updated" | "merged" | "unchanged", extra: { line: number; code: string; message: string }[] = []) => ({
      document: await toSummary(new IdResolver(ctx), (await ctx.db.get(doc._id))!),
      warnings: [...extra, ...warnings].slice(0, 100),
      frontMatterKeys: Object.keys(frontMatter),
      blockCount: blocks.length,
      outcome,
    });
    const importedKeys = blocks.map(keyOf).filter((k): k is string => k !== null);

    // Imported before: updated in place, or only given what it's missing, never made twice.
    const before = key ? await previousImport(ctx, profile, scope, key, folderId, title) : null;
    if (before) {
      const source = importSourceOf(before);
      const rows = await liveBlocks(ctx, before._id);
      const current = rows.map(toWireBlock);
      const action = reimportAction(
        {
          source,
          currentHash: importContentHash(current),
          pendingEdits: before.settleAt !== undefined,
          editedLegacy: before.updatedAt > before._creationTime + LEGACY_EDIT_SLACK_MS || editedSinceImport(rows, LEGACY_EDIT_SLACK_MS),
        },
        args.importModified,
      );
      // An encrypted note can't be changed here (its device does that): left as it is.
      if (action !== "unchanged" && (before.sealedAt !== undefined || before.locked || (await isLocked(ctx, before)))) {
        return await answer(before, "unchanged", [{ line: 0, code: "encrypted", message: "This note is encrypted in Folevi, so it wasn’t updated." }]);
      }
      for (const b of blocks) {
        const issues = validateWireBlock(b);
        if (issues.length) fail("invalid_block", `${issues[0]!.path}: ${issues[0]!.message}`);
      }
      if (action === "unchanged") {
        await stamp(before, source?.attachments ?? importedKeys, source?.hash);
        return await answer(before, "unchanged");
      }
      if (action === "replace") {
        // The same content again (only the pictures uploaded anew): nothing to change but the record.
        if (source === undefined || importContentHash(current, { ignoreFiles: true }) !== importContentHash(blocks, { ignoreFiles: true })) {
          await rewritePage(ctx, before, { title, icon: before.icon ?? null, style: before.style, blocks }, profile);
          await tagIt(before);
          await stamp(before, importedKeys);
          return await answer(before, "updated");
        }
        await stamp(before, source.attachments.length ? source.attachments : importedKeys);
        return await answer(before, "unchanged");
      }
      // Edited here: its text stays; the attachments it doesn't hold come in.
      const merged = mergeImportedAttachments(current, blocks, { keyOf, have: new Set(source?.attachments ?? []), appendRest: source !== undefined });
      if (merged.added.length || merged.blocks.length !== current.length || merged.blocks.some((b, i) => b !== current[i])) {
        await rewritePage(ctx, before, { title: before.title, icon: before.icon ?? null, style: before.style, blocks: merged.blocks }, profile);
        await tagIt(before);
        await stamp(before, [...(source?.attachments ?? []), ...merged.added], source?.hash ?? EDITED_HERE);
        return await answer(before, "merged");
      }
      await stamp(before, source?.attachments ?? [], source?.hash ?? EDITED_HERE);
      return await answer(before, "unchanged");
    }

    const dates = args.createdAt !== undefined || args.updatedAt !== undefined ? importedDates(args.createdAt, args.updatedAt, Date.now()) : {};
    const doc = await createDocument(ctx, { scope, actor: profile, title, folderId, blocks, publicId: args.publicId, parentDocumentId, ...dates });
    await tagIt(doc);
    await stamp(doc, importedKeys);
    return await answer(doc, "created");
  },
});

/**
 * Which notes an import made before (Settings > Import, Apple Notes), so the import reads only the ones that
 * changed since: for each note's key, the page that holds it, the source's date it was imported at and how many
 * attachments it's missing. `legacy`: a page from an import before keys were kept, found by folder and title
 * (it's read again, to bring what that import missed).
 */
export const importedState = query({
  args: {
    scope: vScopeArg,
    notes: v.array(v.object({ key: v.string(), title: v.string(), folderId: v.optional(v.string()) })),
  },
  handler: async (ctx, args): Promise<{ key: string; documentId: string | null; modified: number | null; missing: number; legacy: boolean }[]> => {
    const profile = await requireProfile(ctx);
    const { scope } = await resolveScope(ctx, profile, args.scope, "edit");
    if (args.notes.length > 200) fail("invalid_argument", "Ask about at most 200 notes at a time.");
    const folders = new Map<string, Doc<"folders">["_id"] | undefined>();
    const out = [];
    for (const n of args.notes) {
      let folderId: Doc<"folders">["_id"] | undefined;
      if (n.folderId) {
        if (!folders.has(n.folderId)) {
          const f = await ctx.db
            .query("folders")
            .withIndex("by_public_id", (q) => q.eq("publicId", n.folderId!))
            .unique();
          folders.set(n.folderId, f && inScope(f, scope) ? f._id : undefined);
        }
        folderId = folders.get(n.folderId);
      }
      const doc = await previousImport(ctx, profile, scope, n.key.slice(0, MAX_IMPORT_KEY), folderId, n.title.slice(0, 200));
      out.push({
        key: n.key,
        documentId: doc?.publicId ?? null,
        modified: doc?.importSource?.modified ?? null,
        missing: doc?.importSource?.missing ?? 0,
        legacy: doc !== null && doc.importKey === undefined,
      });
    }
    return out;
  },
});
