// @vitest-environment node
// Pictures made smaller before upload (lib/images): the policy (lossless for screenshots and graphics, high-quality
// WebP for photos, never bigger), the GIF frame count, the wrapper's fall-backs, and libwebp itself encoding.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compressForUpload } from "@/lib/images/compress";
import { accept, decide, isAnimatedGif, isCompressible, MIN_BYTES, PHOTO_QUALITY, webpName } from "@/lib/images/compressionPolicy";

const facts = (over: Partial<Parameters<typeof decide>[0]> = {}) => ({
  mimeType: "image/png",
  size: 200_000,
  width: 1200,
  height: 800,
  animated: false,
  ...over,
});

describe("compression policy", () => {
  it("makes screenshots and graphics lossless", () => {
    expect(decide(facts())).toEqual({ action: "encode", lossless: true, quality: 75 });
    // A screenshot with anti-aliased text, or a photo someone saved as PNG: still lossless.
    expect(decide(facts({ size: 5_000_000 }))).toMatchObject({ lossless: true });
    expect(decide(facts({ mimeType: "image/gif" }))).toMatchObject({ lossless: true });
  });

  it("makes photos high-quality WebP", () => {
    expect(decide(facts({ mimeType: "image/jpeg" }))).toEqual({ action: "encode", lossless: false, quality: PHOTO_QUALITY });
    expect(decide(facts({ mimeType: "image/heic" }))).toMatchObject({ lossless: false });
  });

  it("leaves some pictures alone", () => {
    expect(decide(facts({ animated: true, mimeType: "image/gif" })).action).toBe("keep");
    expect(decide(facts({ width: 10_000, height: 10_000 })).action).toBe("keep");
    expect(decide(facts({ size: MIN_BYTES - 1 })).action).toBe("keep");
    expect(isCompressible("image/webp", 1_000_000)).toBe(false);
    expect(isCompressible("image/svg+xml", 1_000_000)).toBe(false);
    expect(isCompressible("image/avif", 1_000_000)).toBe(false);
    expect(isCompressible("IMAGE/JPG", 1_000_000)).toBe(true);
  });

  it("only takes a clearly smaller result", () => {
    expect(accept(1000, 960)).toBe(true);
    expect(accept(1000, 980)).toBe(false);
    expect(accept(1000, 1200)).toBe(false);
    expect(accept(1000, 0)).toBe(false);
  });

  it("renames to .webp", () => {
    expect(webpName("IMG_2041.HEIC")).toBe("IMG_2041.webp");
    expect(webpName("Screenshot 2026-11-29 at 14.03.png")).toBe("Screenshot 2026-11-29 at 14.03.webp");
    expect(webpName("image")).toBe("image.webp");
    expect(webpName(".png")).toBe("image.webp");
  });
});

/** A minimal GIF with `frames` one-pixel frames. */
function gif(frames: number): Uint8Array {
  const head = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255];
  const loop = [0x21, 0xff, 0x0b, ...Array.from("NETSCAPE2.0", (c) => c.charCodeAt(0)), 3, 1, 0, 0, 0];
  const frame = [0x21, 0xf9, 4, 0, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 0x01, 0];
  return new Uint8Array([...head, ...(frames > 1 ? loop : []), ...Array.from({ length: frames }, () => frame).flat(), 0x3b]);
}

describe("GIF frames", () => {
  it("tells animated GIFs from still ones", () => {
    expect(isAnimatedGif(gif(1))).toBe(false);
    expect(isAnimatedGif(gif(3))).toBe(true);
    expect(isAnimatedGif(new Uint8Array([1, 2, 3]))).toBe(false);
  });
});

describe("compressForUpload", () => {
  const blob = (n: number, type = "image/png") => new Blob([new Uint8Array(n)], { type });

  it("swaps in the WebP when it's clearly smaller", async () => {
    const out = await compressForUpload({ blob: blob(100_000), filename: "shot.png", mimeType: "image/png" }, async () => new ArrayBuffer(40_000));
    expect(out).toMatchObject({ filename: "shot.webp", mimeType: "image/webp", compressed: true });
    expect(out.blob.size).toBe(40_000);
    expect(out.blob.type).toBe("image/webp");
  });

  it("keeps the original when it wouldn't get smaller, fails, or isn't a picture to compress", async () => {
    const input = { blob: blob(100_000), filename: "shot.png", mimeType: "image/png" };
    expect((await compressForUpload(input, async () => new ArrayBuffer(120_000))).compressed).toBe(false);
    expect((await compressForUpload(input, async () => null)).compressed).toBe(false);
    expect((await compressForUpload(input, async () => Promise.reject(new Error("boom")))).blob).toBe(input.blob);
    let ran = false;
    const pdf = { blob: blob(100_000, "application/pdf"), filename: "a.pdf", mimeType: "application/pdf" };
    expect((await compressForUpload(pdf, async () => ((ran = true), new ArrayBuffer(1)))).compressed).toBe(false);
    expect(ran).toBe(false);
  });

  it("goes up as it was where there's no worker (Node)", async () => {
    const input = { blob: blob(100_000), filename: "shot.png", mimeType: "image/png" };
    expect(await compressForUpload(input)).toMatchObject({ compressed: false, filename: "shot.png" });
  });
});

describe("libwebp (jSquash)", () => {
  it("encodes lossless and lossy WebP", async () => {
    const dir = join(process.cwd(), "node_modules/@jsquash/webp/codec/enc");
    const { init, default: encode } = await import("@jsquash/webp/encode");
    const simd = await WebAssembly.compile(readFileSync(join(dir, "webp_enc_simd.wasm")));
    await init(simd);
    const width = 64, height = 48;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) data.set([i % 255, (i * 3) % 255, 120, 255], i * 4);
    const pixels = { data, width, height, colorSpace: "srgb" } as ImageData;
    for (const options of [{ lossless: 1, quality: 75, method: 4 }, { quality: PHOTO_QUALITY, method: 4, use_sharp_yuv: 1 }]) {
      const out = new Uint8Array(await encode(pixels, options));
      expect(String.fromCharCode(...out.slice(0, 4))).toBe("RIFF");
      expect(String.fromCharCode(...out.slice(8, 12))).toBe("WEBP");
    }
  });
});
