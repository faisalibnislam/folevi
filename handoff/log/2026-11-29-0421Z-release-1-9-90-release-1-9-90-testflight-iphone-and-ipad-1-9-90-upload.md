# Release 1.9.90 TestFlight: iPhone and iPad 1.9.90 uploaded

- Date: 2026-11-29 04:21 UTC
- Area: release
- Branch: claude/release-1.9.90

iPhone and iPad 1.9.90 (121) is uploaded to App Store Connect for TestFlight, delivery `c99052e7-e5f4-4a25-8eef-b59d3e5ec8f2` ("UPLOAD SUCCEEDED with no errors").

- The owner wrote "release TestFlight with 232" in the Folevi Main session; that only let me build. The owner then said "Yes, upload it" in the PR manager session, to "Upload iPhone and iPad 1.9.90 to TestFlight?".
- Built from `8c5da424` on `claude/release-1.9.90` (main at `eaea126a` plus the 1.9.90 version files and the Mac handoff, the PR 233 head) with `pnpm install --frozen-lockfile` at the root, then `node scripts/release.mjs --no-upload` in `apps/ios`, then `xcrun altool --upload-app`. IPA `com.folevi.ios` 1.9.90 (121), 119,127,564 bytes, SHA-256 `e7d873c0ebfa9f457fb46ef794f9a660db3f7ad00647456ff1db9128f8e5f46b`.
- Content: the same app as 1.9.89. The only code since `708dc47c` is PR 232's `ScreenshotService.swift` in `FoleviMenuBarNote`, which the iOS app doesn't link (no reference in `apps/ios/ios/App/App.xcodeproj/project.pbxproj`); the rest is version numbers and handoff text. It brings TestFlight to the same version as the Mac.

Not checked: Apple's processing, and nobody has installed it.
