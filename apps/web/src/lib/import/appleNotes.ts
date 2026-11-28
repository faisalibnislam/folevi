// Apple Notes, in Folevi for Mac only: the app reads the notes through Notes' scripting interface (with the
// person's one-time permission; apps/native-kit/Sources/FoleviMac/Model/AppleNotesReader.swift) and hands
// them here as HTML with every attachment saved out of Notes, a batch at a time. Each note becomes a page in a
// folder named like its Notes folder (the account first when there's more than one; empty folders are made too),
// with its original dates, its #tags as Folevi tags, its pictures as pictures (any format: what browsers can't
// show comes as JPEG) and every other attachment (PDFs, scans, drawings, audio, video, any file) as a file block
// where the note shows it, or at its end. Web links it holds stay links. Only what Notes refuses to hand over is
// left out, and named in the note's results: password-locked notes (counted) and an attachment Notes couldn't
// save. No link in a page ever points at a placeholder: an attachment that didn't come is not linked at all.
//
// Importing again never makes a second page for a note: each page keeps the note's id (importKey), and the
// server updates it in place, adds what it's missing, or leaves it (convex/imports.ts, importSync.ts). Notes that
// didn't change since are skipped before they're read (importedState). The pages go through the same importer
// as every other source (run.ts, importDocs).
import type { WireScope } from "@folevi/editor-schema";
import { canSkipReimport, fnv1a64, ulid } from "@folevi/editor-schema";
import { api } from "@/lib/convex/api";
import { htmlToMarkdown } from "./htmlToMarkdown";
import { dataUriImage, type ImportDoc, type ImportImage } from "./sources";
import { importDocs, type ImportResult, type ImportStep } from "./run";
import { planFolders } from "./folders";

/** One of a note's attachments, as the Mac saved it out of Notes. */
export interface AppleNoteAttachment {
  name: string;
  /** Notes' own id for it (x-coredata://…/ICAttachment/…), which tells it apart when the note is imported again. */
  id?: string;
  /** How the note's HTML refers to it ("cid:…"), when it does. */
  cid?: string;
  /** A web link attachment's address (nothing to save). */
  url?: string;
  /** The file's type and its bytes (base64), once saved. */
  mime?: string;
  data?: string;
  /** A big file the Mac keeps for the import to fetch (app://folevi/_import/…) rather than sending its bytes. */
  src?: string;
  /** Its size in bytes, when the Mac says. */
  size?: number;
  /** Why Notes didn't hand the file over. */
  error?: string;
  /** Its bytes once read (prepareAppleNote). */
  blob?: Blob;
}

/** A note as the Mac reads it from Notes. */
export interface AppleNote {
  /** Notes' own id (x-coredata://…), for reading it and keeping it apart from the rest. */
  id: string;
  title: string;
  /** The note's body as Notes gives it: HTML, images inline as data: URIs. */
  html: string;
  /** Its folder's names from the top level down; the account's name first when there's more than one. */
  folder: string[];
  /** When it was made and last changed (ms since 1970), as Notes says. */
  created?: number;
  modified?: number;
  /** Every attachment Notes lists for it (the body's images too). */
  attachments?: AppleNoteAttachment[];
}

/** A note the Mac has found but not read yet (Notes' scan: everything but the body). */
export type AppleNoteRef = Omit<AppleNote, "html" | "attachments">;

/** A read note's body and attachments. */
export type AppleNoteBody = { id: string; html: string; attachments: AppleNoteAttachment[] };

/** What foleviDesktop.appleNotes answers (lib/desktop.ts). */
export interface AppleNotesBridge {
  access(ask: boolean): Promise<AppleNotesAccess>;
  /** Every note (but locked ones, counted) and every folder, empty ones too. */
  scan(): Promise<{ notes: AppleNoteRef[]; locked: number; folders?: string[][] }>;
  /**
   * The notes' bodies, from the start of `ids` until a size budget is used up (big attachments): ids neither in
   * `notes` nor in `missing` are asked for again. `missing` are gone or locked since the scan.
   */
  read(ids: string[]): Promise<{ notes: AppleNoteBody[]; missing: string[] }>;
}
export type AppleNotesAccess = "granted" | "denied" | "not-determined" | "unavailable";

const norm = (s: string) => s.replace(/\s+/g, " ").trim().normalize("NFC");
const WEB_IMAGE = /^image\/(png|jpeg|gif|webp)$/i;

/** The key a page keeps for the note it came from. */
export const appleNoteKey = (id: string) => `apple-notes:${id}`;

/** The body's first line goes when it is the title (Notes names a note by its first line). */
export function withoutTitleLine(html: string, title: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const first = [...doc.body.children].find((el) => norm(el.textContent ?? "") !== "" || el.querySelector("img"));
  if (first && !first.querySelector("img") && norm(first.textContent ?? "") === norm(title)) first.remove();
  return doc.body.innerHTML;
}

/**
 * Notes' tags: "#word" in the text (letters, digits, "-" and "_", not only digits), at the start or after a space
 * or bracket, so a link's "#anchor" isn't one. In order, each once, at most 20.
 */
export function hashtags(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(/(?:^|[\s([{])#([\p{L}\p{N}_-]{1,40})/gu)) {
    const tag = m[1]!.replace(/[-_]+$/, "");
    if (!tag || /^[\p{N}_-]+$/u.test(tag)) continue;
    const key = tag.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length === 20) break;
  }
  return out;
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64.replace(/\s+/g, ""));
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);
const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));

/**
 * A file's type from its first bytes, for when Notes gave none or a vague one (a file saved without an
 * extension is "application/octet-stream"): the picture formats Notes keeps, PDF, and the audio and video it
 * records. Null when the bytes don't say.
 */
export function sniffMime(b: Uint8Array): string | null {
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (startsWith(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(b, [0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "image/webp";
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WAVE") return "audio/wav";
  if (startsWith(b, [0x49, 0x49, 0x2a, 0x00]) || startsWith(b, [0x4d, 0x4d, 0x00, 0x2a])) return "image/tiff";
  if (startsWith(b, [0x42, 0x4d])) return "image/bmp";
  if (ascii(b, 0, 4) === "%PDF") return "application/pdf";
  if (ascii(b, 4, 4) === "ftyp") {
    const brand = ascii(b, 8, 4).toLowerCase();
    if (["heic", "heix", "hevc", "hevx", "heim", "heis"].includes(brand)) return "image/heic";
    if (["mif1", "msf1", "heif"].includes(brand)) return "image/heif";
    if (brand === "avif") return "image/avif";
    if (brand.startsWith("m4a")) return "audio/mp4";
    if (brand === "qt  ") return "video/quicktime";
    return "video/mp4";
  }
  if (ascii(b, 0, 3) === "ID3" || startsWith(b, [0xff, 0xfb])) return "audio/mpeg";
  return null;
}

const VAGUE = /^(application\/octet-stream|binary\/octet-stream|application\/x-binary)?$/i;

/** The type a file really is: what its bytes say for pictures and unnamed files, else what Notes said. */
async function realMime(blob: Blob, said: string | undefined): Promise<string> {
  if (said && !VAGUE.test(said) && !/^image\//i.test(said)) return said.toLowerCase();
  const head = new Uint8Array(await blob.slice(0, 32).arrayBuffer());
  return sniffMime(head) ?? (said && !VAGUE.test(said) ? said.toLowerCase() : "application/octet-stream");
}

function sniffSync(bytes: Uint8Array, said: string | undefined): string {
  if (said && !VAGUE.test(said) && !/^image\//i.test(said)) return said.toLowerCase();
  return sniffMime(bytes.subarray(0, 32)) ?? (said && !VAGUE.test(said) ? said.toLowerCase() : "application/octet-stream");
}

/**
 * A picture browsers can't show (HEIC, TIFF, BMP…) as a JPEG, through the browser's own decoder: WebKit, which the
 * Mac app runs, reads every format Notes keeps. Null when it can't (the Mac converts most of them first).
 */
export async function toJpeg(blob: Blob): Promise<Blob | null> {
  try {
    if (typeof createImageBitmap !== "function") return null;
    const bitmap = await createImageBitmap(blob);
    const canvas = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(bitmap.width, bitmap.height) : Object.assign(document.createElement("canvas"), { width: bitmap.width, height: bitmap.height });
    const g = canvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!g) return null;
    g.drawImage(bitmap, 0, 0);
    bitmap.close?.();
    if ("convertToBlob" in canvas) return await canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });
    return await new Promise<Blob | null>((done) => (canvas as HTMLCanvasElement).toBlob((b) => done(b), "image/jpeg", 0.85));
  } catch {
    return null;
  }
}

const EXT: Record<string, string> = { "image/heic": "heic", "image/heif": "heif", "image/tiff": "tiff", "image/bmp": "bmp", "image/svg+xml": "svg", "application/pdf": "pdf", "audio/mp4": "m4a", "video/quicktime": "mov" };
const extOf = (mime: string) => EXT[mime] ?? mime.split("/")[1]?.replace(/[^a-z0-9]+/gi, "") ?? "bin";
const withExt = (name: string, ext: string) => `${name.replace(/\.[A-Za-z0-9]{1,5}$/, "")}.${ext}`;
const blobToDataUri = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(bin)}`;
};

/**
 * Reads what a note's import needs, just before it goes in: big attachments the Mac kept for fetching, the real
 * type of each file (from its bytes), and every picture browsers can't show turned into a JPEG, in the body and
 * among its attachments. What can't be read is marked with why.
 */
export async function prepareAppleNote(note: AppleNote, o: { convert?: (blob: Blob) => Promise<Blob | null>; fetchFile?: (src: string) => Promise<Blob> } = {}): Promise<AppleNote> {
  const convert = o.convert ?? toJpeg;
  const fetchFile =
    o.fetchFile ??
    (async (src: string) => {
      // Only ever the Mac app's own staged files (AppleNotesStaging, served by its AppScheme).
      if (!/^app:\/\/folevi\/_import\/[A-Za-z0-9-]{8,80}$/.test(src)) throw new Error("the Mac handed over an address Folevi doesn’t fetch");
      const res = await fetch(src);
      if (!res.ok) throw new Error(`the Mac couldn’t hand it over (${res.status})`);
      return await res.blob();
    });
  const attachments: AppleNoteAttachment[] = [];
  for (const a of note.attachments ?? []) {
    if (a.error || a.url) {
      attachments.push(a);
      continue;
    }
    let blob = a.blob;
    try {
      if (!blob && a.data) blob = new Blob([base64ToBytes(a.data)], { type: a.mime ?? "application/octet-stream" });
      if (!blob && a.src) blob = await fetchFile(a.src);
    } catch (err) {
      attachments.push({ ...a, data: undefined, error: err instanceof Error ? err.message : String(err) });
      continue;
    }
    if (!blob) {
      attachments.push(a);
      continue;
    }
    let mime = await realMime(blob, a.mime);
    let name = a.name;
    if (/^image\//.test(mime) && !WEB_IMAGE.test(mime)) {
      const jpeg = await convert(blob);
      if (jpeg) {
        blob = jpeg;
        mime = "image/jpeg";
        name = withExt(name || "Image", "jpg");
      }
    }
    attachments.push({ ...a, name, mime, data: undefined, blob: blob.type === mime ? blob : new Blob([blob], { type: mime }), size: blob.size });
  }
  // Pictures in the body that browsers can't show.
  let html = note.html;
  for (const m of [...html.matchAll(/data:(image\/(?:heic|heif|tiff|bmp|avif|x-[a-z0-9.+-]+));base64,([A-Za-z0-9+/=\s]+)/gi)]) {
    try {
      const jpeg = await convert(new Blob([base64ToBytes(m[2]!)], { type: m[1]!.toLowerCase() }));
      if (jpeg) html = html.replace(m[0], await blobToDataUri(new Blob([jpeg], { type: "image/jpeg" })));
    } catch {
      // Left as it is: it comes as its file.
    }
  }
  return { ...note, html, attachments };
}

const cidKey = (s: string) => s.replace(/^cid:/i, "").replace(/^<|>$/g, "").trim().toLowerCase();
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
/** A Markdown link target that needs no escaping. */
const fileRef = (n: number) => `apple-notes-file-${n}`;
const imageRef = (n: number) => `apple-notes-image-${n}`;
const linkText = (s: string) => s.replace(/[[\]\\]/g, "\\$&").replace(/\n/g, " ");

const REF = /!?\[(?:\\.|[^\]\\])*\]\((apple-notes-(?:image|file)-\d+)\)/g;
const ONLY_REF = /^\s*!?\[(?:\\.|[^\]\\])*\]\(apple-notes-(?:image|file)-\d+\)\s*$/;
const BARE_ITEM = /^\s*(?:[-*+]|\d+[.)])(?:\s+\[[ xX]\])?\s*$/;

/**
 * Every picture and attachment on a line of its own, which is what becomes an image or file block: one that
 * stood in a list item, a table cell or among text goes right after that list, table or paragraph instead (a
 * link to it inline would lead nowhere).
 */
export function ownLines(markdown: string): string {
  const out: string[] = [];
  let pending: string[] = [];
  const flush = () => {
    if (!pending.length) return;
    out.push("", ...pending.flatMap((r, i) => (i ? ["", r] : [r])), "");
    pending = [];
  };
  for (const line of markdown.split("\n")) {
    if (!line.trim()) {
      flush();
      out.push(line);
      continue;
    }
    if (ONLY_REF.test(line) || !line.includes("](apple-notes-")) {
      out.push(line);
      continue;
    }
    const refs = [...line.matchAll(REF)].map((m) => m[0]);
    if (!refs.length) {
      out.push(line);
      continue;
    }
    const rest = line.replace(REF, "").replace(/[ \t]{2,}/g, " ");
    // A table row keeps its cells (the picture follows the table); a list item or line left empty goes.
    if (rest.trim() && !BARE_ITEM.test(rest)) out.push(rest.replace(/\s+$/, ""));
    pending.push(...refs);
  }
  flush();
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

/** One note as a page: title as its heading, body as Markdown, every image and attachment with it, its tags and dates. */
export function appleNoteDoc(note: AppleNote): ImportDoc {
  const title = norm(note.title).slice(0, 200) || "Untitled";
  const warnings: { message: string }[] = [];
  const images = new Map<string, ImportImage>();
  const files = new Map<string, ImportImage>();
  const attachmentKeys: Record<string, string> = {};
  let missing = 0;
  let imageCount = 0;
  const attachments = note.attachments ?? [];
  const blobs = new Map<AppleNoteAttachment, { blob: Blob; mime: string }>();
  const blobOf = (a: AppleNoteAttachment): { blob: Blob; mime: string } | null => {
    const known = blobs.get(a);
    if (known) return known;
    let got: { blob: Blob; mime: string } | null = null;
    if (a.blob) got = { blob: a.blob, mime: a.mime && !VAGUE.test(a.mime) ? a.mime.toLowerCase() : a.blob.type || "application/octet-stream" };
    else if (a.data) {
      const bytes = base64ToBytes(a.data);
      const mime = sniffSync(bytes, a.mime);
      got = { blob: new Blob([bytes], { type: mime }), mime };
    }
    if (got) blobs.set(a, got);
    return got;
  };
  const keyOf = (a: AppleNoteAttachment, i: number) => a.id ?? (a.cid ? `cid:${cidKey(a.cid)}` : `${i}:${a.name}:${a.size ?? blobOf(a)?.blob.size ?? 0}`);
  const addImage = (blob: Blob, filename: string, mime: string, key: string) => {
    const ref = imageRef(++imageCount);
    images.set(ref, { blob, filename, mime });
    attachmentKeys[ref] = key;
    return ref;
  };
  const addFile = (blob: Blob, name: string, mime: string, key: string) => {
    const ref = fileRef(files.size + 1);
    files.set(ref, { blob, filename: name || "Attachment", mime: mime || "application/octet-stream" });
    attachmentKeys[ref] = key;
    return ref;
  };
  /** The Markdown for an attachment that came out of Notes: a picture if browsers show it, else its file. */
  const markdownFor = (a: AppleNoteAttachment, i: number, got: { blob: Blob; mime: string }) => {
    if (WEB_IMAGE.test(got.mime)) return `![](${addImage(got.blob, a.name || `image-${imageCount + 1}.${extOf(got.mime)}`, got.mime, keyOf(a, i))})`;
    if (/^image\//.test(got.mime)) warnings.push({ message: `Picture “${a.name || "untitled"}” came in as a file: its format (${got.mime}) couldn’t be turned into JPEG` });
    return `[${linkText(a.name || "Attachment")}](${addFile(got.blob, a.name || `Attachment.${extOf(got.mime)}`, got.mime, keyOf(a, i))})`;
  };
  const byCid = new Map(attachments.filter((a) => a.cid).map((a) => [cidKey(a.cid!), a]));
  const used = new Set<AppleNoteAttachment>();
  const refused = (a: AppleNoteAttachment) => {
    missing++;
    warnings.push({ message: `Attachment “${a.name || "untitled"}” couldn’t be taken out of Notes${a.error ? `: ${a.error}` : ""}` });
  };

  // The body, with what refers to an attachment ("cid:") pointing at the saved file instead.
  const dom = new DOMParser().parseFromString(withoutTitleLine(note.html, title), "text/html");
  const placed = new Map<string, string>();
  for (const el of [...dom.querySelectorAll("[src], [href], object[data]")]) {
    const attr = el.hasAttribute("src") ? "src" : el.hasAttribute("href") ? "href" : "data";
    const ref = el.getAttribute(attr) ?? "";
    if (!/^cid:/i.test(ref)) continue;
    const a = byCid.get(cidKey(ref));
    const i = a ? attachments.indexOf(a) : -1;
    const got = a && !a.error ? blobOf(a) : null;
    if (!a || !got) {
      // Nothing to point at: the reference goes (a link to it would go nowhere), and what's missing is named.
      if (a && !used.has(a)) refused(a);
      else if (!a) warnings.push({ message: "An attachment this note shows wasn’t among the ones Notes handed over" });
      if (a) used.add(a);
      el.remove();
      continue;
    }
    used.add(a);
    // A marker the Markdown keeps, swapped for the picture or file below.
    const marker = `FOLEVIATTACHMENT${placed.size}X`;
    placed.set(marker, markdownFor(a, i, got));
    el.replaceWith(dom.createTextNode(` ${marker} `));
  }
  const inlineImages = dom.querySelectorAll('img[src^="data:"]').length;
  const { markdown, images: refs } = htmlToMarkdown(dom.body.innerHTML);
  // Its tags, from the text as lines (Markdown's escapes undone; a link's "/#anchor" never counts).
  const tags = hashtags(markdown.replace(/FOLEVIATTACHMENT\d+X/g, "").replace(/\\([\\`*_[\]])/g, "$1"));
  let content = markdown.replace(/FOLEVIATTACHMENT\d+X/g, (m) => placed.get(m) ?? "");

  // The body's own pictures (data: addresses). Notes lists them among the attachments too, in order: each takes
  // that attachment's id, so a later import knows it came.
  const imageAttachments = attachments.filter((a) => !used.has(a) && !a.url && !a.error && /^image\//.test(blobOf(a)?.mime ?? ""));
  let k = 0;
  for (const ref of refs) {
    if (!ref.src.startsWith("data:")) continue;
    const md = `![${ref.alt}](${ref.src})`;
    const shownAs = imageAttachments[k++];
    const key = shownAs ? keyOf(shownAs, attachments.indexOf(shownAs)) : `inline:${fnv1a64(ref.src)}`;
    const img = dataUriImage(ref.src, imageCount + 1);
    if (img) {
      content = content.replace(md, `![${ref.alt}](${addImage(img.blob, img.filename, img.mime, key)})`);
      continue;
    }
    // A picture the web can't show and that couldn't be converted still comes along, as its file.
    const m = /^data:([^;,]+);base64,(.+)$/is.exec(ref.src);
    if (m) {
      const mime = m[1]!.toLowerCase();
      const name = `${ref.alt || "Image"}.${extOf(mime)}`;
      warnings.push({ message: `Picture “${name}” came in as a file: its format (${mime}) couldn’t be turned into JPEG` });
      content = content.replace(md, `\n\n[${linkText(ref.alt || "Image")}](${addFile(new Blob([base64ToBytes(m[2]!)], { type: mime }), name, mime, key)})\n\n`);
    } else {
      content = content.replace(md, "");
      missing++;
      warnings.push({ message: "A picture in this note couldn’t be read" });
    }
  }

  // Attachments the body doesn't refer to go at the end: its pictures (but those already in the body, which
  // Notes lists here too), files, and web links. One Notes couldn't save is named.
  const tail: string[] = [];
  let alreadyShown = inlineImages;
  attachments.forEach((a, i) => {
    if (used.has(a)) return;
    if (a.url && !a.data && !a.blob && !a.src) {
      tail.push(`[${linkText(a.name || a.url)}](${a.url.replace(/\)/g, "%29").replace(/ /g, "%20")})`);
      return;
    }
    const got = a.error ? null : blobOf(a);
    if (!got) return refused(a);
    if (/^image\//.test(got.mime) && alreadyShown > 0) {
      alreadyShown--;
      return;
    }
    tail.push(markdownFor(a, i, got));
  });
  if (tail.length) content = `${content}\n\n${tail.join("\n\n")}`;

  const folderPath = cleanFolder(note.folder);
  const body = ownLines(content).replace(/\n{3,}/g, "\n\n").trim();
  return {
    name: [...folderPath, title].join(" / "),
    path: `apple-notes/${note.id}`,
    filename: `${title}.md`,
    format: "markdown",
    content: body ? `# ${title}\n\n${body}` : `# ${title}`,
    images,
    files,
    ...(tags.length ? { tags } : {}),
    publicId: ulid(),
    ...(folderPath.length ? { folderPath } : {}),
    ...(note.created !== undefined ? { createdAt: note.created } : {}),
    ...(note.modified !== undefined ? { updatedAt: note.modified } : {}),
    warnings,
    importKey: appleNoteKey(note.id),
    ...(note.modified !== undefined ? { importModified: note.modified } : {}),
    attachmentKeys,
    missingAttachments: missing,
  };
}

/** Folder names as Folevi keeps them (no control characters, 80 characters, 8 levels). */
export const cleanFolder = (path: string[]): string[] => path.map((f) => f.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 80)).filter(Boolean).slice(0, 8);

/**
 * The notes as pages for importDocs: each one is read (prepareAppleNote: fetched files, converted pictures) and
 * turned into Markdown only when its turn comes, so a batch never holds every picture at once.
 */
export function appleNotesDocs(notes: AppleNote[], o: Parameters<typeof prepareAppleNote>[1] = {}): ImportDoc[] {
  return notes.map((note) => {
    const folderPath = cleanFolder(note.folder);
    const title = norm(note.title).slice(0, 200) || "Untitled";
    const doc: ImportDoc = {
      name: [...folderPath, title].join(" / "),
      path: `apple-notes/${note.id}`,
      filename: `${title}.md`,
      format: "markdown",
      content: `# ${title}`,
      images: new Map(),
      files: new Map(),
      publicId: ulid(),
      ...(folderPath.length ? { folderPath } : {}),
      warnings: [],
      importKey: appleNoteKey(note.id),
      prepare: async () => {
        const made = appleNoteDoc(await prepareAppleNote(note, o));
        Object.assign(doc, { ...made, publicId: doc.publicId, warnings: [...doc.warnings, ...made.warnings], prepare: undefined });
        // The note's bytes aren't needed once they're the page's.
        note.attachments = [];
        note.html = "";
      },
    };
    return doc;
  });
}

/** Notes asked for per bridge call (the Mac may hand back fewer when their attachments are big). */
export const APPLE_NOTES_BATCH = 20;

type Client = Parameters<typeof importDocs>[0];
type Options = Omit<Parameters<typeof importDocs>[3], "out" | "offset" | "total" | "folders">;

/**
 * Which of the scanned notes an earlier import already holds as they are now (same or older date at Notes,
 * nothing missing): those aren't read again. A page from an import before keys were kept is always read again,
 * so it gets what that import missed.
 */
export async function notesToRead(client: Client, scope: WireScope, refs: AppleNoteRef[]): Promise<{ read: AppleNoteRef[]; unchanged: AppleNoteRef[] }> {
  if (!refs.length) return { read: [], unchanged: [] };
  const existing = ((await client.query(api.organization.sidebar as never, { scope } as never)) as { folders: never[] }).folders;
  const plan = planFolders(refs.map((r) => cleanFolder(r.folder)).filter((f) => f.length), existing);
  const made = new Set(plan.steps.map((s) => s.id));
  const read: AppleNoteRef[] = [];
  const unchanged: AppleNoteRef[] = [];
  for (let i = 0; i < refs.length; i += 200) {
    const part = refs.slice(i, i + 200);
    const notes = part.map((r) => {
      const path = cleanFolder(r.folder);
      const folderId = path.length ? plan.folderId(path) : undefined;
      return { key: appleNoteKey(r.id), title: norm(r.title).slice(0, 200) || "Untitled", ...(folderId && !made.has(folderId) ? { folderId } : {}) };
    });
    const state = (await client.query(api.imports.importedState as never, { scope, notes } as never)) as { key: string; documentId: string | null; modified: number | null; missing: number; legacy: boolean }[];
    const byKey = new Map(state.map((s) => [s.key, s]));
    for (const r of part) {
      const s = byKey.get(appleNoteKey(r.id));
      if (s && canSkipReimport(s, r.modified)) unchanged.push(r);
      else read.push(r);
    }
  }
  return { read, unchanged };
}

/** How an Apple Notes import went: pages made, updated (or given what they were missing), left as they were, failed. */
export type AppleNotesTally = { created: number; updated: number; unchanged: number; failed: number };

export function tallyOf(results: ImportResult[], skipped = 0): AppleNotesTally {
  const t: AppleNotesTally = { created: 0, updated: 0, unchanged: skipped, failed: 0 };
  for (const r of results) {
    if (!r.id) t.failed++;
    else if (r.outcome === "updated" || r.outcome === "merged") t.updated++;
    else if (r.outcome === "unchanged") t.unchanged++;
    else t.created++;
  }
  return t;
}

/**
 * The web section's Apple Notes import (in the Mac app): finds every note and folder, skips the ones imported
 * before and unchanged since, then reads and imports the rest a batch at a time until done or `signal` stops it.
 * Locked notes are skipped and counted. `onStep` counts every note of the scan (skipped ones as done).
 */
export async function importAppleNotes(
  client: Client,
  scope: WireScope,
  bridge: AppleNotesBridge,
  o: Options & { prepare?: Parameters<typeof prepareAppleNote>[1] },
): Promise<{ results: ImportResult[]; locked: number; total: number; cancelled: boolean; unchanged: number }> {
  const out: ImportResult[] = [];
  o.onProgress?.("Finding your notes in Apple Notes…");
  const { notes, locked, folders } = await bridge.scan();
  let folderPaths = (folders ?? []).map(cleanFolder).filter((f) => f.length);
  o.onProgress?.("Checking which notes are already in Folevi…");
  const { read, unchanged } = await notesToRead(client, scope, notes);
  let done = unchanged.length;
  const step = (s: ImportStep) => o.onStep?.({ ...s, total: notes.length });
  step({ done, total: notes.length });
  const queue = [...read];
  while ((queue.length || folderPaths.length) && !o.signal?.aborted) {
    const refs = queue.slice(0, APPLE_NOTES_BATCH);
    if (refs.length) o.onProgress?.(`Reading notes from ${done + 1} of ${notes.length}…`);
    const { notes: bodies, missing } = refs.length ? await bridge.read(refs.map((r) => r.id)) : { notes: [], missing: [] };
    const got = new Map(bodies.map((b) => [b.id, b]));
    const gone = new Set(missing);
    const batch: AppleNote[] = [];
    let handled = 0;
    for (const r of refs) {
      const b = got.get(r.id);
      if (b) batch.push({ ...r, html: b.html, attachments: b.attachments });
      else if (gone.has(r.id)) out.push({ name: [...cleanFolder(r.folder), r.title].join(" / "), warnings: [], error: "Notes didn’t hand this note over (it was deleted or locked after the import started)." });
      else break; // over the size budget: asked for again in the next read
      handled++;
    }
    if (refs.length && !handled) throw new Error("Apple Notes didn’t hand over the next note. Try the import again.");
    queue.splice(0, handled);
    if (o.signal?.aborted) break;
    await importDocs(client, scope, appleNotesDocs(batch, o.prepare), { ...o, onStep: step, out, offset: done + (handled - batch.length), total: notes.length, folders: folderPaths });
    folderPaths = []; // made with the first batch
    done += handled;
    step({ done, total: notes.length });
  }
  return { results: out, locked, total: notes.length, cancelled: o.signal?.aborted === true, unchanged: unchanged.length };
}

/** The line that sums an Apple Notes import up: what's new, updated, unchanged and failed, and locked notes. */
export function appleNotesSummary(r: { results: ImportResult[]; locked: number; total: number; cancelled: boolean; unchanged?: number }): string {
  const t = tallyOf(r.results, r.unchanged ?? 0);
  const counts = `${t.created.toLocaleString("en-US")} new, ${t.updated.toLocaleString("en-US")} updated, ${t.unchanged.toLocaleString("en-US")} unchanged${t.failed ? `, ${t.failed.toLocaleString("en-US")} failed` : ""}`;
  const parts = [r.cancelled ? `Stopped after ${plural(t.created + t.updated + t.unchanged + t.failed, "note")} of ${r.total.toLocaleString("en-US")}: ${counts}` : `Apple Notes: ${counts}`];
  if (r.locked) parts.push(`${plural(r.locked, "locked note")} skipped (remove ${r.locked === 1 ? "its lock" : "their locks"} in Notes to import ${r.locked === 1 ? "it" : "them"})`);
  return parts.join("; ");
}
