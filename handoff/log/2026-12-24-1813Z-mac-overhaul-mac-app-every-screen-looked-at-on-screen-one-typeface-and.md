# Mac app: every screen looked at on screen, one typeface and page bar, drops work again, tabs stay in their strip

- Date: 2026-12-24 18:13 UTC
- Area: mac
- Branch: claude/mac-overhaul

The owner said the Mac app needs much better design, alignment and graphics, with fewer bugs, tested on screen. Every
screen was photographed and used; `docs/audit/MAC-UI-AUDIT-2026-12-24.md` lists each problem and what was done. Three
more entries cover the parts done beside this one: Tasks and Calendar, the inspector with Columns and search, and
Settings with Foli AI, Foli DNA and Vault.

What changed:

- One typeface (Instrument Sans, Spectral for titles), one page bar with the filter in it, one pair of edges, pages that
  use a wide window. The rules are at the top of `docs/MAC_NATIVE_LOOK.md`, with the macOS 27 traps found on the way.
- Note cards, folder icons and page bands read in dark mode.
- Drops work again: a note onto a folder or Bookmarks, a folder into a folder, a task onto a day (`DropData`).
- Tabs stay in their strip and hidden ones take no clicks. Dialogs and menus no longer stay over other apps.
- Find goes to a list's own filter. Sort menus show their tick. Notices centre on the note beside Columns.
- An item shared from a Vault hides its 2FA setup key until Show, on the web and the Mac.
- `apps/mac/scripts/tour.mjs` photographs every screen (`--scheme`, `--size`, `--demo`, `--only`), and `hold.mjs` keeps
  the test app open. `screens.mjs --look` used commands that no longer exist.

Checked:

- By hand with a real mouse and keyboard in the Debug app on a sample library: drags of notes, folders, tabs and tasks,
  Undo, editing and adding a task, filters, search, Columns, every inspector panel, menus and dialogs.
- Pictures of every screen in light and dark, and the main ones at 860 and 1700 pt.
- App tests: 232 ran, 5 skipped (no local server), none failed. Shared package: `FoleviScreensTests` 296 and
  `FoleviDesignTests` 39 pass; in `FoleviMacTests` (372) the title-row pictures were recorded again on purpose, and one
  test now expects "Shared with Me", as the web says. iPad and iPhone pictures are unchanged. Web tests and types pass.

Left: a real account, VoiceOver, a Release build, dragging several notes at once. Not released.
