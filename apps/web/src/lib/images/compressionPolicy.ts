// Folevi's image compression policy (owner, 2026-11-29): pictures are made smaller on the device before they're
// uploaded, so notes take less space and the server never does image work. "Looks identical": screenshots and
// graphics become lossless WebP (every pixel kept), photos high-quality WebP. Only the compressed file is kept,
// and a file that wouldn't get smaller goes up as it was.
//
// One policy for every app: the website, Folevi for Mac and the iPhone and iPad app all upload through the web
// app's uploader (lib/sync/uploads.ts), which runs this in a worker (compressWorker.ts). The Mac and iPhone apps'
// native parts (the menu bar note, the share extension, imports) hand their pictures to that uploader.

/** Picture types made smaller. WebP and AVIF are already compressed, SVG isn't pixels: those go up as they are. */
export const COMPRESSIBLE_TYPES = new Set(["image/png", "image/jpeg", "image/jpg", "image/gif", "image/heic", "image/heif", "image/bmp", "image/tiff"]);

/** Types whose pixels are exact (screenshots, graphics, anything saved as PNG): always lossless, every pixel kept. */
const EXACT_TYPES = new Set(["image/png", "image/gif", "image/bmp", "image/tiff"]);

/** Smaller than this, a file isn't worth the work. */
export const MIN_BYTES = 4 * 1024;
/** Bigger pictures than this (pixels) are left alone: decoding them would take too much memory. */
export const MAX_PIXELS = 60_000_000;
/** A result must be at least this much smaller (3%) to replace the original. */
export const MIN_SAVING = 0.03;
/** High-quality WebP for photographs: indistinguishable from the original at normal viewing. */
export const PHOTO_QUALITY = 88;
/** libwebp's effort (0 fast to 6 smallest). */
export const METHOD = 4;

export type Decision = { action: "keep"; reason: string } | { action: "encode"; lossless: boolean; quality: number };

export interface PictureFacts {
  mimeType: string;
  size: number;
  width: number;
  height: number;
  animated: boolean;
}

export function normalType(mimeType: string): string {
  const t = mimeType.toLowerCase().split(";")[0]!.trim();
  return t === "image/jpg" ? "image/jpeg" : t;
}

/** Whether a file is worth looking at at all (before decoding it). */
export function isCompressible(mimeType: string, size: number): boolean {
  return COMPRESSIBLE_TYPES.has(normalType(mimeType)) && size >= MIN_BYTES;
}

/** What to do with a decoded picture. */
export function decide(f: PictureFacts): Decision {
  const type = normalType(f.mimeType);
  if (!isCompressible(type, f.size)) return { action: "keep", reason: "type or size" };
  if (f.animated) return { action: "keep", reason: "animated" };
  if (f.width * f.height > MAX_PIXELS) return { action: "keep", reason: "too many pixels" };
  if (f.width < 1 || f.height < 1) return { action: "keep", reason: "empty" };
  // Exact pictures stay exact (screenshots, diagrams, icons; a photo someone saved as PNG too): lossless. An
  // earlier try at telling photos from screenshots by their colours sent anti-aliased screenshots lossy.
  if (EXACT_TYPES.has(type)) return { action: "encode", lossless: true, quality: 75 };
  return { action: "encode", lossless: false, quality: PHOTO_QUALITY };
}

/** Whether the compressed bytes replace the original: only when clearly smaller, never bigger. */
export function accept(originalSize: number, compressedSize: number): boolean {
  return compressedSize > 0 && compressedSize <= originalSize * (1 - MIN_SAVING);
}

/** "IMG_2041.HEIC" to "IMG_2041.webp"; a name without an extension gets one. */
export function webpName(filename: string): string {
  const base = filename.replace(/\.[A-Za-z0-9]{1,5}$/, "");
  return `${base || "image"}.webp`;
}

/**
 * Whether a GIF has more than one frame (walks its blocks; no decoding). Animated GIFs go up as they are: the
 * encoder here makes still pictures only.
 */
export function isAnimatedGif(bytes: Uint8Array): boolean {
  if (bytes.length < 13 || bytes[0] !== 0x47 || bytes[1] !== 0x49 || bytes[2] !== 0x46) return false;
  let i = 13;
  const flags = bytes[10]!;
  if (flags & 0x80) i += 3 * (1 << ((flags & 0x07) + 1));
  let frames = 0;
  const skipSubBlocks = () => {
    while (i < bytes.length) {
      const n = bytes[i]!;
      i += 1;
      if (n === 0) return;
      i += n;
    }
  };
  while (i < bytes.length) {
    const b = bytes[i]!;
    if (b === 0x3b) break;
    if (b === 0x21) {
      i += 2;
      skipSubBlocks();
    } else if (b === 0x2c) {
      frames += 1;
      if (frames > 1) return true;
      if (i + 10 > bytes.length) break;
      const local = bytes[i + 9]!;
      i += 10;
      if (local & 0x80) i += 3 * (1 << ((local & 0x07) + 1));
      i += 1;
      skipSubBlocks();
    } else {
      break;
    }
  }
  return false;
}
