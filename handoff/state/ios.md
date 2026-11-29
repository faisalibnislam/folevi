# iPhone and iPad (`apps/ios` native, `apps/mobile` Capacitor)

Keep this short and true: rewrite it when things change, and put history in `handoff/log/`.

## Current state

- The owner's decision of 2026-11-25: iPhone and iPad go native SwiftUI for everything but the note's writing area, matching today's look, iOS 26 or later (`docs/claude-context/memory/native-apps-today-ui-2026-11-25.md`). That is `apps/ios` (PR 129, merged 2026-11-26), on TestFlight as 1.7.78 (107).
- The Capacitor app (`apps/mobile`, one project for iPhone, iPad and Android) went to TestFlight as 1.7.78 (103); the native 107 has the same bundle ID and replaces it for testers. From 1.8.79 only the native app goes to TestFlight for iPhone and iPad (the release session builds it with `apps/ios/scripts/release.mjs`).
- TestFlight has **1.9.90 (121)**, uploaded 2026-11-29 by the PR manager session (delivery `c99052e7-e5f4-4a25-8eef-b59d3e5ec8f2`), the same app as 1.9.89 with a new version (PR 232, the only code since, is Mac only). Before it, 1.9.89 (120) (delivery `e99d21db-7b08-4c6f-bbb8-61e04443d0e5`): the floating hide-keyboard button and `TabBarKeeper` (PR 229), Home's live Foli DNA card (PR 228), pictures compressed to WebP before upload (PR 227). Not yet installed on a device. Before it, **1.9.88 (119)**, uploaded 2026-11-29 by the PR manager session (delivery `5c1754ea-ff36-4fa3-bb18-9f0aec543e1f`): PR 223's performance pass (device library watched by vnode sources, fewer pages and pictures in memory, smoother bars and spinners). Not yet installed on a device. Before it, **1.9.86 (117)**, uploaded 2026-11-28 by the PR manager session: Templates shows the built-in templates (PR 215), titles match Tasks, the tab bar always shows and Customize works from the top bar (PR 216), Help and Reviews fit the screen (PR 219). Before it the same day, 1.9.85 (116): the keyboard can always be put away (Done over the keyboard, a scroll, a tap on Home's empty space; PR 214). Before it the same day, 1.9.84 (115) with PR 210's iPhone Home (Customize as a pencil by the title, no search field, the date over the greeting, a Catch me up arrow, a round Save in the quick note) and the Foli DNA card that fits phone widths. Before it the same day: 1.9.82 (113) (detail in `handoff/state/release.md`): the first build with the native Home, Settings search and split "You", the sidebar, list and task changes (PR 205), and folder cards with real note cards. Lines below that say "not on TestFlight yet" for work merged before 2026-11-28 are in this build. Nobody has run it on a device.
- Home (2026-11-27, not on TestFlight yet): Tags show two lines of chips, See all opens the rest; Foli DNA is a tile in Shared with Me's place and Shared with Me is a row in the card at the end.
- The page must stay on `capacitor://localhost` or existing installs lose their data (`pnpm upgrade-test` guards it).
- Settings > Writing (spell check, prediction, US/UK English, the personal dictionary) is a native iPhone screen (`apps/native-kit/Sources/FoleviPhone/PhoneWritingSettings.swift`), saved through Settings' Convex allowlist; not in a TestFlight build yet.
- Not checked by any session: real devices, iPad landscape and Split View, QR scanning, signed-in Foli AI and the sync sheet.

## Next steps

- The owner tries the native build from TestFlight.
- Performance pass (branch `claude/native-perf`, 2026-11-28, not merged): a library on the device is watched by vnode sources with the scan backing off to 5 minutes; note page controllers are kept to the 8 most recent; bridge bodies are capped at 128 MB and 60 s. Built for the Simulator; not tried with a real library or on a device: open and close many notes, edit a device library's files from the Files app (the 5-minute scan still finds edits made in place).
- The next upload needs a build above 107 (`setBuild` in `scripts/version.mjs`; `version.mjs build` alone counts up from `version.json`); the 1.8.79 release expects 108.

Detail from before 2026-11-26 is in `handoff/archive/` (search it for this area's name); nothing there is kept up to date.
