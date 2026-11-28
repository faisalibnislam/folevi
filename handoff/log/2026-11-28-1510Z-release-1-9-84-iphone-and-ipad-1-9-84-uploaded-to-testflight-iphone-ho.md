# iPhone and iPad 1.9.84 uploaded to TestFlight: iPhone Home tidied, Foli DNA fits phones

- Date: 2026-11-28 15:10 UTC
- Area: release
- Branch: claude/release-1.9.84

By the PR manager session.

The owner's words, in this session on 2026-11-28: "Release it when ready". They came while PR 210 (the Home session's iPhone Home fixes and the Foli DNA card) was in CI with two end-to-end shards being re-run. My reading, not the owner's words: "it" is that work, released where it was reported, which is the iPhone. So iPhone and iPad went to TestFlight and the Mac was not published. I told the owner this reading and offered a Mac 1.9.84.

Version: 1.9.84, build 115, Small update, cut with `node scripts/version.mjs release patch --notes-file`. For the web (already deployed with PR 210) and for iPhone and iPad. The Mac stays on 1.9.83 (114).

PR 210 before merging: one Mac test failed on its first head (`HoverGuardTests.plainButtonsHover`, the new iPhone send button had no hover style); its session fixed it in `51876b7a`. On that commit merged with main: `swift build --build-tests`, Mac 279, design 36, menu bar note 16, the 28 and 20 suites passed; screens 256 of 257 in the full run, where `FoliAISnapshotTests.streamsIntoTheChat` missed its frame-time limit while a Mac release build was running on the same machine, and passed alone. In CI two end-to-end shards failed once (`e2ee-approve.spec.ts:8` and `vault-team.spec.ts:44`, each waiting 60 s for a screen that did not appear) and passed on the re-run; PR 210's only web change is `HomeBlocks.tsx`.

TestFlight: built in the release worktree at `efe74cfe` (main merged with PR 210's head, plus the version commit; the tree equals main at PR 210's merge `760047cd` apart from the version files, checked with `git diff` before uploading) with `node scripts/release.mjs --no-upload` in `apps/ios`. The IPA is `com.folevi.ios` 1.9.84, build 115, 118,643,357 bytes, SHA-256 `2943b9995f5c35c4aeae62aa1d0ce7efa53f7a21b8c069920b096be484493942`. Uploaded with `xcrun altool --upload-app --type ios`: "UPLOAD SUCCEEDED with no errors", delivery `d9ecb347-5077-4d2d-8cee-8c508d040e08`. Internal testing only; nothing was submitted for review. Tag `v1.9.84` at `efe74cfe`, local only.

Not checked: Apple's processing, the build showing for the "Folevi team" group, and the app on a device. The Home session checked the Foli DNA card in offscreen pictures at 320, 375 and 430 pt and on the web.
