# Release 1.9.93: Mac published and TestFlight uploaded

- Date: 2026-12-03 06:49 UTC
- Area: release
- Branch: claude/release-1.9.93

Folevi 1.9.93 (build 124), a Small update for the Mac and for iPhone and iPad, cut from main at `4708c107` (PR 258, the iPad
cleanup) plus the version commit `c66a2095` (tag `v1.9.93`, not pushed). The Website session relayed the owner's "release Mac
and TestFlight with 258"; the owner then said "Yes, release both" in the PR manager session.

- Before merging PR 258: `swift build --build-tests` and `swift test --no-parallel` in `apps/native-kit` on 258 merged with
  main, every suite passed (686 tests); CI green.
- TestFlight: `node scripts/release.mjs --no-upload` in `apps/ios`, then `xcrun altool --upload-app`: "UPLOAD SUCCEEDED",
  delivery `2b92286b-4b91-422e-b023-29eaf0dfb70f`. IPA 121,342,711 bytes, SHA-256
  `55a6d3af23dc6e93d124dfb1035896a33e6fa3a40f92fccfb1ffef823101dba0`. dSYMs in Sentry (folevi-ios).
- Mac: `node apps/mac/scripts/publish.mjs`. Hosted `Folevi-1.9.93.dmg` and `Folevi.dmg` match the local DMG (119,697,290
  bytes, SHA-256 `92229f2f4ab70e2e13c7e292598e28825850f5be66933ac94d68695741ce0eac`); hosted ZIP matches (112,858,956 bytes,
  SHA-256 `33cf55792994b29a280546f022cc303029f567a9a5f519efc86ba73825c4dbe8`), also in `apps/mac/release-archive/`. Feed's
  first item 1.9.93 with deltas from 123, 122 and 121: each 200, ranged 206. `stapler validate` passed; on the mounted DMG
  `codesign --verify --deep --strict` passed, spctl says Notarized Developer ID; x86_64 and arm64. dSYMs in Sentry (folevi-mac).

Left: Apple's processing of the TestFlight build is not checked, and nobody has installed either build. The folevi.com
changelog page is written by hand and has no 1.9.92 or 1.9.93 entry yet.
