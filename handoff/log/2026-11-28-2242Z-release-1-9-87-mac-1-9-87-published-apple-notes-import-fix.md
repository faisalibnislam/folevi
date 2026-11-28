# Mac 1.9.87 published: Apple Notes import fix

- Date: 2026-11-28 22:42 UTC
- Area: release
- Branch: claude/release-1.9.87

Mac 1.9.87 (118) is published: the Apple Notes import fix (PR 220). The owner said "Publish 1.9.87 now" in the PR manager session, to "Which Mac release do you want: publish 1.9.87 now, or wait for PR 223?".

What it is built from: `3aca4812` on `claude/release-1.9.87`, which is main at PR 222's merge (`18c8d825`) plus the version files. PR 223 (the native performance pass) merged as `0dd4c812` while the publish was running and is not in this build. This branch has main merged in after the publish, so the version PR carries no source change.

What was checked:
- Before the approval: `node apps/mac/scripts/release.mjs --universal` as a dry run of the same commit, all checks ok.
- `node apps/mac/scripts/publish.mjs` under the `generate_appcast` watchdog: exit 0, notarization Accepted for the app and the DMG, both stapled. The watchdog did not fire.
- Hosted `mac/Folevi-1.9.87.dmg` and `mac/Folevi.dmg`: SHA-256 `388aabe52053427eb23e8db3e644c92f31bb9e5799ed574732537f10c433cbe4`, the local DMG's (119,417,574 bytes). Hosted `mac/Folevi-1.9.87.zip`: `a9734806bf991eb95c3969c8c6aad540d85c778fe635baf36a6ec68830c78055`, the local ZIP's (110,463,077 bytes).
- Feed: first item 1.9.87 (118), deltas from 115, 114 and 113, each 200. Two ranged requests returned 206.
- `xcrun stapler validate` and `spctl` on the DMG and the app: Notarized Developer ID, Abu Mohammad Faisal (7K32QQ2FX8). App reads 1.9.87 (118), x86_64 and arm64.

Not checked by anyone: the published build opened on a Mac, a Sparkle update from 1.9.84 to it, and an Apple Notes import in a release build (PR 220 was tested headless only, never against a real Notes library).

What is left:
- PR 223 is on main and in no release. The next Mac and TestFlight release (1.9.88, build above 118) would carry it; it needs the owner's word in the PR manager session. The Folevi Main session reports a runtime test of the menu bar note on a Debug build of `0dd4c812` with 19 checks passing; the PR manager did not rerun it.
- iPhone and iPad stay on 1.9.86 on TestFlight.
- Tag `v1.9.87` is local only, at `3aca4812`.
