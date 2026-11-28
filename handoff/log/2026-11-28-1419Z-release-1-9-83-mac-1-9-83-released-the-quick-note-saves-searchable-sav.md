# Mac 1.9.83 released: the quick note saves, searchable Saves to

- Date: 2026-11-28 14:19 UTC
- Area: release
- Branch: claude/release-1.9.83

By the PR manager session.

The owner's words, in this session on 2026-11-28: "Yes, release Mac", to "Publish Mac 1.9.83 with the Save fix now?". The web app session had relayed "release Mac" from its own session first; that relay was used only to prepare the build.

Version: 1.9.83, build 114, Small update, cut with `node scripts/version.mjs release patch --notes-file`. Mac only. iPhone and iPad stay on 1.9.82 (113).

What the build is: `5df577bb`, PR 208's head `9cba543a` plus the version commit. Its tree equals main at PR 208's merge (`d006c43d`) apart from the version files. It does not have PR 209 (server package wording, not in the Mac app) or PR 210 (Home fixes, still in CI when this was published).

Checks before publishing, on `9cba543a`: `swift build --build-tests` and `swift test`, every suite passed (257 screen, 278 Mac, 36 design, 28, 20, 16 menu bar note). On `5df577bb`: `release.mjs --out <scratch> --universal` dry run passed.

Publish, first run: the app and the DMG were notarized (Accepted) and stapled, then Sparkle's `generate_appcast` stopped making progress for 32 minutes at 0% CPU. A `sample` showed a deadlock inside the tool: the main thread waiting in `objc_sync_enter`, a worker waiting on a dispatch group. Nothing had been uploaded and the live feed still said 1.9.82. I stopped the tool, which ended the run, and ran `publish.mjs` again from the start with a watchdog that stops the tool after eight minutes. The second run finished normally: both notarizations Accepted, both stapled, "Wrote 1 new update". If the tool stalls again, check it with `sample <pid>` and run the publish again; the 1.9.81 and 1.9.82 publishes the same day did not stall.

After it: hosted `mac/Folevi-1.9.83.dmg` and `mac/Folevi.dmg` match the local DMG (119,839,242 bytes, SHA-256 `ce472d52461651840cf0a650c8469d883e388e6c289369f0b3174de93160d517`); hosted `mac/Folevi-1.9.83.zip` matches the local ZIP and the copy in release-archive (110,360,202 bytes, SHA-256 `5d44e3d2570d5502e24d7a863b882773220ee2f1225d14f64e04bca8f0d346af`); stapler validate and spctl say Notarized Developer ID, Abu Mohammad Faisal (7K32QQ2FX8), for the DMG and the app; the app is 1.9.83 (114), x86_64 and arm64; the feed has six items, the first 1.9.83 (114) with deltas from 113, 112 and 111, each returning 200; two ranged requests for the first 100 bytes of `Folevi.dmg` return 206 with 100 bytes and the full download is the full length. Tag `v1.9.83` at `5df577bb`, local only.

Not done by anyone: the published build opened on a Mac; a Sparkle update from 1.9.82; the Save fix with a signed-in cloud place, which is the case the owner hit (the web app session measured a first save with a 9 MB screenshot at 1.6 s in the Dev app); the app-hosted `FoleviTests`.
