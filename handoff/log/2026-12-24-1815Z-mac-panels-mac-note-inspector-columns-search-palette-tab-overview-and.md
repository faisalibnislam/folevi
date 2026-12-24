# Mac: note inspector, Columns, search palette, tab overview and floating notes redrawn and fixed

- Date: 2026-12-24 18:15 UTC
- Area: mac
- Branch: claude/mac-panels

Section C of `docs/audit/MAC-UI-AUDIT-2026-12-24.md` is done; every line and the extra problems found are there.

- The inspector's six panels follow the web's order, words and icons, and share one set of pieces
  (`EonInspectorPieces.swift`). In a narrow window the sidebar steps aside for the inspector (`EonInspectorRoom`).
- Columns draws the web's rows, has its Sort button, follows a note to its own list, and no longer widens the window
  (`toastCentrePriority` in FoleviMac's `FrameViews.swift`).
- The palette waits for the search before Return opens something, lists a chosen folder's or tag's notes, and scrolls
  for the keyboard only. The tab overview keeps to its own window's keys.
- Debug: `mac.mjs cmd key` presses keys inside the test app, never the Mac's keyboard.

Checked in the test app on the scratch library, light and dark, at 860, 1280 and 1700 pt, and with
`FoleviTests/PanelsTests.swift`.

Left: Foli AI's Write tab (`NoteWriteView`) still has its own square send button. Not tried: a team workspace's palette
filters, clashing or duplicate notes in Related, dragging rows into an order.
