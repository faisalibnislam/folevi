# Release 1.10.93: Mac published with the native frame

- Date: 2026-12-06 03:53 UTC
- Area: release
- Branch: claude/release-1.10.93

Folevi 1.10.93 (build 125), a Big update for the Mac only: the native macOS 26 frame (PR 263, from Folevi Main's
`mac/merge-native-app`) plus DOMPurify 3.5 (PR 264). Cut from main at `ae817077` plus the version commit `b551ef68` (tag
`v1.10.93`, not pushed). The owner said "Yes, merge it" to PR 263, then "Release it" and "when done, release the mac app" in
the PR manager session. Big rather than Small because the whole Mac interface is new. iPhone and iPad stay on 1.9.93.

- PR 263 before merge: `node apps/mac/scripts/build.mjs --test` on the merged tree, 203 tests, 5 `ServerFlowTests` skipped,
  0 failures. Its audit check failed on the new DOMPurify advisory until PR 264 landed and main was merged into the branch.
- Mac: `node apps/mac/scripts/publish.mjs`. Hosted `Folevi-1.10.93.dmg` and `Folevi.dmg` match the local DMG (125,885,547
  bytes, SHA-256 `21cfc1ad5c505a4ab88dc5710a520f0a132afb610e4c1159f4e0e79b613a276a`); hosted ZIP matches (118,811,531 bytes,
  SHA-256 `7a46517b88924f239ca7ae166833a3e6ad6ca8de47cebc57dc1ff49ef10a42aa`), also in `apps/mac/release-archive/`. Feed's
  first item 1.10.93 with deltas from 124, 123 and 122: each 200, ranged 206. `stapler validate` passed; on the mounted
  DMG `codesign --verify --deep --strict` passed, spctl says Notarized Developer ID, `com.folevi.mac`, team 7K32QQ2FX8,
  x86_64 and arm64, version 1.10.93. dSYMs in Sentry (folevi-mac).

Left: nobody has opened the published build or let Sparkle update an installed 1.9.93 to it; this is the first release of
the native frame, so that check matters more than usual. The folevi.com changelog page has no 1.10.93 entry. The
external drive is 94% full (64 GB free); old `apps/mac/release-dist/` folders can go with the owner's OK.
