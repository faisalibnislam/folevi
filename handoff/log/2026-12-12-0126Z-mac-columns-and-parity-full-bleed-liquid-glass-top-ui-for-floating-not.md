# Full-bleed Liquid Glass top UI for Floating Notes

- Date: 2026-12-12 01:26 UTC
- Area: mac
- Branch: mac/columns-and-parity

Updated FloatingNotes.swift so FoleviWebView fills edge-to-edge behind a transparent drag overlay bar (EonFloatingNoteBar, EonFloatingLayout) with hover-revealed Liquid Glass title pill, Open-in-Main button, and Pin-Always-on-Top capsule, removing the opaque white top bar and passing top inset to the note editor. Verified with build.mjs --test (207 tests, 5 skipped, 0 failures) and composited FOLEVI_FRAME_DEMO=1 screenshot.
