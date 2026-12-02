# Release 1.9.92: Mac published and TestFlight uploaded

- Date: 2026-12-02 21:56 UTC
- Area: release
- Branch: claude/release-1.9.92

Version 1.9.92 (build 123), a Small update cut from main at `841850c1` plus the version commit `10523af6`: the On this network list on the own-server sign-in (PR 251), the Mac sidebar scrolling over folders with Move to the top level in reach while dragging (PR 254), and the designed DMG installer window (PR 253). The owner said "release" in the PR manager session.

iPhone and iPad 1.9.92 (123): `node scripts/release.mjs --no-upload` in `apps/ios`, then `xcrun altool --upload-app`: "UPLOAD SUCCEEDED with no errors", delivery `78f028ce-4ef2-4eb6-9b4b-2b58e7baf113`. IPA 121,334,759 bytes, SHA-256 `7d264882e7a4a47747eb9513bc8c6c6dd70b1e57b0f9c4c1939f6b312e65fb77`. dSYMs to faisal-islam/folevi-ios (App new; ShareExtension and FoleviWidgets already there).

Mac 1.9.92 (123), `apps/mac/scripts/publish.mjs` from `10523af6`, the first release with `apps/mac/dmg/make-dmg.sh` (dmgbuild venv in `~/Library/Caches/folevi-release`):
- Notarization Accepted for the app and the DMG, both stapled. On the downloaded DMG: the window holds Folevi.app and Applications; the app passes `codesign --verify --deep --strict`; spctl: Notarized Developer ID, Abu Mohammad Faisal (7K32QQ2FX8); x86_64 and arm64; version 1.9.92.
- Hosted `mac/Folevi-1.9.92.dmg` and `mac/Folevi.dmg` match the local DMG (119,692,210 bytes, SHA-256 `f4a790c5ae056f0098eedc25db7ddd27b5f63b30dd7143fbe718e0da38dc12d2`); hosted `mac/Folevi-1.9.92.zip` matches the local ZIP (112,849,555 bytes, SHA-256 `bf686cb0c58f8c385905be58028097653c3fd89f5a92f01885c04a554668018a`), also in `apps/mac/release-archive/`.
- Feed's first item is 1.9.92 with deltas from 122, 121 and 120, each 200; a ranged request 206.
- dSYMs to faisal-islam/folevi-mac (2 new files; the rest were already there).

Left: nobody has opened the designed DMG window in Finder (checked by mounting it read-only from the command line), opened the published build, or installed the TestFlight build; Apple's processing not checked. Tag `v1.9.92` is local only.
