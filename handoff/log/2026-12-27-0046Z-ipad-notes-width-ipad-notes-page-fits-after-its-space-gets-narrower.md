# iPad notes page fits after its space gets narrower

- Date: 2026-12-27 00:46 UTC
- Area: ios
- Branch: claude/ipad-notes-width

- The owner said "Fix it" about All notes being cut off on an upright 13-inch iPad (seen while 1.14.97 went to TestFlight).
- Cause: `WebNoteBrowser` measured its title row and made the cards exactly that wide, and the wide cards then held the title row at that width. When the space got narrower (the iPad turned upright, the sidebar shown, the first layout at launch) the page kept its old width. It happened on All notes, folders, tags and the other note lists. The Mac measures differently and was not affected.
- Fix: the cards are never wider than the page's space now (`WebNoteScreens.swift`).
- `NotesPageWidthTests` draws All notes and a folder wide, then narrow (and the other way), and compares each with a page opened at that width. It fails on the old code.
- Checked in the 13-inch iPad simulator: All notes opened upright, turned sideways and back. Not on a real iPad.
- Not on TestFlight: 1.14.97 (133) still has the bug. The next build needs a new build number and the owner's OK.
