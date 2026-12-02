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
