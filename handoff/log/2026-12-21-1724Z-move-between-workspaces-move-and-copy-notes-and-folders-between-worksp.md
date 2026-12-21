# Move and copy notes and folders between workspaces

- Date: 2026-12-21 17:24 UTC
- Area: web
- Branch: claude/move-between-workspaces

The owner asked for notes and folders to move from one workspace to another on the web, Mac and iPhone/iPad, and to copy as well.

- Backend: `convex/moves.ts` (`moveTo`, `moveFolder`), `copies:copyFolder`, `convex/lib/moveScope.ts`, `convex/lib/folderTwins.ts`. A moved note keeps its ID, comments, versions and sub-pages. Sharing ends, tags are matched by name and files count toward the new place's storage. Moving takes edit rights there and the right to delete permanently here. Large folders go on in the background.
- Refused: encrypted notes, folders and places; a note with more than 80 pages, or too many rows for one Convex function (about 3,000 lines). A folder copy stops at 500 pages and leaves archived notes out. Notes and sub-pages in Trash stay where they are.
- Fixes found on the way: an open note missed later edits after moving to a workspace with lower block numbers; a device could drop a moved note when it heard of the source's change last; an empty workspace didn't pull its first notes until it was listed again (`lib/sync/deviceCopy.ts`).
- An independent review of the backend found, and this fixes with tests: trashed sub-pages went along and showed up in the team's Trash; the mover lost a restricted sub-page; a folder's background steps stopped without a word when rights, room or the new folder changed (now the rest stays and a notification says so); notes could land in a folder locked midway; sealed study schedules of other people were deleted; a queued webhook event could carry the new place's details to the old place's listeners.
- One menu item everywhere, "Move or copy to workspace…" (`MoveOrCopyDialog.tsx`, `MoveOrCopySheet.swift`, `FrameDialogs.moveOrCopy`). Engine contract revision 39: `note.moveTo`, `folder.moveTo`, `folder.copyTo`.

Checked: the Convex, contract, parity, encryption and web suites; `e2e/copy-to.spec.ts` against a local backend (move a note, move a folder, copy a note); the Swift suites; the Mac and iOS simulator builds; the largest moves, a 60-note folder moved and folders of 60 and 480 notes copied on a real local Convex backend (convex-test enforces no limits); pictures of the web and Mac dialogs.

Left: the Mac app and the iPhone/iPad app were not driven by hand. Neither is released: Mac needs a release, iPhone and iPad a TestFlight upload.
