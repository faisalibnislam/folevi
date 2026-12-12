# 3-pane Columns layout and Web vs Mac parity

- Date: 2026-12-12 01:19 UTC
- Area: mac
- Branch: mac/columns-and-parity

Implemented the native 3-pane Columns layout (EonNoteColumn.swift, EonWindowRootViewController.swift, EonSidebarMenuPopover in EonTopBar.swift, View > Columns in MenuModel/MainMenu/NativeFrame, Note lists tiles in AppearanceSettingsView) matching docs/NOTE_COLUMNS.md. Closed Swift/Engine-ready Web vs Mac parity gaps across Note Inspector (Related tab, Foli AI Write/Ask/Study modes, Info tags/breadcrumbs/properties/review shortcut), Sidebar & Account Menu (folder lock/share/invite menus, lock glyphs, AiMarkGlyph, Bookmarks context menu and +N more, active tag visibility, empty-area Customize Sidebar, guest role label), Home (live Shared with me, live Templates, Pinned note noteMeta fallback), Invite routes (/invite/*, /share-invite/*, /folder-invite/*), /inbox command navigation, Tasks grouping (Overdue/Today/Upcoming/No date), Sync popover per-space/conflict/auth details, and Float This Note menu items. Verified with FoleviMacTests (296/296), build.mjs --test (206/206, 5 skipped), and FOLEVI_FRAME_DEMO=1 composited screenshots.
