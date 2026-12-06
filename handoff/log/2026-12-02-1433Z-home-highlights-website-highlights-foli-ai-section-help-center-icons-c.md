# Website: highlights, Foli AI section, Help Center icons, compare logos, security and blog pictures, no clipped shadows

- Date: 2026-12-02 14:33 UTC
- Area: web
- Branch: claude/home-highlights

The owner's requests from the browser pane (2026-12-02), all on the marketing site:

- Home "What's new" is now **Highlights** (`home/Highlights.tsx`): six drawn pictures of the app on cover-art stages
  (split view, free apps with iCloud Drive/Dropbox/Google Drive, Vault, Folevi Server, publish, databases).
- Home **Foli AI** (`home/AiSection.tsx`): Ask, Edit, Flowchart and Catch me up demos in a subgrid (rows end level),
  then own key, on-device and the off switch, and the Free plan's credits from `MONTHLY_CREDITS`.
- **Features**: the Template gallery and Help Center cards are gone; an odd last group spans the row, so the grid
  never ends on a gap.
- **Help Center**: an icon for every section and article (`help/icons.tsx`), on the index, side nav, previous/next and
  search results; the sync places use their own marks.
- **Compare**: the competitors' own logos on the hub cards, the table headers and each page
  (`CompetitorLogos.tsx`, sources in its header comment; Bear, Joplin and Apple Notes are mark plus name).
- **Security**: a drawn screenshot on every card (`security/pictures.tsx`). `VaultPicture` and `LockPicture` in
  `features/NewPictures.tsx` now render those accurate drawings (the old ones showed labels the app doesn't have),
  and the home Vault drawing lost an invented "End-to-end encrypted" badge.
- **Blog**: every post has a thumbnail and animated drawn screenshots (`blog/pictures.tsx`, `blog/Play.tsx`,
  `blog/blog.css`); thumbnails use `ScaledPreview`'s new `contain` mode so tall pictures never crop.
- **Nothing cut off**: picture stages with 20 to 24 px of padding clipped the pictures' floating shadow (about 30 px
  below). Stages on Home, the Foli AI page, the Mac page and the blog now leave room.

Checked: tsc (source), eslint (warnings only), all 2548 web unit tests; in the browser at desktop: Home highlights and
Foli AI, Features, Help Center, Compare, Blog index; a script found no shadow or outline clipped by an overflow
container on Home, Features, Foli AI, Pricing, Help Center, Security, Compare and a blog post, and no blog thumbnail
crops its picture. Not checked: every blog post one by one, reduced motion on the new animations, and 375 px on Home
after the last changes.

## Second round (same day)

- **Features page**: the Template gallery and Help Center cards are gone (templates and version history moved into
  the organizing group); an odd last card in a group spans the row (`GroupCard wide`), and shorter covers fill their
  card so no column looks half empty. The 18 feature summaries are one line each.
- **Hero**: the device showcase moved up to overlap the hero picture (`.mk-hero-overlap` in `marketing.css`); the
  showcase tabs run edge to edge on one line; the phone's status bar is the time only (no Dynamic Island).
- **Cut-off text**: a Playwright audit of every sitemap page at 1440 and 390 px (clipped, ellipsis or clamped text)
  now finds nothing. Text wraps instead of truncating in the pictures; a few small labels drop at phone width; some
  windows got taller. Real bug found on the way: `NOTE_CARD_ASPECT` was exported from the client-only
  `DocumentCard.tsx`, so the server-rendered `FolderCardArt` got a client reference and its note cards were 3 px
  tall. It now lives in `lib/cardLook.ts`.
- **Caching (SEO audit)**: every marketing page answered `private, no-store` because the root `app/not-found.tsx`
  called `headers()` to pick the host, and the root 404 is part of every page's tree, so Next rendered the whole
  site per request. The host-aware 404 moved to `app/(app)/[...path]/not-found.tsx` (the catch-all already renders
  per request); the root 404 is the app's static one (`components/app/AppNotFound.tsx`), used only by notFound()
  in app-host pages (admin, join, sign-in flows). A local production build shows the marketing pages static (○)
  with `s-maxage`, unknown addresses get the site's 404 on folevi.com and the app's on app.folevi.com, both 404.
  Don't call request APIs (headers, cookies) in app/layout.tsx or app/not-found.tsx again.

Checked: tsc, all 2548 web unit tests, the production build and 404s above. Not checked: Vercel's CDN hit rate after
deploy (look for `x-vercel-cache: HIT` on a second request to /features).
