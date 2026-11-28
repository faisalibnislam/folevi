# Home: Foli DNA card fits phone widths (web and native), and the iPhone Home's top tidied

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

Also on the iPhone Home (native, the owner's screenshots of 28 November 2026):
- No "Search in <place>" field under the title (`RebuildHome.swift`): the floating bar's Search is the way in. The web
  desktop Home never had one.
- Customize is a small pencil right after the large title (`PhoneScreenOptions.titleAction`, drawn with iOS 26's
  `.largeTitle` toolbar placement in the title's own font; a check while customizing), named "Customize Home".
  Done and Reset still show over the greeting in Customize mode. The Mac keeps Customize in its top line.
- The date sits 2 pt over the greeting, as its eyebrow (it was 20 pt plus a 36 pt row).
- Catch me up has a round arrow at its right (white in dark, black in light), hidden from VoiceOver; the card stays
  the button.
- The capture field's Save is a round up arrow (white in dark, black in light) that shows only once there's text,
  with a spring in (a fade with Reduce Motion); its place is kept so Saves to and the tools don't move; 44 pt tap
  target; "Save note"; Cmd+Return still saves. The Mac keeps its Save button.

Also checked: the iPhone app built for the Simulator and run headlessly on an iPhone 17e (a fresh "This device only"
library, driven through `scripts/simulator.mjs eval`, screenshots with `simctl io`), dark and light: the pencil sits
after "Home", there's no search field, the date sits close over the greeting, Catch me up shows its arrow, and the
empty composer shows no send button. `swift build --build-tests` and `swift test` pass.

Left: not seen live: the send button appearing as you type (the Simulator's tap needed an approval nobody was there
to give), Customize mode from the pencil, and a phone Foli DNA card with links (the fresh library has none; the
offscreen pictures cover it).
