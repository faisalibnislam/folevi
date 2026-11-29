# Home's Foli DNA card is a live mini Foli DNA map of the week (web, Mac, iPhone, iPad)

- Date: 2026-11-29 00:01 UTC
- Area: web
- Branch: claude/home-dna-interactive

The owner, 2026-11-29: Home's "Foli DNA · this week" was static (a hub chip and named chips around it); make it interactive like the Foli DNA page, still "this week", on every platform. Their answers: a mini Foli DNA map (dots shaped by kind, sized by links, group washes, the big map's lines); hover (a tap on iPhone and iPad) lights a note, its links and its name and dims the rest; a click (a second tap) opens it; no dragging, panning or zooming, so Home scrolls over it; the notes made, edited or linked in the last 7 days plus what they link to, at most about 40 dots; a quiet week shows the most linked notes with "No new links this week: your most linked notes".

What changed:
- Web: `lib/graph/week.ts` `dnaWeek` picks the dots (the week's notes by connections first, then their neighbours, cap 40; a quiet week: the top quarter of the cap by links and their neighbours). `HomeBlocks.tsx` `DnaWeek` draws it with Foli DNA's own `GraphCanvas` (compact, plus the new `still` mode) and the clusters from `lib/graph/analysis.ts`. `still`: no wheel zoom (the page scrolls), no pan, pinch, drag or zoom keys, `touch-pan-y`; a tap lights then opens. In compact maps the hovered dot's name now shows (it used to wait for the tip card, which compact maps don't have). The line under the map says the week's new links, or "No new links this week: the notes you worked on and what they link to" when notes changed but no links were made.
- Native (`FoleviScreens/Home/HomeDnaWeekMap.swift`): `HomeDnaWeek` is the same rule, laid out once by a Swift port of the web's force layout (`DnaLayout`, same seed, forces and steps), washes from the engine's clusters. `DnaStyle` holds Foli DNA's radius, shapes, kind colours and wash maths, and the Mac's `GraphMath` now calls it, so the Mac page and Home draw alike. `HomeDnaMap` draws in one `Canvas`; hover with `onContinuousHover`, taps with `SpatialTapGesture` (iOS: first tap lights). The `folderColor` argument is gone (dots take kind colours like the big map).

Checked:
- Web: `tsc --noEmit`, eslint on the changed files, the full vitest suite (295 files, 2533 tests). New `test/home-dna-week.test.tsx`: the week's notes and neighbours, the cap, the quiet week, the 7-day edge, the line, the card's map and shapes, a wheel not taken, hover lighting and dimming, click opens, tap lights then opens, the empty state.
- Native: `swift build --build-tests`; Home, Foli DNA and snapshot suites (`HomeDashboardTests` with three rewritten or new week tests, `DnaSnapshotTests`, Home's tab picture); the card drawn at 296, 351, 406 and 560 pt in light and dark (`FOLEVI_HOME_OUT`) and looked at. iPhone `PhoneHomeSnapshotTests` on the iPhone 17e simulator: `phone-home-mid` (the one with the card) re-recorded in light and dark.
- Running iOS tests needed `FoleviMenuBarNote` taken out of `Package.swift` for the run only (it's Mac only and breaks the package's iOS build on main); not committed.

Not checked:
- Not looked at in a browser or in the running Mac or iPhone app, nor on a device.
- `phone-home`, `phone-home-end` and `phone-home-vault` iPhone snapshots already fail on main (they don't show the card); left alone.
- Windows and Linux are paused (2026-11-28); nothing recorded in DESKTOP_PARITY.
