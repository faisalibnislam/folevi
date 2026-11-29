# Release 1.9.90 Mac: Mac 1.9.90 published with PR 232

- Date: 2026-11-29 04:14 UTC
- Area: release
- Branch: claude/release-1.9.90

Mac 1.9.90 (121) is published. It adds PR 232 (merged as `eaea126a`): a window screenshot from the menu bar note takes the window on top, where before a window behind one of Folevi's own windows could light up, and the overlay looks like the macOS one (no dimming, a blue rounded highlight on the window under the pointer, a camera pointer). Only the Mac changes; TestFlight stays on 1.9.89.

- Built and published with `node apps/mac/scripts/publish.mjs` from `1f6b0f04` ("Folevi 1.9.90", tag `v1.9.90`, not pushed) on `claude/release-1.9.90`: main at `eaea126a` plus the version files. The owner said "Yes, release Mac" in the PR manager session, to "Release Mac 1.9.90?".
- Before merging PR 232: `swift build --build-tests` and `swift test` with PR 232 on main, 677 tests, 0 failures. Universal dry run of `1f6b0f04` (`release.mjs --out <scratch> --universal`) passed all checks before the publish.
- Hosted `mac/Folevi-1.9.90.dmg` and `mac/Folevi.dmg` match the local DMG (120,606,368 bytes, SHA-256 `6c322166348ae0417e10e081f3a10d11d385c8763956ac4b32eeab8d9bc2d3c9`); hosted `mac/Folevi-1.9.90.zip` matches the local ZIP (110,861,961 bytes, SHA-256 `497c8680117ef57cc67ce23aaee3689ff6aa553ea09eacbdcb52b8184303246d`).
- The feed's first item is 1.9.90 (121) with deltas from 120, 119 and 118, each 200; a ranged request on the ZIP returned 206.
- `stapler validate` passed on the DMG; spctl on the app: accepted, Notarized Developer ID, Abu Mohammad Faisal (7K32QQ2FX8). Info.plist 1.9.90 (121); x86_64 and arm64.
- The publish ran with no watchdog this time (the 1.9.89 one used `ps -o etimes=`, which macOS lacks). `generate_appcast` did not stall.

Not checked: nobody has opened the published build, updated an installed copy to it, or tried the new window picking and overlay in a running app.
