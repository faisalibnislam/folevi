# Release 1.9.91: Mac published and TestFlight uploaded, with Sentry

- Date: 2026-12-01 14:12 UTC
- Area: release
- Branch: claude/release-1.9.91

Version 1.9.91 (build 122), a Small update cut from main at `88dcd3a5` (PR 245's merge: Sentry crash and error reports on the web, Mac, iPhone, iPad and Convex) plus the version commit `f64341a5`. Folevi Main relayed the owner's "release Mac and TestFlight with 245"; the owner then said "Yes, release both" in the PR manager session to "Release Mac 1.9.91 and upload iPhone and iPad 1.9.91 to TestFlight?".

Disk: the first dry run failed with ENOSPC (Corsair had 32 MiB free). With the owner's yes ("Yes, delete them") the PR manager deleted the worktree's `apps/mac/release-dist/` folders 1.8.79 to 1.9.89 (each version's ZIP is still in `apps/mac/release-archive/`); Corsair then had 260 GB free. The worktree's `node_modules` had to be reinstalled after the failed install.

Mac 1.9.91 (122), published with `apps/mac/scripts/publish.mjs` from `f64341a5`:
- Notarized and stapled (app and DMG); spctl on the downloaded DMG's app: Notarized Developer ID, Abu Mohammad Faisal (7K32QQ2FX8); x86_64 and arm64; `codesign --verify --deep --strict` passes with Sentry.framework embedded, so notarization accepted the framework.
- Hosted `mac/Folevi-1.9.91.dmg` and `mac/Folevi.dmg` match the local DMG (123,770,894 bytes, SHA-256 `17ed80ffb8a2788c45239a149bf74f298985921e4f4376bf78909f4994ce8f85`); hosted `mac/Folevi-1.9.91.zip` matches the local ZIP (112,848,643 bytes, SHA-256 `ff168fbf9cf5ecca8c1f791b68075db86548274579554bac9452c272fa64c508`).
- Feed's first item is 1.9.91 with deltas from 121, 120 and 119, each 200; a ranged request 206.
- FoleviSentryDSN in the Release Info.plist points at the folevi-mac project.

iPhone and iPad 1.9.91 (122): `node scripts/release.mjs --no-upload` in `apps/ios`, then `xcrun altool --upload-app`: "UPLOAD SUCCEEDED with no errors", delivery `2a7489c0-cbb5-4913-a367-37381e399377`. IPA 121,298,198 bytes, SHA-256 `b934e12094a1a6426f9f9745fd6e4c3e70e4cf031127b877c540b27bf87ac79f`. Sentry.framework embedded, deep strict codesign passes, team 7K32QQ2FX8; FoleviSentryDSN points at the folevi-ios project.

Sentry dSYMs: uploaded for both (sentry-cli 3.8.2, `SENTRY_AUTH_TOKEN` from `~/.zshrc`). Mac: 12 files to faisal-islam/folevi-mac (Folevi, Sparkle, Updater, Autoupdate, Downloader, Installer; both architectures). iOS: 3 files to faisal-islam/folevi-ios (App, ShareExtension, FoleviWidgets), run by hand with `node scripts/sentry-dsyms.mjs folevi-ios apps/ios/release/Folevi.xcarchive` because the upload went through altool. Note: Claude Code shells here set ZDOTDIR to the app's own home, so a login shell does not read `~/.zshrc`; run releases with `zsh -c 'source ~/.zshrc; ...'` or the dSYM step skips.

Left: Apple's TestFlight processing not checked; nobody has opened the published Mac build or installed the TestFlight build; no crash report has been seen in Sentry yet. Tag `v1.9.91` is local only.
