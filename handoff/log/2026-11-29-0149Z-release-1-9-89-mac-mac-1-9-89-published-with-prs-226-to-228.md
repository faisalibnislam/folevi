# Mac 1.9.89 published with PRs 226 to 228

- Date: 2026-11-29 01:49 UTC
- Area: release
- Branch: claude/release-1.9.89-mac

The owner said "Yes, release Mac" in the PR manager session, to "Release Mac 1.9.89 with PRs 226 to 228?".

- Published with `node apps/mac/scripts/publish.mjs` from `4a7c5d03` on `claude/release-1.9.89` (the 1.9.89 version commit `2536ecb2` plus the TestFlight handoff commit; the app is the same as main at `708dc47c` plus the version files). No separate dry run: `publish.mjs` runs the same build and checks before it notarizes. `generate_appcast` did not stall. (My watchdog loop did nothing: macOS `ps` has no `etimes` keyword, so use `etime` or a timer next time.)
- Checked: hosted `Folevi-1.9.89.dmg` and `Folevi.dmg` match the local DMG (120,180,325 bytes, SHA-256 `04fb1f78…d5d3a797`); hosted `Folevi-1.9.89.zip` matches the local ZIP (110,862,634 bytes, SHA-256 `75593dbd…9273e6206a`). The feed's first item is 1.9.89 (120); the ZIP and the deltas from 119, 118 and 115 each return 200, and a ranged request returns 206. `stapler validate` passes; spctl says Notarized Developer ID, Abu Mohammad Faisal (7K32QQ2FX8); the app is 1.9.89, x86_64 and arm64.
- Not checked: nobody has opened the published build, updated an installed copy through Sparkle, or tried PRs 226 to 228 in it.
