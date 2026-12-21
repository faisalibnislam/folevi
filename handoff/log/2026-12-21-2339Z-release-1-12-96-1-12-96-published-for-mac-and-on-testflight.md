# 1.12.96 published for Mac and on TestFlight

- Date: 2026-12-21 23:39 UTC
- Area: release
- Branch: release/1.12.96

- Version 1.12.96 (build 130), a Small update, from `release/1.12.96` (main at `9a4a87f1`, PRs 288 and 289, plus the version files). Tag `v1.12.96` is local only. The owner said "Release both", then "Wait for the merge".
- Mac: published with `apps/mac/scripts/publish.mjs`. Stapler validates the app and the DMG; spctl: Notarized Developer ID; x86_64 and arm64. The hosted `Folevi.dmg` matches the local DMG (126,609,925 bytes, SHA-256 `4e261651…10499a0c`). Feed's first item 1.12.96 (130) with deltas from 129, 128 and 127, each 200 at its listed length. dSYMs in Sentry.
- iPhone and iPad: built with `release.mjs --no-upload`, then uploaded with `altool`; App Store Connect says VALID. dSYMs in Sentry. 1.12.95 never reached TestFlight: its upload stalled and was stopped.
- Not checked: nobody has opened either published build, updated through Sparkle, or run the "Move or copy notes" dialog in them.
