# Native Mac merge review fixes: tabular digits, bridge body budget, unoptimized Debug

- Date: 2026-12-06 02:09 UTC
- Area: mac
- Branch: mac/merge-native-app

Fixes from the owner's review of the native Mac merge (same branch, before it goes to `main`).

- **Digits keep their width:** `EonFonts` swaps the system fonts for Instrument Sans, and `monospacedDigitSystemFont` was coming back as plain Instrument Sans, so counts and timers shifted as numbers changed. It now returns Instrument Sans with tabular figures (`EonFonts.nsSansTabular`).
- **Large bridge calls:** `BridgeBodies` held at most 32 MB in all while one body may be 64 MB, so a big attachment pushed out other waiting bodies and those calls failed (`missingBody`). The budget is 96 MB now. Its comment had the wrong numbers; fixed. The empty `AppScheme.relieveCache()` and its call in `Memory.swift` are gone.
- **Debug builds unoptimized again:** `project.yml` no longer sets `-O` for Debug (the debugger shows variables); `ENABLE_TESTABILITY` stays.
- **Demo engine:** the app target no longer links `FoleviEngineDemo` itself. `FoleviMac` depends on it in `apps/native-kit/Package.swift`, so its code still ships inside the app; taking it out needs a native-kit change.
- `docs/MAC_NATIVE_HANDOFF.md` updated (invariants 5 and 6).

Checked: `node apps/mac/scripts/build.mjs --test`, 203 tests, 5 skipped (`ServerFlowTests`, no local server), 0 failures. New tests in `EonTests`: a waiting body survives a 60 MB one; every digit of `monospacedDigitSystemFont` has the same width; the budget test now checks the oldest body goes first.

Left: the branch is 60 commits behind `main` (1.9.90 base); merging conflicts in `AppDelegate.swift` (keep `main`'s `FoleviCrashReporter.start` first, then the `URLCache` line) and `handoff/state/mac.md`. A trial merge with those resolved built and passed the same tests. No release build, notarization or hands-on UI check yet.
