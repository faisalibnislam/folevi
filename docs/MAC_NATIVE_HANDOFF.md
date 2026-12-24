# Folevi for Mac: Native macOS 26 Architecture Handoff

This document explains the merged macOS 26 native app in `apps/mac/`, which replaces the legacy web-framed Mac UI with the native AppKit + SwiftUI + Liquid Glass app previously developed in `apps/mac-eon/` (now removed). All user-facing branding, bundle IDs, URL schemes, Keychain items, Spotlight indexing, defaults, and release tooling remain strictly **Folevi** (`com.folevi.mac` / `com.folevi.mac.dev`).

Internal Swift filenames and type names inside `apps/mac/Folevi/Frame/` retain their `Eon*` prefixes (`EonTopBar`, `EonSidebar`, `EonTabOverview`, etc.) to minimize refactor churn while keeping the codebase easy to trace.

---

## 1. High-Level Architecture

Folevi for Mac runs a hybrid architecture built for macOS 26 (Tahoe) on top of `apps/native-kit/` (`FoleviEngine`, `FoleviDesign`, `FoleviScreens`, `FoleviMac`, `FoleviEngineDemo`, `FoleviMenuBarNote`) plus Folevi's shared shell layer (`apps/ios/ios/App/Native/Shell/*.swift`):

1. **Native Window Frame (AppKit + SwiftUI + Liquid Glass):**
   - `MainWindowController` creates each main window and installs `FrameController` (`apps/mac/Folevi/Frame/NativeFrame.swift`) whenever `NativeFrame.enabled` is true (default everywhere unless `FOLEVI_WEB_FRAME=1` or default key `folevi.webFrame` is set).
   - The window root (`FrameController.container`, hosted by `EonWindowRootViewController`) embeds `FoleviMac`'s `FrameRootViewController` and adds:
     - Top bar (`EonTopBar`): full-width Liquid Glass title bar with `EonSidebarMenuPopover` (Hide Sidebar, Focus Mode, Layout: `Cards and rows` / `Columns`, and note tools toggle), drag-reordered Finder-style capsule tabs (hidden when Columns mode is active), pinned Home tab, joined split-note tabs, hover tab previews (`EonTabPreviewController` + `EonTabPreviewOverlay`), middle-click/close button, per-space Sync popover (`EonSyncPopover`), Notifications popover (`EonNotificationsPopover`), and `+ New note`.
     - Left sidebar (`EonSidebar`): 100% Instrument Sans + Spectral typography, magnetic drag-resizable width (`238` pt default, clamped `188` to `380` pt via `EonFrameLayout`, magnetic detent within `10` pt of `238` pt, auto-collapse below `120` pt), linear-time folder tree flattening (`EonFolderTreeFlattener`), folder locks / share / invite menus, Quick Filters (`EonSidebarFind`), active-tag preservation, Bookmarks context menu, and Account/Places switcher (`EonAccountMenu`, including Guest workspace labels).
     - Three-pane Columns mode (`EonNoteColumn`): resizable (`240` to `480` pt, default `300` pt) grouped scrollable note list (`Pinned` + date buckets) beside the active note across All notes, Drafts, Bookmarks, Archive, Trash, Folders, Folder, Tag, and Shared with me, with filter/sort, multi-select, drag-out, keyboard arrow stepping, per-list last-note memory, `View > Columns`, and `Settings > Appearance > Note lists`.
     - Right-side Note Inspector (`EonNoteInspector`): native macOS 26 inspector (Style, Format, Insert, Foli AI with `Write` / `Ask` / `Study` modes, Related links/suggestions/duplicates via `Foli DNA`, and upgraded Info with tags/breadcrumbs/properties/review shortcut), docked on wide windows and overlaid on narrow windows (`EonInspectorLayout`).
     - Native overlays and floating panels: `EonTabOverview` (zero-IPC "Show All Tabs" grid), `EonCommandPalette` (`⌘K` floating HUD with live preview), and `EonDialogs` (Folder Color, Move Folder, New Folder, etc.), all hosted through `EonGlassPanel`.
     - Native Floating Notes (`Chrome/FloatingNotes.swift`) and native Settings window (`Chrome/SettingsWindow.swift`, `⌘,`).

2. **Single `WKWebView` per Window (Engine + Note Editor Canvas):**
   - Inside `FrameRootViewController`, a single `FoleviWebView` loads `app://folevi/native` (`WebViewFactory.make(..., nativeFrame: true)`) with `FrameController.markerScript` injecting `NativeChromeMarker`.
   - The WebView runs the IndexedDB/Convex sync engine and draws only the Tiptap note editor canvas when a note is open (`route.isNote`). Home, Folders, Tasks, Calendar, Bookmarks, Drafts, Shared with Me, Vault, Changes, Templates, Search, and Sidebar render natively via `FoleviScreens` / `FoleviMac` / `Frame/`.

3. **Demo Mode and Web-Frame Escape Hatch:**
   - `FOLEVI_FRAME_DEMO=1` (Debug builds only): runs `FrameController` and `FloatingNotes` against `DemoEngine` from `FoleviEngineDemo` with no live account or web export required. `FoleviMac` depends on `FoleviEngineDemo` in `apps/native-kit/Package.swift`, so the demo engine's code ships inside the app either way; the app target doesn't link it on its own.
   - `FOLEVI_WEB_FRAME=1` (or defaults key `folevi.webFrame`): falls back to the legacy full-page web frame (`MainWindowController.install(view)`).

---

## 2. File Map (`apps/mac/`)

### `apps/mac/Folevi/Frame/` (Native Frame & UI Modules)
| File | Responsibility |
| --- | --- |
| `NativeFrame.swift` | Installs native frame hooks (`EonFonts.install()`, `CardPictures.enabled = false`, `EonModalFixer.install()`, early `⌘K` monitor, Debug `MacEval` `inspector`/`eonNav`/`eonShot`), bridges `FrameController` to `MainWindowController` and `Events`, and handles native menu/shortcut dispatch (`FrameCommands`). |
| `EonWindowRootViewController.swift` | Coordinates `FrameRootViewController`, `EonSidebarView`, optional 3-pane `EonNoteColumnView` + divider + empty-note placeholder, draggable sidebar/column dividers + magnetic detent + Focus Mode animation, docked/overlay `EonNoteInspector`, `EonTabOverview`, `EonTabPreviewOverlay`, and layout math (`EonFrameLayout`, `EonInspectorLayout`). |
| `EonNoteColumn.swift` | Implements 3-pane Columns mode (`EonColumnsListKind`, `EonColumnsLogic`, `EonColumnsPreferences`, `EonNoteColumnModel`, `EonNoteColumnView`, `EonColumnEmptyNotePlaceholder`) with date/pinned grouping, filter/sort, arrow stepping, multi-select, drag-out, and per-list remembered note selection. |
| `EonTopBar.swift` | Full-width Liquid Glass top strip (`MacLook.titleBarHeight = 52`), `EonSidebarMenuPopover` layout switcher, tab strip (hidden in Columns mode) with drag reordering, scroll chevrons, tab close button layering, per-space Sync/Bell popovers, and `EonTabRowsCache`. |
| `EonTabOverview.swift` | Zero-IPC, zero-WKWebView Show All Tabs grid (`EonTabPreviewIndex`, `EonTabOverview`, `EonTabOverviewLogic`), `EonTabPreviewController` (75 ms initial hover delay, 0 ms slide between inactive tabs), and `EonTabPreviewOverlay` floating card. |
| `EonSidebar.swift` | Native left sidebar with Workspace/Account header, Search (`⌘K`), Home, Work with Foli AI, Drafts, Bookmarks (context menu + lock glyph + `+N more`), All notes, collapsible More, drag-and-drop Folders tree (`EonFolderTreeFlattener`, Always Fully Encrypted / Share / Invite menus), Tags (active tag kept visible), and inline sidebar Find. |
| `EonNoteInspector.swift` | Native Note Inspector tabs (Style with cover art/color picker and `EonCoverImageCache`, Format, Insert, Foli AI with `Write` actions/frameworks + `Ask` chat + `Study` flashcard review, Related notes/suggestions/duplicates, Info with tags/breadcrumbs/properties/links/review shortcut) plus Focus Mode support. |
| `EonInspectorPieces.swift` | What the six inspector panels are made of (`PanelLook` fills, `PanelTrack`, `PanelTile`, `PanelField`, `ColorDotButton`, `FlowRow`), also used by the note column, the palette and the tab overview. |
| `EonCommandPalette.swift` | Floating `⌘K` Liquid Glass HUD with live note preview, folder/tag/updated filters, Actions tab (New Note, Settings, Switch Appearance, Ask Foli AI), and keyboard navigation (`EonPaletteLayout`). |
| `EonAccountMenu.swift` | Account/Place/Workspace switcher popover and shared `EonAvatarCache` (coalesced async decode downsampled to 96 px max, plus workspace logo vs personal avatar resolution `EonAccountHeaderModel`). |
| `EonNotificationsPopover.swift` | Liquid Glass Notifications popover and `EonSyncPopover` (sync status, server/cloud info, open sync actions). |
| `EonDialogs.swift` | Liquid Glass floating dialogs for New Folder, Rename/Move Folder, Folder Color, Delete/Trash confirmations. |
| `EonGlassPanel.swift` | Shared borderless `NSPanel` Liquid Glass host (`48` pt transparent `shadowInset`, `panel.hasShadow = false`, continuous rounded exterior shadow). |
| `EonModalFixer.swift` | Clamps sheet presentation sizes to parent window bounds (`EonModalLayout`) and syncs attached sheet appearances. |
| `EonFonts.swift` | Swizzles `NSFont` system/preferred fonts to bundled `Instrument Sans`, `Spectral`, and `JetBrains Mono` with thread-safe instance cache (`NSFont` identity preserved) and provides `webFontRestoreScript()` for WKWebView editor parity. |
| `EonMotion.swift` | Centralized springs, durations, Reduce Motion fallbacks, rubber-band, and momentum projection helpers. |
| `EonHaptics.swift` | Force Touch trackpad tactile feedback helpers. |

### `apps/mac/Folevi/Chrome/` (Merged Window & App Chrome)
- `FloatingNotes.swift`: Native floating note `NSPanel` (`FoleviFloat-<id>`, saved in `folevi.floatingNotes`) with hover-revealing `FloatingNoteBar` and pin-on-top toggle (`DesktopRouter` `floatNote`/`floatOnTop` route here when `NativeFrame.enabled`).
- `SettingsWindow.swift`: Native `⌘,` Settings window (`FoleviSettings` frame autosave, `folevi.settings.section` selected section) with translucent category sidebar and native/web hybrid sections.
- Updated `Chrome.swift` (`Chrome.forget`), `MainMenu.swift` (routes `app.settings` to `SettingsWindow`, `edit.find*` / `validateMenuItem` / `menuNeedsUpdate` to `NativeFrame`), `MenuModel.swift` (keeps `"Folevi"` branding and adds `window.float-note` shortcut `⌥⇧⌘F`), `MenuBarNoteHost.swift` (`Chrome.forget`), `QuickAddPanel.swift` (90 s release timeout, `EonGlassPanel` hosting), `StatusItem.swift` (`SettingsWindow`), `TitleBar.swift` (`adoptNative`, `forgetWindow`, debounced `scheduleRelayout`), `WindowRestore.swift` (async `ioQueue` `"com.folevi.mac.windowRestore"`, saves/restores `TabsModel.Saved`, calls `FloatingNotes.restore()`, preserves `ElectronMigration` window frame fallback).

### `apps/mac/Folevi/App/`, `Bridge/`, `Debug/`, `Services/`
- `AppDelegate.swift`: Calls `EonFonts.install()`, configures `URLCache.shared` (2 MB memory / 20 MB disk), installs `NativeFrame.install()`, and preserves `MigrationFlow.runAtLaunch()` and `aboutPanelOptions`.
- `Paths.swift`: Preserves all Folevi bundle IDs, folders, Keychain prefixes, and URL schemes; caches `shellRoot`, `shellBuild`, and `serviceURL` as `static let`.
- `AppScheme.swift`: Adds `BridgeBodies` `96 MB` total byte budget (above the `64 MB` single-body limit, so one large call never pushes out the others) and `60 s` TTL, off-main-thread body stream draining, `public, max-age=31536000, immutable` headers for `/covers/` and `/fonts/`, and inline 64-char hex validation in `libraryFile`.
- `MainWindowController.swift`: Installs `FrameController` + `EonModalFixer` + `TitleBar.adoptNative`, preserves `window.title = "Folevi"` and `"FoleviMain"` autosave, and rebuilds tabs across place switches.
- `Memory.swift`: Adds `relieveIdle(why:appHidden:)` (fires 5 s after hide or 45 s after resign active), `shouldRelieveCardCovers`, and full native cache/popover cleanup in `relieve(critical:why:)`.
- `Navigation.swift`, `WindowManager.swift`, `WebViewFactory.swift`: Lifecycle events (`reloading`, `terminated`), `openMain(path:tabs:)`, native editor undo/redo (`FrameCommands.pageKeyboard`), and `EonFonts.webFontRestoreScript()`.
- `Bridge/Events.swift`, `Bridge/MessageRouter.swift`: Routes commands to `NativeFrame.handle` first and replaces regex method-name validation with fast UTF-8 validation.
- `Services/DragOut.swift`: Arms drag watcher on `.leftMouseDown` and only starts the 30 Hz pasteboard timer on `.leftMouseDragged` (stopped on `.leftMouseUp`).
- `Services/MacAppLock.swift`: Covers `FloatingNotes` and `SettingsWindow` during app lock.
- `Services/Sharing.swift`: Gates Share menu items and `printNote` on `NativeFrame.showsNote(view)`.
- `Services/Spotlight.swift`: Preserves `domain = "com.folevi.notes"` and defers `prune()` until `AppDelegate.whenLaunched`.

---

## 3. Critical Identity, Upgrade, and Migration Invariants

Do **not** change these identifiers:
- **Debug (`Folevi Dev`):** `PRODUCT_BUNDLE_IDENTIFIER = com.folevi.mac.dev`, `FOLEVI_URL_SCHEME = folevi-dev`, `supportFolder = Application Support/Folevi Dev`, Keychain prefix `com.folevi.dev.`.
- **Release (`Folevi`):** `PRODUCT_BUNDLE_IDENTIFIER = com.folevi.mac`, `FOLEVI_URL_SCHEME = folevi`, `supportFolder = Application Support/Folevi`, `documentsFolder = ~/Documents`, Keychain prefix `com.folevi.`, `CODE_SIGN_IDENTITY = Developer ID Application`, `PROVISIONING_PROFILE_SPECIFIER = Folevi for Mac Developer ID iCloud`, Sparkle `SUFeedURL = https://folevi.com/download/mac/appcast.xml`, Spotlight domain `com.folevi.notes`.
- **Electron Migration:** `apps/mac/Folevi/Migration/` and `AppDelegate.migrate = { await MigrationFlow.runAtLaunch() }` remain intact.
- **Cover Artwork Assets:** `apps/mac/scripts/project.mjs` (`syncCoverThumbs()`) syncs `*-thumb.webp` from `apps/mac/web/covers` (or `apps/web/public/covers`) into gitignored `apps/mac/build/covers`, which `apps/mac/project.yml` bundles as a folder resource (`Resources/covers`) in both Debug (`build.mjs`) and Release (`release.mjs`) builds.

---

## 4. Known Performance & UI Invariants (Do Not Regress)

1. **`CardPictures.enabled = false` (in `NativeFrame.install()`):**
   - Disables nested SwiftUI `ImageRenderer` + `drawingGroup()` bitmap snapshots for cards by default (`FOLEVI_CARD_PICTURES=1` re-enables for testing). This prevents peeking note cards inside folders from flashing black/inverted on macOS 26 and removes a major memory/CPU cost.
2. **Tab Close Button Layering (`EonTopBar.swift`):**
   - On macOS 26, putting `.overlay { closeButton }` **after** `.glassEffect(..., in: Capsule())` causes the glass effect layer to obscure or wash out the close button (`x`). Keep `.overlay(alignment: .leading) { closeButton }` **before** `.background { ... }.glassEffect(...)`.
   - For narrow tabs (`width < 132`), when `showsClose` is true (`active || hovered`), `showIcon` becomes `false` so the close button replaces the tab icon without crowding the label.
3. **Zero-IPC Tab Overview & Fast Hover Previews (`EonTabOverview.swift`):**
   - Do not reintroduce off-screen `WKWebView` / `TabPictureStore` snapshots for Show All Tabs or tab hover previews. `EonTabPreviewIndex` builds lightweight previews directly from `HomeValue`, `FoldersTreeValue`, `noteMeta`, and `extraRows` (populated by `EonTabRowsCache`), and `EonTabPreviewController` shows hover previews after `75 ms` (and switches across adjacent tabs in `0 ms`).
   - `EonWindowRootViewController.removeLegacyTabOverviewHost` strips `FoleviMac`'s legacy `TabOverviewHost` so only one overview exists.
4. **Liquid Glass Borderless Panels (`EonGlassPanel.swift`):**
   - Always use `EonGlassPanel` (`48` pt `shadowInset`, `panel.hasShadow = false`) for floating Liquid Glass panels (`EonCommandPalette`, `EonAccountMenu`, `EonNotificationsPopover`, `EonSyncPopover`, `EonDialogs`, `QuickAddPanel`). Enabling `panel.hasShadow = true` on borderless glass panels causes rectangular corner artifacts on macOS 26.
5. **Debug builds stay unoptimized (`apps/mac/project.yml`):**
   - Debug keeps Xcode's default `-Onone` so the debugger can show variables; `ENABLE_TESTABILITY: YES` keeps `@testable import Folevi` working in `FoleviTests`. Judge frame and layout speed in a Release build.
6. **Fonts (`EonFonts.swift`):**
   - `EonFonts.install()` swaps AppKit's system-font calls for Instrument Sans app-wide (menus, alerts, tooltips, Sparkle's window included). `monospacedDigitSystemFont` returns Instrument Sans with tabular figures (`nsSansTabular`), so counts and timers keep their width; `EonTests` checks every digit is the same width.

---

## 5. Build, Test, and Run Commands

- **Build Debug (`Folevi Dev`) and run all XCTests:**
  ```bash
  node apps/mac/scripts/build.mjs --test
  ```
- **Run with bundled web shell vs DemoEngine (no web shell needed):**
  ```bash
  # Live web shell (requires apps/mac/web built via `node apps/web/scripts/build-shell.mjs`)
  node apps/mac/scripts/mac.mjs launch

  # Isolated demo engine scratch run
  node apps/mac/scripts/mac.mjs launch --user-data /tmp/folevi-demo --env FOLEVI_FRAME_DEMO=1
  ```
- **Debug eval inspection commands (`NativeFrame.installEval`):**
  ```bash
  node apps/mac/scripts/mac.mjs cmd eonNav '{"path":"/tasks"}' --user-data /tmp/folevi-demo
  node apps/mac/scripts/mac.mjs cmd eonNav '{"overview":true}' --user-data /tmp/folevi-demo
  node apps/mac/scripts/mac.mjs cmd eonShot '{"out":"/tmp/shot.png"}' --user-data /tmp/folevi-demo
  ```
- **Release verification (dry run, never installs/notarizes):**
  ```bash
  node apps/mac/scripts/release.mjs
  ```
