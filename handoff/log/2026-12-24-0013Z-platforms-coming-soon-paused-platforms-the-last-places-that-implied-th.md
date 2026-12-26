# Paused platforms: the last places that implied they were available

- Date: 2026-12-24 00:13 UTC
- Area: web
- Branch: claude/platforms-coming-soon

The owner said on 2026-12-24 that only the web, Mac, iPhone and iPad are supported, and nothing may say or imply that Android, Windows, Linux or Folevi Server is available. Most of the site already said so. These places didn't:

- Terms: the agreement listed the Windows and Linux apps. It now says "the website, the web app and the Folevi apps". Dated December 24, 2026.
- Privacy and Security: Fly.io and Cloudflare are listed for Folevi Server, "which is coming soon". The Security section "Host it yourself" is now "Folevi Server", and its picture's label says it's a preview.
- /apps: the Folevi Server card no longer opens with "Or run Folevi on your own NAS".
- Help Center, sign-in problems: the advice about connecting to your own server is gone.
- Default page title (`app/layout.tsx`): "for Mac, iPhone, iPad and the web" replaces "for every device".
- Settings, Save from anywhere: the Android line now says to add the web app to the home screen from a browser.
- The welcome note's shortcut line says "In a browser on Windows, Linux or Android". Existing welcome notes keep the old line.
- README: Folevi Server is listed with the paused products.

New test: `apps/web/test/paused-platforms-public.test.tsx` renders every marketing page with its metadata and structured data. It fails when a page links to a paused product's download, lists a paused platform in structured data, or names a paused product without saying it's coming soon. The changelog is only checked for links.

Checked:
- web: tsc and ESLint (changed files) clean. The full vitest run had 2,639 passes and one failure, `editor-ios-return.test.ts`, which this change doesn't touch; it passed three times when run alone.
- editor-schema: vitest passed. The Convex onboarding and parity tests passed.
- The new test failed on each of five deliberate regressions.
- No Swift changed, so no Swift build. The pages weren't opened in a browser.

Left as they were: old changelog entries, facts about other apps on the compare pages, the web app on Android browsers, Folevi Server's own screens, and the unlinked server blog posts and help articles (their URLs redirect to /server).

Left for the owner:
- `folevi.com/download/server/latest.json` is still public (checked 2026-12-24), though no page links to it. The main Windows, Linux (.deb) and Android download links return 404.
- The terms and privacy wording changed, so read both before this ships.
