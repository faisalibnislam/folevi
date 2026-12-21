# Mac 1.12.95 published (move and copy between workspaces)

- Date: 2026-12-21 21:55 UTC
- Area: release
- Branch: release/1.12.95

- Version 1.12.95 (build 129), a Big update, from `release/1.12.95` (main at `5cd06121`, PR 287: move and copy notes and folders between workspaces). Tag `v1.12.95` is local only. The owner said "Release" to "Should I release the Mac update once this is merged?".
- Mac published with `apps/mac/scripts/publish.mjs`: notarized and stapled (stapler validate passes for the app and the DMG; spctl: Notarized Developer ID, 7K32QQ2FX8). Feed's first item 1.12.95 with deltas from 128, 127 and 126. `Folevi.dmg` returns 200 (126,600,402 bytes). dSYMs uploaded to Sentry (folevi-mac).
- Website changelog has a 1.12.95 entry; `changelog-page.test.ts` passes.
- Not done: nobody has opened the published build or updated through Sparkle. iPhone and iPad are not uploaded to TestFlight (needs the owner's OK).
