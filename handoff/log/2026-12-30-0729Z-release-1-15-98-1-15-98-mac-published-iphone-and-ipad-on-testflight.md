# 1.15.98: Mac published, iPhone and iPad on TestFlight

- Date: 2026-12-30 07:29 UTC
- Area: release
- Branch: release/1.15.98

- Version 1.15.98 (build 135), a Big update, from `release/1.15.98` (main at `a8870d340`, with PRs 311 and 312, plus the version commit `ae71f22d9`). Tag `v1.15.98` is local only. The owner said "Release the Mac app once both are merged", then "Upload the new build to TestFlight". No kind was named: the Vault's new unlock is a significant feature.
- PRs 311 and 312 were live first. A signed-out call to `vaultKeys:pin` on production answers "Sign in to continue", so the server part is there.

## Mac

- Published with `apps/mac/scripts/publish.mjs`. The hosted `Folevi.dmg`, `Folevi-1.15.98.dmg` and ZIP match the local files (DMG 131,403,652 bytes, SHA-256 `8a742468...2fc800`). App and DMG stapled, Notarized Developer ID, x86_64 and arm64. The signed app has the Keychain group Touch ID needs.
- The feed's first item is 1.15.98 (135). Deltas from 134, 133 and 132 answer. The one from 134, applied to the released 1.14.98 app, gives the same app with a valid signature. dSYMs are in Sentry.
- `build.mjs --test` passed.

## iPhone and iPad

- Uploaded with `altool`, delivery `684e474e-79c0-4ac2-8d8a-5d6943249b8f`, VALID. dSYMs are in Sentry.
- The app's 91 tests passed. On the 13-inch iPad simulator, 1.14.97 (134) updated to 1.15.98 kept the library's folders, draft and task. The iPad's Vault opened on the last digit and offered Face ID.
- An old-style Vault was not carried through the update there: production builds have no Vault in a library on the device.

## Not checked

- A real Touch ID or Face ID prompt, a real iPhone or iPad, a signed-in account in the apps, and an installed Mac app updating itself through Sparkle.
