// Pictures made smaller before upload (compressionPolicy.ts has the rules), for every upload path:
// lib/sync/uploads.ts calls compressForUpload for images, covers, Foli AI attachments and imports, and
// lib/app/identityImages.ts for profile pictures. The work runs in a worker (compressWorker.ts), one picture
// at a time; anything that fails or takes too long leaves the original to go up as it was.
import { accept, isCompressible, webpName } from "./compressionPolicy";
import type { CompressAnswer, CompressRequest } from "./compressWorker";

export interface UploadPicture {
  blob: Blob;
  filename: string;
  mimeType: string;
}

export type Compressed = UploadPicture & { compressed: boolean };

/** Runs one picture through the encoder: the WebP bytes, or null to keep the original. */
export type CompressRunner = (bytes: ArrayBuffer, mimeType: string) => Promise<ArrayBuffer | null>;

/** A picture that takes longer than this goes up as it was. */
const TIMEOUT_MS = 60_000;

let worker: Worker | null | undefined;
let nextId = 1;
const waiting = new Map<number, (bytes: ArrayBuffer | null) => void>();
let queue: Promise<unknown> = Promise.resolve();

function theWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker =
      typeof Worker === "undefined" || typeof WebAssembly === "undefined" || typeof OffscreenCanvas === "undefined"
        ? null
        : new Worker(new URL("./compressWorker.ts", import.meta.url), { type: "module" });
  } catch {
    worker = null;
  }
  if (worker) {
    worker.onmessage = (e: MessageEvent<CompressAnswer>) => {
      const done = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      done?.(e.data.bytes);
    };
    const made = worker;
    worker.onerror = () => {
      for (const done of waiting.values()) done(null);
      waiting.clear();
      // It won't answer again (a script that didn't load, out of memory): the next picture gets a new one.
      made.terminate();
      if (worker === made) worker = undefined;
    };
  }
  return worker;
}

/** The worker, one picture at a time (decoding big photos side by side would use too much memory). */
export const workerRunner: CompressRunner = (bytes, mimeType) => {
  const run = queue.then(
    () =>
      new Promise<ArrayBuffer | null>((resolve) => {
        const w = theWorker();
        if (!w) return resolve(null);
        const id = nextId++;
        const timer = setTimeout(() => {
          waiting.delete(id);
          resolve(null);
        }, TIMEOUT_MS);
        waiting.set(id, (out) => {
          clearTimeout(timer);
          resolve(out);
        });
        w.postMessage({ id, bytes, mimeType } satisfies CompressRequest, [bytes]);
      }),
  );
  queue = run.catch(() => null);
  return run;
};

/**
 * The picture to upload: WebP when that's clearly smaller, else the original unchanged. Never throws.
 */
export async function compressForUpload(input: UploadPicture, runner: CompressRunner = workerRunner): Promise<Compressed> {
  const keep = { ...input, compressed: false };
  if (!isCompressible(input.mimeType, input.blob.size)) return keep;
  try {
    const out = await runner(await input.blob.arrayBuffer(), input.mimeType);
    if (!out || !accept(input.blob.size, out.byteLength)) return keep;
    return { blob: new Blob([out], { type: "image/webp" }), filename: webpName(input.filename), mimeType: "image/webp", compressed: true };
  } catch {
    return keep;
  }
}
