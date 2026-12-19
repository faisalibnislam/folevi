# Folevi Server paused: Coming soon on the website and in the apps

- Date: 2026-12-15 07:35 UTC
- Area: server
- Branch: claude/pause-folevi-server

The owner paused Folevi Server on 2026-12-15 ("we will only have web, mac and ios apps"). It now shows as Coming soon everywhere.

Website:
- /server is a noindex Coming soon page with links to the apps and the web app, and it's out of the sitemap.
- /downloads lists Folevi Server as one Coming soon row with no package links. The manifest fetch and `revalidate` are gone from that page.
- These pages no longer offer it or call it Early Beta: /apps, home (Highlights card, Your files list, FAQ), pricing, security, compare (chart and pages), Linux, footer, help-center and the basics article.
- The self-hosting feature page and the Help Center's Folevi Server section and articles are out of the lists. Temporary redirects in next.config.ts send their old URLs to /server.
- Kept as they were: the changelog, the blog post, the `components/marketing/server` manifest code and `help/articles/server.tsx`.

Apps:
- `SELF_HOSTING_AVAILABLE = false` and `SERVER_COMING_SOON_NOTE` are in `apps/web/src/lib/platforms.ts`, and `FoleviProduct.selfHostingAvailable` is the native-kit version.
- Folevi Cloud's sign-in form, the Mac/iPhone/iPad shell sign-in screen and the native `SignInChoices` show "Folevi Server is coming soon." where "Sign in to your own server" was. The server edition itself, the bridge handlers and /connect/approve are untouched.

Checked:
- web: tsc clean, eslint clean on the changed files, and the full vitest run passed (302 files). New tests are `server-page-paused.test.tsx` and `server-paused.test.tsx`; `downloads-page`, `whats-new-copy` and `windows-linux-pages` were updated.
- native-kit: `swift build --build-tests` passed, and `swift test --filter "ServerComingSoonTests|AccountScreens"` ran 58 tests, all passing.
- iOS: a FoleviScreens Simulator compile succeeded.
- Not run: the Mac app build and the app UI by hand.

Left for the owner:
- Whether to stop the Folevi Connect relay on Fly.io (`folevi-connect`) and the DS223 test server.
- Whether to withdraw the published server packages.
- To resume: flip the two flags and restore the site copy from this PR's diff.
