# iPhone and iPad 1.9.85 uploaded to TestFlight: the keyboard can be put away

- Date: 2026-11-28 16:05 UTC
- Area: release
- Branch: claude/release-1.9.85

By the PR manager session.

The owner's words, in this session on 2026-11-28: "Yes, upload it", to "Upload iPhone and iPad 1.9.85 to TestFlight once PR 214 is in main?". I had also offered to wait about half an hour for one build with PR 215 (Templates) and PR 216 (headers); the answer was to upload, so 1.9.85 went out with the keyboard fix alone.

Why it was urgent: in 1.9.84 on iPhone the keyboard could stay up with nothing to hide it (the Home session's report from the owner). PR 214 adds Done over the keyboard, hides it on any scroll on a phone screen and on a tap on Home's empty space, and removes the empty slot the quick note's Save arrow left.

Version: 1.9.85, build 116, Small update, cut with `node scripts/version.mjs release patch --notes-file`. iPhone and iPad only. The Mac stays on 1.9.84 (115) and the web shows the new number once the version pull request lands.

PR 214 before merging, on its head `a2051608` (up to date with main): `swift build --build-tests`; screens 257, Mac 279, design 36, the 28, 20 and 16 suites. Two tests failed in the full parallel run and passed alone twice: `TabPreviewStateTests` (the known flake) and `FoliAISnapshotTests.conversation` (`foli-chat-mac-light`, 2.37% of pixels off once). CI skipped the end-to-end jobs (native files only) and passed.

TestFlight: built in the release worktree at `cf339fc7` (main merged with PR 214's head, plus the version commit; the tree equals main at PR 214's merge `74cf747e` apart from the version files, checked with `git diff`). The IPA is `com.folevi.ios` 1.9.85, build 116, 118,660,180 bytes, SHA-256 `7ef2dc46e5dd3b70f4bd3e484b82621c93c7a4a75fe74f18e96af45f1f52027e`; the hash was checked again right before the upload. `xcrun altool --upload-app --type ios`: "UPLOAD SUCCEEDED with no errors", delivery `8e277ea4-fd09-4ee0-9fe5-f284083a6399`. Internal testing only. Tag `v1.9.85` at `cf339fc7`, local only.

Not checked: Apple's processing, the build showing for the "Folevi team" group, and the fix on a real phone (the Home session checked it on an iPhone 17e Simulator, dark and light).

CI flakes seen on 2026-11-28, each passing on one re-run or alone: the vitest teardown error in `tests/convex/backend.test.ts` (PR 205), `e2ee-approve.spec.ts:8` and `vault-team.spec.ts:44` (PR 210), `apps/web/test/spellcheck-scan.test.ts` timing out at 5 s (PR 213), and natively `TabPreviewStateTests`, `FoliAISnapshotTests.conversation` and `FoliAISnapshotTests.streamsIntoTheChat` under load.
