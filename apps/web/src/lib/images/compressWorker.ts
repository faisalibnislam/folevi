// Makes a picture smaller off the page's own thread (lib/images/compress.ts asks): decodes it with the browser's
// or web view's own decoder, reads its pixels, and encodes WebP with libwebp (jSquash's WebAssembly build) as
// compressionPolicy.ts says. Answers with the new bytes, or with none when the original should go up as it was.
import encodeWebp from "@jsquash/webp/encode";
import { decide, isAnimatedGif, METHOD, normalType } from "./compressionPolicy";

export type CompressRequest = { id: number; bytes: ArrayBuffer; mimeType: string };
export type CompressAnswer = { id: number; bytes: ArrayBuffer | null; reason?: string };

async function compress(bytes: ArrayBuffer, mimeType: string): Promise<{ bytes: ArrayBuffer | null; reason?: string }> {
  const type = normalType(mimeType);
  const animated = type === "image/gif" && isAnimatedGif(new Uint8Array(bytes));
  if (animated) return { bytes: null, reason: "animated" };
  // The browser decodes (and turns by the photo's orientation); its colours come out in sRGB.
  const bitmap = await createImageBitmap(new Blob([bytes], { type }));
  try {
    const { width, height } = bitmap;
    const plan = decide({ mimeType: type, size: bytes.byteLength, width, height, animated });
    if (plan.action === "keep") return { bytes: null, reason: plan.reason };
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return { bytes: null, reason: "no canvas" };
    ctx.drawImage(bitmap, 0, 0);
    const pixels = ctx.getImageData(0, 0, width, height);
    const out = await encodeWebp(pixels, plan.lossless ? { lossless: 1, quality: plan.quality, method: METHOD } : { quality: plan.quality, method: METHOD, use_sharp_yuv: 1 });
    return { bytes: out };
  } finally {
    bitmap.close();
  }
}

self.onmessage = async (e: MessageEvent<CompressRequest>) => {
  const { id, bytes, mimeType } = e.data;
  let answer: CompressAnswer;
  try {
    const r = await compress(bytes, mimeType);
    answer = { id, ...r };
  } catch (err) {
    answer = { id, bytes: null, reason: err instanceof Error ? err.message : "failed" };
  }
  (self as unknown as Worker).postMessage(answer, answer.bytes ? [answer.bytes] : []);
};
