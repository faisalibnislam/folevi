# Pictures compressed to WebP on the device before upload (web, Mac, iPhone, iPad)

- Date: 2026-11-28 23:58 UTC
- Area: web
- Branch: claude/image-compression

The owner, 2026-11-29: compress pictures on the device before upload so notes take less space and the Convex server does no image work. Their answers: "looks identical" (lossless WebP for screenshots and graphics, high-quality WebP for photos); PNG, JPEG, HEIC and other photo formats and GIFs; keep only the compressed file; every live app (web, Mac, iPhone and iPad).

What changed:
- `apps/web/src/lib/images/compressionPolicy.ts`: the one policy. PNG, GIF, BMP and TIFF become lossless WebP (every pixel kept); JPEG and HEIC/HEIF become WebP at quality 88 with sharp YUV. Left alone: WebP, AVIF, SVG, files under 4 KB, pictures over 60 megapixels, animated GIFs. A result replaces the original only when it's at least 3% smaller, so nothing gets bigger. The file is renamed to `.webp`.
- `compressWorker.ts` (decode with the browser's own decoder in a worker, encode with libwebp via `@jsquash/webp` 1.5.0, pinned) and `compress.ts` (`compressForUpload`: one picture at a time, 60 s timeout, any failure uploads the original).
- Hooked in once for every path: `lib/sync/uploads.ts` `uploadFileNow` (Foli AI attachments, covers, imports including Apple Notes, the menu bar note, flowchart images; not "file" blocks) and the background uploader for image blocks (editor paste and drop, shares from the iPhone share extension and the Mac), compressed once before the first try and kept compressed in IndexedDB (`PendingUpload.compressed`); `lib/app/identityImages.ts` for profile pictures and logos. Local mode and end-to-end encrypted notes get the compressed file too (compressed before encryption).
- Mac and iPhone/iPad: their uploads all go through this web uploader (the web view on Mac, the app's page on iPhone and iPad, the share queue, the menu bar note's quiet page), so the same code runs there. ImageIO can't write WebP (checked: `CGImageDestinationCopyTypeIdentifiers` has no `org.webmproject.webp` on macOS 27.2), so no native encoder was added. The menu bar note now sends PNG up to 8 MB (was JPEG over 2 MB) so a screenshot is compressed once, losslessly (`ImageEncoder.pngThreshold`).

Measured (the bundled worker in headless WebKit and Chromium, Playwright):
- UI screenshot PNG 1024x1366: 431 KB to 187 KB (57% smaller), pixel-identical when decoded.
- JPEG photo 3840x2160 at camera-like quality 85: 2.83 MB to 1.01 MB (64%); a near-lossless 8.4 MB JPEG to 0.97 MB (88%). Mean pixel difference 1.6 of 255.
- HEIC 6016x6016: 9.3 MB to 2.2 MB (76%) in WebKit. Chromium can't decode HEIC, so on the website in Chrome it goes up as it was.
- Animated GIF: kept as it was (libwebp's animated encoder isn't in the WebAssembly build; `gif2webp` would have saved only 6% on the sample).
- Time: about 0.5 s for the screenshot, 0.7 s for the 8 MP photo, 2.9 s for the 36 MP HEIC, off the main thread.

Checked: `tsc --noEmit`, eslint on the changed files, the whole web vitest suite (295 files, 2533 tests; new `test/image-compression.test.ts` covers the policy, the GIF frame walker, the wrapper's fall-backs and a real libwebp encode); `pnpm build:shell` bundles the worker and both wasm files; `swift test --filter FoleviMenuBarNoteTests` (18 tests, new `ImageEncoderTests`).

Not checked: an upload in the running apps (web, Mac, iPhone) end to end; Folevi Server's own storage. Known limits: the browser decodes to sRGB, so wide-gamut (Display P3) colours outside sRGB are clipped (rarely visible); EXIF and location data are dropped with the original (orientation is applied first). No backfill: Folevi has no users yet.
