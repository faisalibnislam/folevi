# iPhone and iPad 1.14.98 on TestFlight

- Date: 2026-12-27 06:04 UTC
- Area: ios
- Branch: claude/testflight-1.14.98

- The owner said "Upload to TestFlight". Version 1.14.98 (build 134), built from `3142508d5` (`main`) with `apps/ios/scripts/release.mjs --no-upload`, then uploaded with `altool`. Delivery `18506966-91bf-4148-ab6e-b04b130a53aa`; App Store Connect says VALID. IPA 123,429,796 bytes, SHA-256 `7a75638c…9e6cb42c`. dSYMs in Sentry (`folevi-ios`). Internal testing only.
- Another build 134 was already on TestFlight: 1.14.97 (134), uploaded by another session at 01:29 UTC with the same iPad notes page fix (PR 303, not merged). It was found only after this upload. Apple accepts a build number again under a new version. Between the two, `apps/ios`, `apps/native-kit`, `packages` and `convex` differ only in the version. The bundled web interface also has PR 304's web fixes.
- PR 303 now conflicts with `main`: its `version.json` still says 1.14.97.
- Checked: the package's version and signatures (app, widgets, share extension), 91 app unit tests, `NotesPageWidthTests`, and `upgrade-check.mjs` (5 of 5) on new iPhone 18 Pro and 13-inch iPad simulators. On the upright iPad with the sidebar showing, All notes fits.
- Not checked: a real iPhone or iPad, a signed-in account, updating an installed TestFlight build in place, `FoleviScreensTests` on iOS.
