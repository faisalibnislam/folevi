# iPhone and iPad 1.14.97 on TestFlight

- Date: 2026-12-27 00:11 UTC
- Area: release
- Branch: claude/testflight-1.14.97

- The owner said "Upload the new build to TestFlight". Version 1.14.97 (build 133), built from `d46ad0999` (`main`) with `apps/ios/scripts/release.mjs --no-upload`, then uploaded with `altool`. Delivery `eb56cead-9521-4976-b126-2bf8d1d89248`; App Store Connect says VALID. dSYMs in Sentry (`folevi-ios`). Internal testing only.
- It is the first iPhone and iPad build since 1.13.96 (131): the December 24 saving, sync and writing fixes, and the changes for the API and MCP.
- Checked: 91 app unit tests. On an iPhone 18 Pro and a 13-inch iPad simulator, 1.13.96 with a folder and two notes in a library on the device was upgraded in place to a Debug build of 1.14.97: the folder and notes were still there, and a note opened. Home, All notes, Tasks and Settings were looked at.
- Not checked: a real iPhone or iPad, a signed-in account, `upgrade-test.mjs` (it needs the development deployment), and `FoleviScreensTests` on iOS (25 old pictures fail there already).
- Found, not fixed: on a 13-inch iPad held upright with the sidebar showing, All notes opened at launch is wider than its space, so "Filter notes" and the third column are cut off at the right. 1.13.96 does the same.
