# iPhone and iPad 1.14.97 (134) on TestFlight with the iPad notes page fix

- Date: 2026-12-27 01:39 UTC
- Area: release
- Branch: release/testflight-134

- The owner said "Upload it" to a new build with the iPad notes page fix (PR 302). Version 1.14.97 stays; the hidden build went from 133 to 134 in `version.json` and the projects.
- Built from `f6569d44f` (`main`) with `apps/ios/scripts/release.mjs --build 134 --skip-shell --no-upload` (the web files are identical to 133's), uploaded with `altool`. Delivery `8be6c561-0982-488d-b527-460d5dbd1541`; App Store Connect says VALID. dSYMs in Sentry (`folevi-ios`).
- Checked: the package's version and signature, and 91 app unit tests. The fix was checked in the 13-inch iPad simulator before the merge.
- Not checked: a real iPhone or iPad.
- `altool --build-status` hung once for 8 minutes; stopping it and asking again answered at once.
