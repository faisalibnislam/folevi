# Marketing overhaul: type scale, Help Center, features, Foli AI, pricing, downloads, compare, 20 blog posts

- Date: 2026-12-02 05:54 UTC
- Area: web
- Branch: claude/marketing-overhaul

The owner asked for a full pass on folevi.com (2026-12-02). What changed:

- Type scale: ten roles in `components/marketing/marketing.css` (`.mk-text-display/h1/h2/h3/h4/lead/body/small/caption/label`,
  `.mk-prose` at 17 px for articles, `.mk-ui-11/12/13` inside drawn app pictures). Page text uses only these; drawn
  replicas keep the app's own sizes. `test/type-scale.test.ts` guards it.
- Sync marks: real iCloud Drive, Dropbox and Google Drive logos (`components/marketing/SyncMarks.tsx`, Simple Icons,
  CC0) on Home, Features, Pricing, Apps, Mac, Compare and the Help Center.
- Docs is the Help Center at `/help-center` (41 articles, 13 sections, search, drawn UI figures). `/docs` and
  `/docs/:slug` redirect permanently. `robots.ts` now blocks `/help` exactly (`/help$`, `/help/`) and `proxy.ts`
  matches `help(?:\/|$)`, so `/help-center` is crawlable and stays on the marketing host.
- Home leads with the free Mac, iPhone and iPad apps synced through your own drive; the pricing card is light (the
  owner: no dark mode on marketing pages, and the site already ignores the device's dark setting).
- Features: grouped index, 14 new pages (Vault, split view and tabs, publish, live collaboration, study mode,
  connected apps, presentations, recurring tasks, iPhone and iPad, rich blocks, email and clipper, app lock,
  transcription), wrong facts fixed (week view, 5-character link passwords, opt-in indexing).
- Foli AI page rebuilt around demos, then privacy and control, then credits.
- Pricing opens on Monthly; Yearly shows "Save 17%" computed from `PRICES`. Downloads: every available download is a
  black primary button. Security lists Vault, encrypted links, app lock, crash reports, Folevi Server, and Fly.io and
  Cloudflare as subprocessors (owner approved; privacy page updated to match). Changelog page now runs to 1.9.91.
- Compare: Notion, Obsidian, Apple Notes, Evernote, Bear, Craft, Anytype, Joplin, every competitor fact sourced and
  dated 2026-12-02. The old redirects for the four returning comparisons were removed.
- Blog: 20 new posts (posts now live in `components/marketing/blog/*.tsx`), six old posts corrected.
- `convex/lib/plans.ts` `AVAILABILITY` no longer lists the paused platforms. The web app needs an account (only the
  native apps have the no-account mode), and the copy now says so everywhere.

Checked: `tsc`, eslint (warnings only), all 2548 web unit tests; a crawl of all 157 sitemap pages on a local dev
server (titles, descriptions, one H1, canonical, JSON-LD, alt text, no broken internal links); 375 px with no sideways
scroll on the main pages; screenshots of home, pricing, downloads, features and a Help Center article.

Left: not checked in a production build or on Vercel preview. Evernote and Anytype prices came from search-engine
copies of their official pages (their pages blocked direct reads). `features/WritingPictures.tsx` still draws two
server sign-in labels the app doesn't use ("Enter an address", "On this network").
