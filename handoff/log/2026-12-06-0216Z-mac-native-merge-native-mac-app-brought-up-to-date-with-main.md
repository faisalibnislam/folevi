# Native Mac app brought up to date with main

- Date: 2026-12-06 02:16 UTC
- Area: mac
- Branch: claude/mac-native-merge

Folevi Main handed over the local branch `mac/merge-native-app` (b7499548, the native macOS 26 frame merged into
`apps/mac`, and 20a5af59, review fixes); the owner said "Yes, hand it over" in that session. The PR manager branched
`claude/mac-native-merge` from 20a5af59 and merged main (60 commits behind). Two conflicts:

- `apps/mac/Folevi/App/AppDelegate.swift`, `applicationWillFinishLaunching`: main's `FoleviCrashReporter.start(...)` first
  (so a crash during launch is caught), then the branch's `URLCache.shared` line.
- `handoff/state/mac.md`: main's version, with the branch's native frame, unchanged-identity and performance bullets on top,
  and the owner's smoke test moved to "before the next Mac release".

Checked: `node apps/mac/scripts/build.mjs --test` on the merged tree: 203 tests ran, 5 `ServerFlowTests` skipped (no local
server), 0 failures. The branch touches no `apps/native-kit` file, so `swift test` there was not rerun.

Left: no release build, notarization or hands-on UI check. The next Mac release ships the native frame, so the owner's
smoke test of `Folevi Dev.app` comes first (see `handoff/state/mac.md`).
