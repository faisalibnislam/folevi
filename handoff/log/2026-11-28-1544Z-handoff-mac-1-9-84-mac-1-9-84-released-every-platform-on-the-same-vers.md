# Mac 1.9.84 released: every platform on the same version

- Date: 2026-11-28 15:44 UTC
- Area: release
- Branch: claude/handoff-mac-1.9.84

By the PR manager session.

The owner's words, in this session on 2026-11-28: "release Mac 1.9.84". It followed my note that the Mac had not been published with 1.9.84 and stayed on 1.9.83.

Version: 1.9.84, build 115, already cut in PR 212 (`031637a7`). Nothing was bumped for this.

What the build is: the release branch's head in the release worktree, whose tree is main's at `031637a7` (`git diff` against `origin/main` listed no file before the run). Over Mac 1.9.83 it adds PR 210: the Foli DNA card's layout on Home (the iPhone-only Home changes do not show on a Mac) and PR 209's server package wording, which is not in the Mac app.

Checks before publishing: the native suites on PR 210's head merged with main (Mac 279, design 36, menu bar note 16, the 28 and 20 suites, screens 257 with one frame-time test passing alone). No separate `release.mjs` dry run this time; `publish.mjs` runs the same universal build and the same checks and stops before notarizing if one fails.

Publish (`apps/mac/scripts/publish.mjs`, with a watchdog that stops `generate_appcast` after eight minutes; it was not needed): notarization Accepted for the app and the DMG, both stapled, "Wrote 1 new update". After it: hosted `mac/Folevi-1.9.84.dmg` and `mac/Folevi.dmg` match the local DMG (119,351,022 bytes, SHA-256 `21b59fee02411166553cc638cf6019af68a35c98979d356803839852d0018dbe`); hosted `mac/Folevi-1.9.84.zip` matches the local ZIP and the copy in release-archive (110,363,393 bytes, SHA-256 `b4025293a8d624491ecf0f612fb160e06c414c02db53c9712d093acc0f20b756`); stapler validate and spctl say Notarized Developer ID, Abu Mohammad Faisal (7K32QQ2FX8), for the DMG and the app; the app is 1.9.84 (115), x86_64 and arm64; the feed has six items, the first 1.9.84 (115) with deltas from 114, 113 and 112, each returning 200; two ranged requests for the first 100 bytes of `Folevi.dmg` return 206 with 100 bytes and the full download is the full length. Tag `v1.9.84` is at `efe74cfe`, local only.

Not done by anyone: the published build opened on a Mac; a Sparkle update from 1.9.83; the quick note Save fix (1.9.83) with a signed-in cloud place; the app-hosted `FoleviTests`.
