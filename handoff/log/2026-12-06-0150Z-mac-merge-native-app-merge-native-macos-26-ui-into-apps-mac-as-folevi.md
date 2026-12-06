# Merge native macOS 26 UI into apps/mac as Folevi

- Date: 2026-12-06 01:50 UTC
- Area: mac
- Branch: mac/merge-native-app

## What changed

- Replaced the legacy web-framed Mac UI in `apps/mac` with the native macOS 26 AppKit + SwiftUI + Liquid Glass app previously developed in `apps/mac-eon`, and removed `apps/mac-eon` (moved to Trash).
- Added `apps/mac/Folevi/Frame/` (15 files including `NativeFrame.swift`, `EonWindowRootViewController.swift`, `EonTopBar.swift`, `EonSidebar.swift`, `EonNoteInspector.swift`, `EonTabOverview.swift`, `EonCommandPalette.swift`, `EonAccountMenu.swift`, `EonNotificationsPopover.swift`, `EonDialogs.swift`, `EonGlassPanel.swift`, `EonModalFixer.swift`, `EonFonts.swift`, `EonMotion.swift`, `EonHaptics.swift`) plus `Chrome/FloatingNotes.swift` and `Chrome/SettingsWindow.swift`. Internal `Eon*` Swift file and type names stay unchanged for traceability; all user-facing strings, defaults, autosave names, notifications, dispatch queues, bundle IDs, Keychain prefixes, URL schemes, and Spotlight domain use Folevi naming (`"Folevi"`, `com.folevi.*`, `folevi.*`).
- Merged native frame hooks, performance improvements, and memory reductions into `App/`, `Bridge/`, `Chrome/`, `Debug/`, and `Services/` while preserving `Migration/`, `Paths.swift`, `Info.plist`, Sparkle configuration, and Developer ID entitlements/signing.
- Updated `apps/mac/scripts/project.mjs` (`syncCoverThumbs()` -> `build/covers`) and `apps/mac/project.yml` (adds `build/covers` resource folder, `FoleviEngineDemo`, Debug `SWIFT_OPTIMIZATION_LEVEL: "-O"` and `ENABLE_TESTABILITY: YES`), and ported `apps/mac/FoleviTests/EonTests.swift`.
- Wrote `docs/MAC_NATIVE_HANDOFF.md` covering architecture, file map, invariants, memory/perf optimizations, UI gotchas, and build/run commands.

## What was checked

- `node apps/mac/scripts/build.mjs --test`: passed (`201` executed across 17 suites in `FoleviTests`, `5` pre-existing `ServerFlowTests` skipped without a live Folevi Server / `FOLEVI_LIVE_BONJOUR=1`, `0` failures; `39/39` passed in `EonTests`).
- `cd apps/web && npx vitest run test/version.test.tsx`: passed (`25/25`).
- Grepped `apps/mac/Folevi/` for leftover `Folevi Eon` / `folevi-eon` / `folevi.eon` / `com.folevi.eon` / `mac-eon`: zero matches (`CLEAN`).
- Isolated demo UI run (`FOLEVI_FRAME_DEMO=1` on scratch `FOLEVI_USER_DATA`): captured and visually inspected Home, narrow tabs, Show All Tabs (`EonTabOverview`), Command Palette, and Settings screenshots, verifying cover artwork, typography, and Folevi branding.

## What is left

- Owner review of `mac/merge-native-app` and interactive smoke-testing in `Folevi Dev.app` before merging to `main` or running a release dry-run (`node apps/mac/scripts/release.mjs`).
