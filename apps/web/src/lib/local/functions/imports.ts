// imports.importText in local mode (convex/imports.ts): one Markdown or plain-text file becomes a new note,
// through the same parser (packages/editor-schema markdown.ts). Settings > Import & export reads the files on
// the device (folders, ZIPs, Notion, Evernote, Word: lib/import) and sends each page here; their images are
// put in the library first (client.local.putFile) and named in `imageMap`.
import { editedSinceImport, importContentHash, importedDates, linkImportedPages, markdownToBlocks, mergeImportedAttachments, plainTextToBlocks, reimportAction, sanitizeTitle, validateWireBlock, type ImportSource, type WireBlock } from "@folevi/editor-schema";
import { api } from "@/lib/convex/api";
import { fail } from "../errors";
import { defineLocal, type LocalReader } from "../registry";
import type { LocalDocument } from "../store";
import { checkScope, insertDocument, liveBlocks, requireProfile, toSummary, toWireBlock } from "./shared";
import { ensureLocalTag } from "./organization";
import { rewriteNote } from "./documents.history";

const MAX_IMPORT_CHARS = 2_000_000;
const MAX_IMPORT_KEY = 400;
/** A page edited here keeps the fingerprint of what the import wrote (convex/imports.ts EDITED_HERE). */
const EDITED_HERE = "edited";

/** The note an earlier import made from this one: by its key, or (an import before keys were kept) by folder and title. */
async function previousImport(db: LocalReader, key: string, folderId: string | null, title: string): Promise<LocalDocument | null> {
  const docs = (await db.list("documents")).filter((d) => !d.inTrash && d.deletedAt === null && d.kind === "document");
  const byKey = docs.find((d) => d.importKey === key);
  if (byKey) return byKey;
  if (!folderId) return null;
  const want = sanitizeTitle(title);
  return docs.filter((d) => d.folderId === folderId && d.parentDocumentId === null && d.importKey === undefined && d.title === want).sort((a, b) => a.ordinal - b.ordinal)[0] ?? null;
}
const ULID_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/;

const safeDecode = (s: string) => {
  try {
    return decodeURI(s);
  } catch {
    return s;
  }
};

defineLocal(api.imports.importText, "mutation", async (ctx, args) => {
  const profile = await requireProfile(ctx);
  checkScope(args.scope);
  if (args.content.length > MAX_IMPORT_CHARS) fail("limit_exceeded", "That file is too large to import (2 MB of text max).");
  let folderId: string | null = null;
  if (args.folderId) {
    const folder = await ctx.db.get("folders", args.folderId);
    if (!folder || folder.deletedAt !== null) fail("not_found", "Folder not found.");
    folderId = folder.id;
  }
  const baseName = args.filename.replace(/\.(md|markdown|txt|text)$/i, "").slice(0, 200) || "Imported";
  let title = baseName;
  let blocks: WireBlock[];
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
      // Parsing gives a bare relative path ("Home/Projects.md") an https:// prefix; the export's own links
      // are relative, so look them up without it too.
      const bare = href.replace(/^https:\/\//, "");
      const id = links[href] ?? links[safeDecode(href)] ?? links[bare] ?? links[safeDecode(bare)];
      return id && ULID_RE.test(id) ? id : null;
    });
  }
  if (args.publicId !== undefined && !ULID_RE.test(args.publicId)) fail("invalid_argument", "Invalid page id.");
  let parentDocumentId: string | null = null;
  if (args.parentId) {
    const parent = await ctx.db.get("documents", args.parentId);
    if (!parent || parent.inTrash) fail("not_found", "The page to put it in isn't here.");
    parentDocumentId = parent.id;
  }
  const dates = args.createdAt !== undefined || args.updatedAt !== undefined ? importedDates(args.createdAt, args.updatedAt, ctx.now()) : {};
  const tagIds: string[] = [];
  for (const raw of (args.tags ?? []).slice(0, 20)) {
    if (!raw.replace(/^#/, "").trim()) continue;
    const tag = await ensureLocalTag(ctx, raw);
    if (!tagIds.includes(tag.id)) tagIds.push(tag.id);
  }
  // Importing the same note again (Apple Notes): the same decisions as the server's (convex/imports.ts).
  const key = args.importKey?.slice(0, MAX_IMPORT_KEY);
  const keyByFile = new Map<string, string>();
  for (const [src, k] of Object.entries(args.attachmentKeys ?? {})) {
    const fileId = args.imageMap?.[src] ?? args.fileMap?.[src]?.fileId;
    if (fileId) keyByFile.set(fileId, k.slice(0, MAX_IMPORT_KEY));
  }
  const keyOf = (b: WireBlock) => (typeof b.props?.fileId === "string" ? (keyByFile.get(b.props.fileId) ?? null) : null);
  const missing = Math.max(0, Math.round(args.missingAttachments ?? 0));
  const importedKeys = blocks.map(keyOf).filter((k): k is string => k !== null);
  const stamp = async (id: string, attachments: Iterable<string>, keepHash?: string) => {
    if (!key) return;
    const doc = await ctx.db.get("documents", id);
    if (!doc) return;
    const rows = await liveBlocks(ctx.db, id);
    const importSource: ImportSource = { ...(args.importModified !== undefined ? { modified: args.importModified } : {}), hash: keepHash ?? importContentHash(rows.map(toWireBlock)), attachments: [...new Set(attachments)].slice(0, 2000), missing };
    ctx.db.put("documents", id, { ...doc, importKey: key, importSource });
  };
  const answer = async (id: string, outcome: "created" | "updated" | "merged" | "unchanged") => ({
    document: toSummary((await ctx.db.get("documents", id))!, profile.id),
    warnings: warnings.slice(0, 100),
    frontMatterKeys: Object.keys(frontMatter),
    blockCount: blocks.length,
    outcome,
  });
  const addTags = async (id: string) => {
    const doc = await ctx.db.get("documents", id);
    if (doc && tagIds.some((t) => !doc.tagIds.includes(t))) ctx.db.put("documents", id, { ...doc, tagIds: [...new Set([...doc.tagIds, ...tagIds])] });
  };
  const before = key ? await previousImport(ctx.db, key, folderId, title) : null;
  if (before) {
    const source = before.importSource;
    const rows = await liveBlocks(ctx.db, before.id);
    const current = rows.map(toWireBlock);
    const action = reimportAction({ source, currentHash: importContentHash(current), editedLegacy: editedSinceImport(rows) }, args.importModified);
    for (const b of blocks) {
      const issues = validateWireBlock(b);
      if (issues.length) fail("invalid_block", `${issues[0]!.path}: ${issues[0]!.message}`);
    }
    if (action === "unchanged") {
      await stamp(before.id, source?.attachments ?? importedKeys, source?.hash);
      return await answer(before.id, "unchanged");
    }
    if (action === "replace") {
      if (source === undefined || importContentHash(current, { ignoreFiles: true }) !== importContentHash(blocks, { ignoreFiles: true })) {
        await rewriteNote(ctx, before, { title, icon: before.icon, style: before.style, blocks });
        await addTags(before.id);
        await stamp(before.id, importedKeys);
        return await answer(before.id, "updated");
      }
      await stamp(before.id, source.attachments.length ? source.attachments : importedKeys);
      return await answer(before.id, "unchanged");
    }
    const merged = mergeImportedAttachments(current, blocks, { keyOf, have: new Set(source?.attachments ?? []), appendRest: source !== undefined });
    if (merged.added.length || merged.blocks.some((b, i) => b !== current[i])) {
      await rewriteNote(ctx, before, { title: before.title, icon: before.icon, style: before.style, blocks: merged.blocks });
      await addTags(before.id);
      await stamp(before.id, [...(source?.attachments ?? []), ...merged.added], source?.hash ?? EDITED_HERE);
      return await answer(before.id, "merged");
    }
    await stamp(before.id, source?.attachments ?? [], source?.hash ?? EDITED_HERE);
    return await answer(before.id, "unchanged");
  }
  const doc = await insertDocument(ctx, { id: args.publicId, title, folderId, blocks, parentDocumentId, ...dates, ...(tagIds.length ? { tagIds } : {}) });
  await stamp(doc.id, importedKeys);
  return await answer(doc.id, "created");
});

defineLocal(api.imports.importedState, "query", async (ctx, args) => {
  await requireProfile(ctx);
  checkScope(args.scope);
  if (args.notes.length > 200) fail("invalid_argument", "Ask about at most 200 notes at a time.");
  const out = [];
  for (const n of args.notes) {
    const folder = n.folderId ? await ctx.db.get("folders", n.folderId) : undefined;
    const doc = await previousImport(ctx.db, n.key.slice(0, MAX_IMPORT_KEY), folder && folder.deletedAt === null ? folder.id : null, n.title.slice(0, 200));
    out.push({ key: n.key, documentId: doc?.id ?? null, modified: doc?.importSource?.modified ?? null, missing: doc?.importSource?.missing ?? 0, legacy: doc !== null && doc.importKey === undefined });
  }
  return out;
});
