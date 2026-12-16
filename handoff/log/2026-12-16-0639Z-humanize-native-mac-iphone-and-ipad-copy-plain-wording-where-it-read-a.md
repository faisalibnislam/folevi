# Mac, iPhone and iPad copy: plain wording where it read as AI-written

- Date: 2026-12-16 06:39 UTC
- Area: mac
- Branch: claude/humanize-native

Copy pass on user-visible text in the shared native screens (apps/native-kit), the Mac app (apps/mac) and the iOS app target (apps/ios). Only lines that read as machine-written changed: the "designed, not inverted" dark mode line, "starts quietly", "rest here ... never lost", "Nicely done.", the "Meet Foli AI" heading (now "Foli AI"), and every "we", "us" and "our" in app text (sign-up, password reset, email confirmation, onboarding, crash reports switch, import help, full-encryption alert). Onboarding now calls Folevi a digital workspace. Wording matches the web app pass where native copies a web screen. Two tests that assert exact strings were updated to the new text. At the owner's request, visible British spellings became US ones (colour to color, cancelled to canceled, learnt to learned, misspelt to misspelled), matching the web pass; keys, identifiers and raw values such as "cancelled" and "learnt" are unchanged.

Checked: swift build --build-tests and swift test in apps/native-kit. Timing-based tests (FrameModelTests timeouts, list and card scroll p95, TabPreviewState) failed under load from parallel builds and passed when rerun alone. noSystemTooltipsInTheMacApp fails on origin/main too and was left alone. One snapshot showed the new text and was re-recorded: FoleviMacTests/__Snapshots__/dna-note-mac-light.png ("Color by kind"); it was checked by eye and the suite passes. The Mac and iOS app files touched only change string literals (swiftc -parse clean); the Mac app itself was not built here because its XcodeGen project needs the web shell build first.

Left: the strings reach people with the next Mac release and TestFlight build. Generated note theme names in FoleviDesign/Generated/Tokens.swift ("Watercolour marsh", "Grey sand", "Grey fibre") come from the web token generator and change when the web source does. Sample note titles in fixtures ("spring catalogue") were left as content.
