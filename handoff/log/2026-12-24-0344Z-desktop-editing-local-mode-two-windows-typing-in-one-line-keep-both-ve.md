# Local mode: two windows typing in one line keep both versions

- Date: 2026-12-24 03:44 UTC
- Area: web
- Branch: claude/desktop-editing

Two windows of one library on this device (the main window and a floating note, or two windows of the Mac app) typing in the same line within about 2.5 seconds: the later one silently replaced the earlier one's words. Local `sync.push` never compared the version a change was based on.

## What changed

- `lib/local/functions/sync.ts` answers as the server does (`convex/lib/syncEngine.ts`): changed words are a `conflict`, a move or a fold goes in beside them. The same for titles, for deleting a line someone wrote in, and for writing in a deleted one. The note shows both versions, as with an account.
- A change that came from another device still goes the way of plan §2.3: the newer edit wins and the other is kept in version history with a notice (`LocalStore.keepsOverwritten`).
- Nothing on disk changed.

## Checked

- `tests/parity/scenarios/blocks.ts`: four scenarios now run on both backends. They failed before.
- `test/local-two-windows.test.ts`: the conflicts, and hundreds of random fast changes in one window that never make one.
- `e2e/local-two-windows.spec.ts` in Chromium and WebKit.

## Left

- Try it in the Mac app itself, with a floating note.
