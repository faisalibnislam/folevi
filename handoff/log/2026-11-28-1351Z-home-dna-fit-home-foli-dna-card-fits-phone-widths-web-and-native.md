# Home: Foli DNA card fits phone widths (web and native)

- Date: 2026-11-28 13:51 UTC
- Area: web
- Branch: claude/home-dna-fit

The owner's report (28 November 2026, iPhone, dark): in Home's "Foli DNA · this week" card the "In-house Products…"
chip ran past the card's right edge, the bottom "Company Structure" chip sat on the caption, and edge chips touched the
border. The chips were centred on fixed points at 40% of the card's width, so at about 390 pt they could cross the
edge, and the bottom chip shared the map's last 40 px with the caption.

What changed, on the web (`DnaWeek` in `apps/web/src/components/views/HomeBlocks.tsx`) and natively (`HomeDnaMap` in
`apps/native-kit/Sources/FoleviScreens/Home/HomeDashboardViews.swift`, `HomeDnaWeek.ring` in `HomeDashboard.swift`):
- The linked notes sit against the map's left or right edge (12 pt in) or centred, in rows: top centre, two sides,
  the most linked note, two sides, bottom centre. A side chip is at most half the map wide less the inset, a centred
  one the map's width less both insets; a longer name ends in an ellipsis.
- The curves run from the middle chip to each chip's measured centre (web: a ResizeObserver; native: anchor
  preferences), so they meet the chips at any width.
- The caption is its own row under the map, so no chip can cover it.

Checked:
- Web, dev server, background tab: with the owner's long names on all seven chips, the card at 296, 351 and 406 px
  (320, 375 and 430 pt phones) and on desktop (556 px). No chips overlap, every chip is at least 13 px from the card's
  sides and 15 px from its top, and there are 14 px between the lowest chip and the caption.
- Native: a new offscreen picture test (`dnaCardPicturesAtPhoneWidths`, drawn when `FOLEVI_HOME_OUT` is set) at the
  same widths and 560 pt, light and dark. Looked at: everything fits.
- Web vitest 292 files / 2,510 pass; tsc and eslint clean; native `swift build --build-tests` and the full `swift test`.

Left: the iPhone app itself wasn't run in the Simulator; the native view was checked through the offscreen pictures.
