# Saving and sync fixes from the 2026-12-24 audit

- Date: 2026-12-24 02:01 UTC
- Area: web
- Branch: claude/saving-fixes

**What changed.** Fixes for the ways to lose text, files or changes that the saving and sync audit proved. Web engine
code, so they reach the Mac, iPhone and iPad with their next build.

- Refused changes are kept and Retry sends what was written. Code and formulas over the limit are no longer emptied.
- The outbox, waiting uploads and the queue survive a device that can't write, a save that hangs, another tab, and an
  account switch. The status says when nothing could be stored.
- A session that ends by itself, and "Sign in again", keep unsent work and nothing else of the account. A chosen sign-out still removes everything.
- Copies and duplicates include the last words typed.
- Two tabs of one account keep a journal each and no longer add to changes the other has loaded.

- After a review: nothing is moved to another place by itself, changes to encrypted notes never go out unsealed, other
  people's unsent work and other databases are left alone at sign-out, and a full storage is said.
- Words of a refused change to an encrypted note leave the note here, so moving the line or undo can't send them.
  Comments, folder names and table changes waiting in the outbox go out sealed or not at all. The fake servers in the web
  tests fail any test where such words reach them (`apps/web/test/e2ee/nothingUnsealed.ts`).
- A note is ordinary again once its lines come readable, and a locked note's saved readable lines go once they come
  sealed. While one place is locked, changes in ordinary places are sent (`apps/web/test/e2ee/sealed-places.test.ts`).

**Checked.** New tests: `apps/web/test/sync-two-tabs`, `sign-out-unsent`, `editor-long-blocks`, `editor-refused-words`, `e2ee/outbox-sealed`, and additions to
`sync-save-recovery`, `uploads`, `outbox`, `engine`, `move-or-copy-dialog`; `tests/convex/sync-refused`. The web
typecheck passes.

**Left.** Nothing was tried in a real browser, the Mac app or on an iPhone. The native sign-out warnings count only
queued changes, not files, conflicts or refused changes. The queue is still one record per account; one record per
change would replace the journal between tabs.
