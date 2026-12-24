# PR 297: outdated bullet and search checks updated, test editors closed

- Date: 2026-12-24 17:04 UTC
- Area: web
- Branch: claude/quality-pass

Merged `main` (PRs 294 and 296) into the branch and fixed the five red checks of PR 297. No app code changed.

- `editor`, `flowchart-ai` and `mindmap` specs expected "Bullet, " in a bulleted line's text. Since `b6bd0506b` those
  words are the drawn dot's alternative text, so the specs now read the line's own text, and `spokenBullets()` in
  `e2e/helpers.ts` checks what a screen reader is given.
- `search-in-files` pressed Ctrl+K in the stand-in iPad app. On Apple's systems only ⌘K opens search now (Ctrl+K edits
  text), so on Linux nothing opened. That test presses ⌘K.
- `phone-writing-bar.test.ts` left its editors open; one's timer fired after the page was gone and failed the whole web
  run although every test had passed. It and `editor-ios-input.test.ts` close theirs after each test.

Checked: those four specs plus `editor-keyboard`, `import-export` and `mcp-connect` against a production build and a
local Convex (23 passed, 1 screenshot helper skipped); web 2,810, root 1,803 and editor-schema 549 tests; types; lint.
Left: GitHub's own run on this push.
