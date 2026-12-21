# Move or copy notes: no more 10-second time-out

- Date: 2026-12-21 22:19 UTC
- Area: mac
- Branch: claude/move-notes-timeout

- The owner's Mac on 1.12.95 showed "Folevi is taking too long to answer" in the account menu's "Move or copy notes" dialog. `places.move.preview` read every note in the space (over 3,200) to count them, and the app gives up after 10 seconds. The dialogs never show that count for "everything", so it is no longer read; `folders` and `notes` are 0 with `everything`.
- `places.move`, `note.moveTo`, `note.copyTo`, `folder.moveTo` and `folder.copyTo` have no time limit in `EngineClient` now. Before, a move longer than 10 seconds showed an error while it still ran, and a second try would have copied everything twice.
- The Mac dialog says when there is no other place to move to.
- CI: `parse5` pinned to a patched 8.x (GHSA-wp8c-jm64-5g84).
- Checked: a failing test first for each (`apps/web/test/engine/mac.test.ts`, `EngineClientTests`), then the web and native-kit suites. Not checked: the dialog by hand, or a real move of a large library.
- Left: the published Mac 1.12.95 still has the bug; it needs a new release. The TestFlight upload of 1.12.95 (129) stalled and was stopped.
