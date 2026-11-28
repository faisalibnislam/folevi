# Mac 1.9.88 published and iPhone/iPad 1.9.88 on TestFlight: native performance pass

- Date: 2026-11-28 23:07 UTC
- Area: release
- Branch: claude/release-1.9.88

Mac 1.9.88 (119) is published and iPhone/iPad 1.9.88 (119) is uploaded to TestFlight, both carrying PR 223 (the native performance pass). The owner said "Release both" in the PR manager session, to "Publish 1.9.88: release both (Mac and TestFlight), or Mac only?". (Their "release Mac and TestFlight with 223" in the Folevi Main session was relayed first and used only to prepare the builds.)

Built from `f48f51ac` on `claude/release-1.9.88`: main at `5de2e55a` plus the version files (`git diff --name-only` against main listed only those).

Checked:
- Mac: universal dry run passed before the approval; `publish.mjs` under the `generate_appcast` watchdog exited 0 (watchdog did not fire); notarization Accepted and stapled for the app and the DMG; hosted DMG (`Folevi-1.9.88.dmg`, `Folevi.dmg`) and ZIP match the local files by SHA-256 (`672cdbe7…64d26`, `ca00b5cf…c9940`); feed's first item 1.9.88 (119) with deltas from 118, 115, 114, each 200; ranged requests 206; spctl Notarized Developer ID, Abu Mohammad Faisal (7K32QQ2FX8); app 1.9.88 (119), x86_64 and arm64.
- iPhone/iPad: IPA Info.plist `com.folevi.ios` 1.9.88 (119), minimum iOS 26.0; hash re-checked before upload; `altool` "UPLOAD SUCCEEDED with no errors", delivery `5c1754ea-ff36-4fa3-bb18-9f0aec543e1f`.

Not checked: Apple's processing of the upload; the TestFlight build on a device; the published Mac build opened or updated through Sparkle. The menu bar note runtime test was done by the Folevi Main session on a Debug build (its report: 19 checks passed); the PR manager did not rerun it.

Left: tag `v1.9.88` is local only, at `f48f51ac`.
