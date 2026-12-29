# Float this note works in Chrome again

- Date: 2026-12-29 17:31 UTC
- Area: web
- Branch: claude/float-note-frame

On the website, "Float this note" opened Chrome's small window with a sad-face page in it. The note is a frame of
`/float/<id>` inside that window, and the site's headers (`frame-ancestors 'none'`, `X-Frame-Options: DENY`) told the
browser to refuse every frame. It dates from when the feature shipped: `float-note.spec.ts` runs on the shell's dev
server, which sends no security headers, and opens `/float/<id>` directly.

- `apps/web/src/proxy.ts` (`mayFrameItself`) and `apps/web/next.config.ts`: `/float/<id>` may be framed by Folevi
  itself, as `/place-sync` already was. Other sites still can't frame it, and every other app page still refuses frames.
- `apps/web/test/framed-pages.test.ts`: which pages may be framed, through the proxy and next.config.
- `apps/web/e2e/float-note-window.spec.ts`: floats a note in Chrome's real window, types there and sees it in the main
  window. It failed before the fix and passes on a production build with a throwaway local backend.

Checked: website tests (2,833 passed, 1 skipped), types, lint (0 errors), `production.spec.ts`. Left: try it on the
live site once this is merged. Safari and Firefox still don't offer the menu item (they have no such window).
