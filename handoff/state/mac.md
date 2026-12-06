# Folevi for Mac (`apps/mac`)

Keep this short and true: rewrite it when things change, and put history in `handoff/log/`.

## Current state

- **Native macOS 26 architecture merged (2026-12-06, branch `mac/merge-native-app`):** `apps/mac/` now runs the native AppKit + SwiftUI + Liquid Glass frame (`apps/mac/Folevi/Frame/*.swift`, `Chrome/FloatingNotes.swift`, `Chrome/SettingsWindow.swift`), keeping a single `WKWebView` per window for the web sync engine and Tiptap note editor canvas (`FOLEVI_WEB_FRAME=1` restores the legacy web frame; `FOLEVI_FRAME_DEMO=1` runs against `FoleviEngineDemo`). `apps/mac-eon/` is removed. See `docs/MAC_NATIVE_HANDOFF.md` for full architecture, file map, invariants, and UI gotchas.
- Branding, bundle IDs (`com.folevi.mac` / `com.folevi.mac.dev`), Keychain prefixes, URL schemes (`folevi` / `folevi-dev`), `Migration/`, Spotlight (`com.folevi.notes`), Sparkle (`folevi.com/download/mac/appcast.xml`), and Developer ID entitlements/signing remain unchanged for seamless upgrades over published `1.9.90` builds (`1.7.78` was older; `1.9.90` is current on `main` per `project.yml`).
- Performance & memory passes included in `apps/mac/`: zero-IPC `EonTabOverview` + 75 ms `EonTabPreviewController` + `EonTabRowsCache`, `CardPictures.enabled = false` by default, `BridgeBodies` 96 MB / 60 s TTL budget, `AppScheme` immutable cache headers for `/covers/` and `/fonts/` + off-main-thread body stream draining, `Memory.relieveIdle` (5 s hidden / 45 s background), `QuickAddPanel` 90 s release, `EonAvatarCache` (96 px downsample) + `EonCoverImageCache` (160 px downsample), and `scripts/project.mjs` `syncCoverThumbs()` bundling `*-thumb.webp` into `build/covers`.
- Verified on `mac/merge-native-app`: `node apps/mac/scripts/build.mjs --test` (`201` executed across 17 suites in `FoleviTests`, `5` `ServerFlowTests` skipped without local server/Bonjour, `0` failures; `39/39` `EonTests`), `apps/web` `version.test.tsx` (`25/25`), and isolated `FOLEVI_FRAME_DEMO=1` visual screenshots.
- "Your own server" sign-in is in (PR 105); Import from Apple Notes rework (PR 220, Mac 1.9.87) and Menu bar note (`apps/native-kit/Sources/FoleviMenuBarNote`, `Chrome/MenuBarNoteHost.swift`, Mac 1.9.82 to 1.9.90) are present.

## Next steps

- Owner interactive smoke-test of `Folevi Dev.app` on `mac/merge-native-app` (live account/local mode, narrow tab close buttons, Show All Tabs, Cmd+K palette, Settings, Floating Notes, menu bar note, and `node apps/mac/scripts/release.mjs` dry-run) before merging to `main`.
- The native Home (branch `claude/native-port-1128`, design v19): Shared with me and Templates blocks as lists, Pinned note beyond recent notes, Catch me up on `ai.homeSummary`.
- Owner tries menu bar note, Float this note, Apple Notes import (on a dedicated test account/library only), and More/Customize sidebar interactively.
- The Mac App Store build does not exist (Developer ID only).

Detail from before 2026-11-26 is in `handoff/archive/` (search it for this area's name); nothing there is kept up to date.
