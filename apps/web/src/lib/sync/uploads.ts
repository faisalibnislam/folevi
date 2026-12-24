"use client";

import { localApiOf, type FoleviClient } from "@/lib/convex/client";
import { ulid, type WireScope } from "@folevi/editor-schema";
import { api } from "@/lib/convex/api";
import { ACCOUNT_SYNC_KEY, UPLOADED_PREFIX, localDb, uploadedKeys, type PendingUpload } from "./db";
import { journalsHoldUpload, type SyncEngine } from "./engine";
import { ulidTime } from "./localNotes";
import { isSealedDocument } from "@/lib/e2ee/router/hooks";
import { compressForUpload } from "@/lib/images/compress";

/** An attachment of an end-to-end encrypted note: encrypted here, then uploaded (lib/e2ee/files.ts, §6.8). */
async function uploadSealedFile(u: Pick<PendingUpload, "documentId" | "filename" | "mimeType" | "kind" | "blob">): Promise<{ fileId: string; mimeType: string }> {
  const { uploadSealed } = await import("@/lib/e2ee/files");
  return await uploadSealed(u as PendingUpload);
}

/** Past this, an upload's bytes aren't read into memory to hash them (only an import's file is this big; convex/files.ts). */
export const UNHASHED_UPLOAD_BYTES = 256 * 1024 * 1024;

export async function sha256Hex(blob: Blob): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Uploads one file right away (online only) and returns its file id, for imports where the file must
 * exist before the document that references it is created, and for files attached to an AI chat. With a `documentId` the page's scope decides
 * where it's stored; without one it goes to `scope`. Errors carry the server's message.
 */
export async function uploadFileNow(
  client: FoleviClient,
  input: { scope?: WireScope; blob: Blob; filename: string; mimeType: string; kind: "image" | "file" | "cover" | "attachment"; documentId?: string; forImport?: boolean },
): Promise<string> {
  // Pictures are made smaller here first (lib/images/compressionPolicy.ts): WebP when that's clearly smaller.
  if (input.kind !== "file") input = { ...input, ...(await compressForUpload(input)) };
  // Local mode: the bytes go straight into the library (no upload address, no server).
  const local = localApiOf(client);
  if (local) return (await local.putFile(input.blob, { name: input.filename, mimeType: input.mimeType, kind: input.kind, documentId: input.documentId ?? null })).fileId;
  if (input.documentId && isSealedDocument(input.documentId) && input.kind !== "attachment") {
    return (await uploadSealedFile({ documentId: input.documentId, filename: input.filename, mimeType: input.mimeType, kind: input.kind as PendingUpload["kind"], blob: input.blob })).fileId;
  }
  const { uploadUrl, intentId } = await client.mutation(api.files.generateUploadUrl, {
    scope: input.scope,
    documentId: input.documentId,
    filename: input.filename,
    size: input.blob.size,
    mimeType: input.mimeType,
    kind: input.kind,
    ...(input.forImport ? { forImport: true } : {}),
  });
  const res = await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": input.mimeType }, body: input.blob });
  if (!res.ok) throw new Error(`The upload failed (${res.status}).`);
  const { storageId } = (await res.json()) as { storageId: string };
  // A file too big to hash here in one piece (an import's): the server checks the checksum its storage recorded.
  const sha256 = input.blob.size > UNHASHED_UPLOAD_BYTES ? "unchecked" : await sha256Hex(input.blob);
  const result = await client.action(api.files.finalize, { intentId, storageId: storageId as never, sha256 });
  return result.fileId;
}

/** A note's file that just finished uploading from this device, with its bytes (lib/fileText reads PDFs and images from them). */
export interface UploadedFile {
  documentId: string;
  blockId: string;
  fileId: string;
  kind: "image" | "file" | "audio";
  mimeType: string;
  blob: Blob;
}
const uploadedListeners = new Set<(file: UploadedFile) => void>();

/** Hears every note file this device finishes uploading; returns the function that stops listening. */
export function onFileUploaded(listener: (file: UploadedFile) => void): () => void {
  uploadedListeners.add(listener);
  return () => {
    uploadedListeners.delete(listener);
  };
}

/** A file this device gave up uploading for good (the server won't ever take it), with its bytes. */
export interface AbandonedUpload {
  documentId: string;
  blockId: string;
  kind: "image" | "file" | "audio";
  filename: string;
  mimeType: string;
  blob: Blob;
  /** What is shown about it. */
  message: string;
  /** Let go because its note is gone (or closed to this person), not for the file itself. */
  gone: boolean;
}
/** A listener that kept the file (saved it to the downloads) returns true: the person is told so. */
type AbandonedListener = (file: AbandonedUpload) => unknown;
const abandonedListeners = new Set<AbandonedListener>();

/**
 * Hears every file the uploader lets go for good, just before its saved copy is deleted: the last moment its
 * bytes can be offered back (a recording saved to the downloads rather than lost). Returns the function that
 * stops listening.
 */
export function onUploadAbandoned(listener: AbandonedListener): () => void {
  abandonedListeners.add(listener);
  return () => {
    abandonedListeners.delete(listener);
  };
}

/** The files this device finished uploading in this session, by the block they belong to (newest last). */
const completed = new Map<string, { documentId: string; fileId: string }>();
const COMPLETED_KEPT = 500;

/**
 * The file a block's upload ended with, when it finished on this device in this session. For a block that was
 * taken out (undo) while its file was still uploading: the upload carries on and finishes with no block to
 * write its file's id into, and a redo brings the block back without one. Whoever restores the block asks here.
 */
export function completedUploadFor(documentId: string, blockId: string): string | null {
  const hit = completed.get(blockId);
  return hit && hit.documentId === documentId ? hit.fileId : null;
}

function rememberCompleted(documentId: string, blockId: string, fileId: string) {
  completed.delete(blockId);
  completed.set(blockId, { documentId, fileId });
  for (const old of completed.keys()) {
    if (completed.size <= COMPLETED_KEPT) break;
    completed.delete(old);
  }
}

/**
 * A picture's own size in pixels, read from its bytes before anything is uploaded, so the block can say how tall
 * it will be from the start (an image block's naturalWidth and naturalHeight: the page keeps its place while
 * the picture loads). Null when it can't be read (not a picture this browser draws).
 */
export async function imageFileSize(file: Blob): Promise<{ width: number; height: number } | null> {
  try {
    if (typeof createImageBitmap === "function") {
      const bitmap = await createImageBitmap(file);
      const size = { width: bitmap.width, height: bitmap.height };
      bitmap.close();
      return size.width > 0 && size.height > 0 ? size : null;
    }
  } catch {
    // Not decodable this way: the element below has the last word.
  }
  if (typeof Image === "undefined" || typeof URL.createObjectURL !== "function") return null;
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? { width: img.naturalWidth, height: img.naturalHeight } : null);
      img.onerror = () => resolve(null);
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

const objectUrls = new Map<string, string>();
/**
 * How long an upload's preview stays after the upload is done: time for a view that shows it to change to
 * the server's address (it lets go of it itself then). After that it goes whether a view is there or not.
 */
export const PREVIEW_RELEASE_MS = 60_000;

/** A local preview URL for an upload that hasn't reached the server yet. */
export async function localPreviewUrl(accountKey: string, uploadId: string): Promise<string | null> {
  const hit = objectUrls.get(uploadId);
  if (hit) return hit;
  const db = await localDb(accountKey);
  const rec = await db.get("uploads", uploadId);
  if (!rec) return null;
  const url = URL.createObjectURL(rec.blob);
  objectUrls.set(uploadId, url);
  return url;
}

/**
 * Lets go of an upload's preview URL (and the file it keeps in memory). Called by a view once the server's
 * address has replaced it on screen.
 */
export function releaseLocalPreview(uploadId: string): void {
  const url = objectUrls.get(uploadId);
  if (!url) return;
  objectUrls.delete(uploadId);
  URL.revokeObjectURL(url);
}

/** Stores the file durably, registers the upload with the sync engine and returns its id. */
export async function enqueueUpload(
  accountKey: string,
  engine: SyncEngine,
  input: { documentId: string; blockId: string; file: File; kind: "image" | "file" | "audio" },
): Promise<string> {
  const uploadId = ulid();
  const record: PendingUpload = {
    uploadId,
    documentId: input.documentId,
    blockId: input.blockId,
    kind: input.kind,
    filename: input.file.name || (input.kind === "image" ? "image" : input.kind === "audio" ? "recording" : "file"),
    mimeType: input.file.type || "application/octet-stream",
    size: input.file.size,
    blob: input.file,
    attempts: 0,
    nextAttemptAt: 0,
    ...(isSealedDocument(input.documentId) ? { sealed: true as const } : {}),
  };
  const db = await localDb(accountKey);
  await db.put("uploads", record);
  engine.queueUpload(input.documentId, input.blockId, uploadId);
  return uploadId;
}

/**
 * Background uploader: two-phase upload (authorized short-lived URL → direct upload → server-side
 * verification). Interrupted uploads stay queued with exponential backoff and never block other edits.
 * A file for a page made on this device waits until the page's create reached the server (the server
 * can't hand out an upload address for a page it doesn't have yet), and that wait isn't a failed try.
 * Only a refusal that can't change (the file type, the size) or a page that's gone lets a file go; anything
 * else is tried again, however long it takes. No storage left can change: the file waits here until there is.
 */
/** How often an upload for a page still on its way looks again (a local check, nothing sent). */
const PAGE_WAIT_MS = 1000;
/** How often a file another tab is sending is looked at again. */
const OTHER_TAB_MS = 3000;
/** How old a stored file no one here knows of must be before it's looked at as left over. */
const UNCLAIMED_AFTER_MS = 7 * 24 * 60 * 60_000;

/** Holds an upload for this tab (a Web Lock); null when another has it. Without locks, every tab may send it. */
async function holdUpload(uploadId: string): Promise<(() => void) | null> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks) return () => undefined;
  return await new Promise((resolve) => {
    locks
      .request(`folevi:upload:${uploadId}`, { ifAvailable: true }, (lock) => {
        if (!lock) return resolve(null);
        return new Promise<void>((release) => resolve(release));
      })
      .catch(() => resolve(() => undefined));
  });
}

/** The uploaders at work (one per signed-in account), for retryUploads. */
const uploaders = new Set<Uploader>();

/**
 * Tries every waiting upload again now, whatever wait its failed tries had earned ("Retry now" on a block
 * whose upload was interrupted).
 */
export function retryUploads(): void {
  for (const u of uploaders) {
    u.told.clear();
    u.retryNow();
  }
}

export class Uploader {
  private running = false;
  /** A kick that arrived while a pass was running: run again right after it (new uploads aren't missed). */
  private rerun = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /**
   * The next pass tries every upload, waited out or not. True at the start (the wait a failed try earned was
   * for the connection of that moment: an app opened again starts fresh) and whenever the connection comes
   * back or the person asks.
   */
  private eager = true;
  /** Files whose "no storage left" has been said (it's tried again every few minutes). */
  readonly told = new Set<string>();
  private readonly onOnline = () => this.retryNow();

  constructor(
    private client: FoleviClient,
    private accountKey: string,
    private engine: SyncEngine,
    private onError: (message: string) => void,
  ) {
    uploaders.add(this);
    this.unhear = engine.subscribe((e) => e.type === "refused" && this.kick(0));
    // Back in coverage: the uploads that failed while it was away go now, not when their wait runs out.
    if (typeof window !== "undefined") window.addEventListener("online", this.onOnline);
  }

  private readonly unhear: () => void;

  /** Set once the account's engine is torn down: a pass still running then must not schedule another. */
  private stopped = false;

  kick(delay = 0) {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), delay);
  }

  /** Tries every waiting upload now, setting aside the wait its failed tries had earned. */
  retryNow() {
    this.eager = true;
    this.kick(0);
  }

  stop() {
    this.stopped = true;
    this.unhear();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    uploaders.delete(this);
    if (typeof window !== "undefined") window.removeEventListener("online", this.onOnline);
  }

  /** Two-phase upload: an authorized short-lived address, the bytes, then the server's check of them. */
  private async uploadToServer(u: PendingUpload): Promise<{ fileId: string; mimeType: string }> {
    // A sealed note's file is encrypted on this device first (§6.8); a retry encrypts the kept plaintext again.
    if (u.sealed || isSealedDocument(u.documentId) || this.engine.isSealedNote(u.documentId)) return await uploadSealedFile(u);
    // The page's scope decides where the file is stored (the server checks access to the page).
    const { uploadUrl, intentId } = await this.client.mutation(api.files.generateUploadUrl, {
      documentId: u.documentId,
      filename: u.filename,
      size: u.size,
      mimeType: u.mimeType,
      kind: u.kind,
    });
    const res = await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": u.mimeType }, body: u.blob });
    if (!res.ok) throw new Error(`upload failed (${res.status})`);
    const { storageId } = (await res.json()) as { storageId: string };
    return await this.client.action(api.files.finalize, { intentId, storageId: storageId as never, sha256: await sha256Hex(u.blob) });
  }

  /**
   * Whether a stored file is nobody's any more: this tab let it go, or it's old and neither the saved state nor any
   * tab's journal waits for it. (Another tab's may be known to that tab only: deleted, that file was lost.)
   */
  private async unclaimed(u: PendingUpload): Promise<boolean> {
    if (this.engine.hadUpload(u.uploadId)) return true;
    if (ulidTime(u.uploadId) > Date.now() - UNCLAIMED_AFTER_MS || journalsHoldUpload(this.accountKey, u.uploadId)) return false;
    const saved = await (await localDb(this.accountKey)).get("syncState", ACCOUNT_SYNC_KEY);
    return !saved?.uploads.some((x) => x.uploadId === u.uploadId);
  }

  /**
   * Files another tab uploaded and this one has a record of too: its note's block gets the same file. (Without this the
   * record waited for a stored file that's gone.)
   */
  private async takeUploaded(): Promise<void> {
    const db = await localDb(this.accountKey);
    for (const { uploadId } of this.engine.state.uploads) {
      const done = (await db.get("meta", UPLOADED_PREFIX + uploadId)) as { fileId: string } | undefined;
      if (done) this.engine.uploadCompleted(uploadId, done.fileId);
    }
    for (const key of await db.getAllKeys("meta", uploadedKeys())) {
      if (ulidTime(key.slice(UPLOADED_PREFIX.length)) < Date.now() - UNCLAIMED_AFTER_MS) await db.delete("meta", key);
    }
  }

  /** The bytes are about to go: whoever can still keep them (the downloads) hears first, and the person is told. */
  private offerBack(u: PendingUpload, message: string, gone: boolean) {
    let saved = false;
    for (const listener of abandonedListeners) {
      try {
        if (listener({ documentId: u.documentId, blockId: u.blockId, kind: u.kind, filename: u.filename, mimeType: u.mimeType, blob: u.blob, message, gone }) === true) saved = true;
      } catch {
        // A listener's own trouble never keeps the queue from moving on.
      }
    }
    this.onError(saved ? `${message} “${u.filename}” was saved to your downloads.` : message);
  }

  private async run() {
    const local = localApiOf(this.client);
    // A local library needs no network: its files are stored on this device.
    if (!local && !navigator.onLine) return;
    if (this.running) {
      this.rerun = true;
      return;
    }
    this.running = true;
    this.rerun = false;
    const eager = this.eager;
    this.eager = false;
    try {
      const db = await localDb(this.accountKey);
      await this.takeUploaded();
      for (const { uploadId, message } of this.engine.refusedUploads()) {
        const u = await db.get("uploads", uploadId);
        if (u) this.offerBack(u, message, false);
        this.engine.letGoUpload(uploadId);
        await db.delete("uploads", uploadId);
        releaseLocalPreview(uploadId);
      }
      // The engine (and its upload records) is account-wide: process every queued upload, whatever workspace is selected.
      // Smallest first: they go one at a time, and a long recording shouldn't hold up the photos behind it.
      const all = (await db.getAll("uploads")).sort((a, b) => a.size - b.size);
      let soonest = Infinity;
      for (const u of all) {
        if (!this.engine.state.uploads.some((x) => x.uploadId === u.uploadId)) {
          if (await this.unclaimed(u)) {
            await db.delete("uploads", u.uploadId);
            releaseLocalPreview(u.uploadId);
          }
          continue;
        }
        if (!eager && u.nextAttemptAt > Date.now()) {
          soonest = Math.min(soonest, u.nextAttemptAt);
          continue;
        }
        // The page is new and still on its way (made offline, or a moment ago): looked at again shortly. (Or it isn't
        // known yet whether it's encrypted, and so how the file and its name are sent.)
        if (this.engine.waitsToSync(u.documentId, null) || this.engine.isUndecided(u.documentId)) {
          soonest = Math.min(soonest, Date.now() + PAGE_WAIT_MS);
          continue;
        }
        // One tab at a time sends a file; the others look again shortly, and find it done.
        const release = await holdUpload(u.uploadId);
        if (!release) {
          soonest = Math.min(soonest, Date.now() + OTHER_TAB_MS);
          continue;
        }
        try {
          if (!(await db.get("uploads", u.uploadId))) {
            await this.takeUploaded();
            continue;
          }
          // A picture is made smaller once, before its first try, and the smaller file is what waits from then on.
          if (u.kind === "image" && !u.compressed) {
            const c = await compressForUpload(u);
            Object.assign(u, { blob: c.blob, filename: c.filename, mimeType: c.mimeType, size: c.blob.size, compressed: true as const });
            await db.put("uploads", u);
          }
          const result = local
            ? await local.putFile(u.blob, { name: u.filename, mimeType: u.mimeType, kind: u.kind, documentId: u.documentId })
            : await this.uploadToServer(u);
          rememberCompleted(u.documentId, u.blockId, result.fileId);
          await db.put("meta", { fileId: result.fileId }, UPLOADED_PREFIX + u.uploadId).catch(() => undefined);
          this.engine.uploadCompleted(u.uploadId, result.fileId);
          for (const listener of uploadedListeners) listener({ documentId: u.documentId, blockId: u.blockId, fileId: result.fileId, kind: u.kind, mimeType: result.mimeType, blob: u.blob });
          await db.delete("uploads", u.uploadId);
          // Its preview (and the file it holds in memory) goes too, even when no view is left to let go of it.
          const uploadId = u.uploadId;
          setTimeout(() => releaseLocalPreview(uploadId), PREVIEW_RELEASE_MS);
        } catch (e) {
          const code = (e as { data?: { code?: string; message?: string } }).data;
          const attempts = u.attempts + 1;
          const storageFull = code?.code === "quota_exceeded";
          this.engine.uploadFailed(u.uploadId, { storageFull });
          const permanent = code?.code === "unsupported_file" || code?.code === "invalid_argument";
          // Not found or not allowed again and again, with the page on the server as far as this device
          // knows: it was deleted, or access went. A network failure or the server having a moment never counts.
          const missing = code?.code === "not_found" || code?.code === "forbidden" ? (u.missing ?? 0) + 1 : 0;
          const gone = missing >= 8;
          if (permanent || gone) {
            const message = code?.message ?? `“${u.filename}” couldn't be uploaded.`;
            this.offerBack(u, message, !permanent);
            this.engine.abandonUpload(u.uploadId);
            await db.delete("uploads", u.uploadId);
            releaseLocalPreview(u.uploadId);
          } else {
            if (storageFull && !this.told.has(u.uploadId)) {
              this.told.add(u.uploadId);
              this.onError(`${code.message ?? "Your storage is full."} “${u.filename}” is kept on this device and uploads once there's room.`);
            }
            const delay = Math.min(60_000 * 10, 2000 * 2 ** attempts);
            await db.put("uploads", { ...u, attempts, missing, nextAttemptAt: Date.now() + delay });
            soonest = Math.min(soonest, Date.now() + delay);
          }
        } finally {
          release();
        }
      }
      if (this.rerun) this.kick(0);
      else if (soonest !== Infinity) this.kick(Math.max(1000, soonest - Date.now()));
    } finally {
      this.running = false;
    }
  }
}
