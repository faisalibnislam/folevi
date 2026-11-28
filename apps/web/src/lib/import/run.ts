// Importing files into a space (Settings > Import & export): Evernote, Word, HTML and CSV by themselves, everything
// else (Markdown, text, folders, ZIPs) as a bundle, which may be a Notion export; folders made as the source has
// them; images uploaded once. The web's section and the Mac's native one (through the engine) both run this, and
// Apple Notes (lib/import/appleNotes.ts, Mac only) runs importDocs in batches.
import type { WireScope } from "@folevi/editor-schema";
import { api } from "@/lib/convex/api";
import { errorMessage } from "@/components/ui/Toast";
import { uploadFileNow } from "@/lib/sync/uploads";
import { entriesFromFiles, entryMap } from "@/components/doc/importBundle";
import { csvDoc, docxDoc, evernoteDocs, htmlDoc, isNotionExport, loadMarkdown, markdownDocs, notionDocs, type ImportDoc, type ImportImage } from "@/lib/import/sources";
import { folderPathOf, planFolders } from "@/lib/import/folders";

export type ImportResult = {
  name: string;
  id?: string;
  warnings: { line?: number; message: string }[];
  error?: string;
  images?: number;
  files?: number;
  /** What happened to a page imported before (Apple Notes): made, updated in place, given what it was missing, or left as it was. */
  outcome?: "created" | "updated" | "merged" | "unchanged";
};

/** Where an import is: pages done of all, and the one going in now (its name and folder), for the progress bar. */
export type ImportStep = { done: number; total: number; name?: string; folder?: string };

/** A placeholder src an importer made up for an attachment (Apple Notes): never left in a page when its upload fails. */
const PLACEHOLDER = /^apple-notes-(?:image|file)-\d+$/;

/** The page without its references to `src` (a picture or attachment whose upload failed), so no link goes nowhere. */
export function withoutRef(content: string, src: string): string {
  const esc = src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return content
    .replace(new RegExp(`!?\\[(?:\\\\.|[^\\]\\\\])*\\]\\(${esc}\\)`, "g"), "")
    .replace(/\n{3,}/g, "\n\n");
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((done) => {
    const t = setTimeout(done, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), done()), { once: true });
  });

/** An upload, tried again after a pause when the server says too many at once (rate_limited), up to three times. */
async function withRetry<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await work();
    } catch (err) {
      const data = (err as { data?: { code?: string; retryAfterMs?: number } }).data;
      if (data?.code !== "rate_limited" || attempt >= 3 || signal?.aborted) throw err;
      await sleep(Math.min(Math.max(data.retryAfterMs ?? 5000, 1000), 60_000), signal);
    }
  }
}

/** Pages per import (a Notion export is often hundreds); the rest can follow in another one. */
export const MAX_DOCS = 400;

type Client = { query(ref: never, args: never): Promise<unknown> } & Parameters<typeof uploadFileNow>[0];

export async function importFiles(
  client: Client,
  scope: WireScope,
  files: File[],
  o: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    importText: (args: any) => Promise<{ document: { id: string }; warnings: { line?: number; message: string }[] }>;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    createFolder: (args: any) => Promise<unknown>;
    onProgress?: (text: string) => void;
    onResults?: (results: ImportResult[]) => void;
    onNote?: (text: string) => void;
    onStep?: (step: ImportStep) => void;
    /** Stops before the next page; what's imported stays. */
    signal?: AbortSignal;
  },
): Promise<ImportResult[]> {
  const setProgress = o.onProgress ?? (() => undefined);
  const out: ImportResult[] = [];
  try {
      setProgress("Reading files…");
      // Each kind of file becomes pages: Evernote, Word, HTML and CSV by themselves; everything else
      // (Markdown, text, folders, ZIPs, and the Word and HTML files inside a ZIP) as a bundle, which may be a
      // Notion export.
      const docs: ImportDoc[] = [];
      const rest: File[] = [];
      for (const f of files) {
        try {
          // In a picked folder, a Word, HTML or CSV file goes in the folder its path names, like the rest.
          const inFolder = (doc: ImportDoc): ImportDoc => {
            const folderPath = folderPathOf((f as File & { webkitRelativePath?: string }).webkitRelativePath ?? "");
            return folderPath.length ? { ...doc, folderPath } : doc;
          };
          if (/\.enex$/i.test(f.name)) docs.push(...(await evernoteDocs(f)));
          else if (/\.docx$/i.test(f.name)) docs.push(inFolder(await docxDoc(f)));
          else if (/\.html?$/i.test(f.name)) docs.push(inFolder(await htmlDoc(f)));
          else if (/\.csv$/i.test(f.name) && files.length === 1) docs.push(await csvDoc(f));
          else rest.push(f);
        } catch (err) {
          out.push({ name: f.name, warnings: [], error: errorMessage(err) });
        }
      }
      if (rest.length) {
        const { entries, errors } = await entriesFromFiles(rest);
        for (const e of errors) out.push({ name: e.name, warnings: [], error: e.message });
        const map = entryMap(entries);
        docs.push(...(isNotionExport(entries) ? await notionDocs(entries, map) : markdownDocs(entries, map)));
      }
      if (!docs.length && !out.length) out.push({ name: files.length === 1 ? files[0]!.name : `${files.length} files`, warnings: [], error: "Nothing to import here. Folevi imports Markdown, text, Notion and Evernote exports, Word, HTML and CSV files." });
      if (docs.length > MAX_DOCS) o.onNote?.(`Importing the first ${MAX_DOCS} of ${docs.length} pages. Import the rest in another batch.`);
      await importDocs(client, scope, docs.slice(0, MAX_DOCS), { ...o, out });
  } catch (err) {
    out.push({ name: "Import", warnings: [], error: errorMessage(err) });
  }
  return out;
}

type DocOptions = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  importText: (args: any) => Promise<{ document: { id: string }; warnings: { line?: number; message: string }[]; outcome?: ImportResult["outcome"] }>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createFolder: (args: any) => Promise<unknown>;
  onProgress?: (text: string) => void;
  onResults?: (results: ImportResult[]) => void;
  /** Pages done of all, before and after each page (the progress bar). */
  onStep?: (step: ImportStep) => void;
  /** Results so far (another batch's), added to. */
  out?: ImportResult[];
  /** Counts the progress line goes on from (an import in batches: Apple Notes). */
  offset?: number;
  total?: number;
  /** Stops before the next page (Apple Notes' Cancel). */
  signal?: AbortSignal;
  /** More folders to make even when no page goes in them (Apple Notes' empty folders), names from the top down. */
  folders?: string[][];
};

/**
 * Imports pages that are already read (any source): makes their folders (the source's tree, reusing folders of
 * the same name already there), uploads their images once each and imports them one by one, parents first.
 */
export async function importDocs(client: Client, scope: WireScope, list: ImportDoc[], o: DocOptions): Promise<ImportResult[]> {
  const setProgress = o.onProgress ?? (() => undefined);
  const out = o.out ?? [];
  const { importText, createFolder } = o;
  const offset = o.offset ?? 0;
  const total = o.total ?? list.length;
  // An image used by several pages is uploaded once.
  const uploaded = new Map<Blob, Promise<string>>();
  const upload = (img: ImportImage, kind: "image" | "file" = "image") => {
    let p = uploaded.get(img.blob);
    if (!p) {
      p = withRetry(() => uploadFileNow(client, { scope, blob: img.blob, filename: img.filename, mimeType: img.mime, kind, forImport: true }), o.signal);
      // A failed one may be tried again by a later page.
      p.catch(() => uploaded.delete(img.blob));
      uploaded.set(img.blob, p);
    }
    return p;
  };
  const imported = new Map<string, string>(); // path → page id, for nesting
  const paths = [...(o.folders ?? []).filter((f) => f.length), ...list.flatMap((d) => (d.folderPath?.length ? [d.folderPath] : []))];
  const plan = planFolders(paths, paths.length ? ((await client.query(api.organization.sidebar as never, { scope } as never)) as { folders: never[] }).folders : []);
  if (plan.steps.length) setProgress(plan.steps.length === 1 ? "Making 1 folder…" : `Making ${plan.steps.length} folders…`);
  for (const step of plan.steps) await createFolder({ scope, id: step.id, name: step.name, ...(step.parentFolderId ? { parentFolderId: step.parentFolderId } : {}) });
  for (const [i, doc] of list.entries()) {
    if (o.signal?.aborted) break;
    setProgress(`Importing ${offset + i + 1} of ${total}: ${doc.name}`);
    const folder = doc.folderPath?.at(-1);
    o.onStep?.({ done: offset + i, total, name: doc.name, ...(folder ? { folder } : {}) });
    try {
      await loadMarkdown(doc);
      await doc.prepare?.();
      const imageMap: Record<string, string> = {};
      let images = 0;
      let failed = 0;
      // A picture or attachment that didn't upload leaves no link behind (it's named in the results).
      const drop = (src: string) => {
        failed++;
        if (PLACEHOLDER.test(src)) doc.content = withoutRef(doc.content, src);
      };
      for (const [src, img] of doc.images) {
        if (o.signal?.aborted) break;
        try {
          imageMap[src] = await upload(img);
          images++;
        } catch (err) {
          // A picture the server won't show (too big, a type it can't read) still comes, as its file.
          if (doc.files && PLACEHOLDER.test(src)) {
            try {
              const fileId = await upload(img, "file");
              const key = `${src}-file`;
              doc.files.set(key, img);
              doc.content = doc.content.replace(new RegExp(`!\\[((?:\\\\.|[^\\]\\\\])*)\\]\\(${src}\\)`, "g"), (_m, alt: string) => `[${alt || img.filename}](${key})`);
              uploaded.set(img.blob, Promise.resolve(fileId));
              doc.warnings.push({ message: `Image “${img.filename}” came in as a file: ${errorMessage(err)}` });
              continue;
            } catch {
              // (named below)
            }
          }
          doc.warnings.push({ message: `Image “${img.filename}” couldn’t be uploaded: ${errorMessage(err)}` });
          drop(src);
        }
      }
      const fileMap: Record<string, { fileId: string; name: string; size: number; mimeType: string }> = {};
      for (const [src, file] of doc.files ?? []) {
        if (o.signal?.aborted) break;
        try {
          fileMap[src] = { fileId: await upload(file, "file"), name: file.filename, size: file.blob.size, mimeType: file.mime || "application/octet-stream" };
        } catch (err) {
          doc.warnings.push({ message: `Attachment “${file.filename}” couldn’t be uploaded: ${errorMessage(err)}` });
          drop(src);
        }
      }
      // Stopped while its attachments went up: the page waits for the next import, whole.
      if (o.signal?.aborted) break;
      const parentId = doc.parentPath ? imported.get(doc.parentPath) : undefined;
      const r = await importText({
        scope,
        filename: doc.filename,
        content: doc.content,
        format: doc.format,
        imageMap: images ? imageMap : undefined,
        publicId: doc.publicId,
        ...(parentId ? { parentId } : {}),
        ...(doc.links ? { links: doc.links } : {}),
        ...(doc.folderPath?.length ? { folderId: plan.folderId(doc.folderPath)! } : {}),
        ...(doc.createdAt !== undefined ? { createdAt: doc.createdAt } : {}),
        ...(doc.updatedAt !== undefined ? { updatedAt: doc.updatedAt } : {}),
        ...(Object.keys(fileMap).length ? { fileMap } : {}),
        ...(doc.tags?.length ? { tags: doc.tags } : {}),
        ...(doc.importKey ? { importKey: doc.importKey } : {}),
        ...(doc.importKey && doc.importModified !== undefined ? { importModified: doc.importModified } : {}),
        ...(doc.importKey && doc.attachmentKeys && Object.keys(doc.attachmentKeys).length ? { attachmentKeys: doc.attachmentKeys } : {}),
        ...(doc.importKey ? { missingAttachments: (doc.missingAttachments ?? 0) + failed } : {}),
      });
      imported.set(doc.path, r.document.id);
      const files = Object.keys(fileMap).length;
      out.push({ name: doc.name, id: r.document.id, warnings: [...doc.warnings, ...r.warnings], images, ...(files ? { files } : {}), ...(r.outcome ? { outcome: r.outcome } : {}) });
    } catch (err) {
      out.push({ name: doc.name, warnings: [], error: errorMessage(err) });
    } finally {
      // Its pictures and files are uploaded (or not): nothing holds their bytes any longer.
      doc.images = new Map();
      if (doc.files) doc.files = new Map();
    }
    o.onStep?.({ done: offset + i + 1, total, name: doc.name, ...(folder ? { folder } : {}) });
    o.onResults?.([...out]);
  }
  return out;
}
