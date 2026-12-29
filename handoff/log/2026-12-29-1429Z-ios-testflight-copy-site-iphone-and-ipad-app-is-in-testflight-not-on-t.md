# Site: iPhone and iPad app is in TestFlight, not on the App Store

- Date: 2026-12-29 14:29 UTC
- Area: web
- Branch: claude/ios-testflight-copy

The owner confirmed on 2026-12-29 that Folevi for iPhone and iPad is still in TestFlight, while the site said it was
on the App Store and linked to an App Store search that finds nothing.

- `APP_STORE_URL` is gone. `IOS_TESTFLIGHT_NOTE` (`components/marketing/site.ts`) is the one line every page shows, and
  there is no link, because TestFlight has only the internal group.
- Changed: home, Pricing, Downloads, Apps, Mac, Windows, the comparison data, two help articles, the three sync posts
  and two iPhone posts. "Folevi is on iPhone and iPad" has a new title and a dated correction; its address is the same.
- Checked: `tsc`, `eslint`, all web Vitest tests (2,821 passed), and home, Pricing, Downloads, Apps, Mac, one blog post
  and one help article in Chromium on a local dev server: no link to apple.com and no App Store button.
- Not run: the Playwright suite (`e2e/home-editor.spec.ts` has a changed check).

Left: when the app ships, add its own App Store page as the link and take the note out. `ShellUpdateGate.tsx` (inside
the iPhone app) and `server/ConnectApps.tsx` still mention the App Store.
