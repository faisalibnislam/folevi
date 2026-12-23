# Mac app gets the web features it was missing, workspace logo first

- Date: 2026-12-23 02:15 UTC
- Area: mac
- Branch: claude/mac-web-parity

The owner couldn't upload a workspace logo from the Mac app and asked for every web feature to be on the Mac. Every web
screen was read against the Mac app; `docs/MAC_WEB_PARITY.md` has the list, ticked, with what is left.

Added on the Mac: workspace logo, plan and storage, member and guest tools, workspace encryption; password, two-step
verification, passkeys, sign-in methods, support requests, API token scopes, routines, takeout, Keep my notes on this Mac;
bulk actions and shared folders in Columns, search in all places, undo a change; Foli AI Write, attachments and
translation, quizzes and flashcards, formatted Vault notes, Vault import and export, items shared from other Vaults.

Fixed: Delete workspace and Delete account always failed (iPhone too); webhooks lost their signing secret; saving a Vault
note dropped its formatting; first-run setup showed no choices; slow Foli AI and Vault commands no longer time out at 10
seconds. On the web: the Code button in Vault notes, and "Move out of the Vault" is hidden in a library on the device.

Engine: new views and commands (see `apps/web/src/lib/engine/protocol.ts`) and a longer Settings allowlist
(`viewsSettings.ts`).

Checked on the combined branch: web 2,635 tests, Convex 1,757, `tsc`, native-kit `swift test` (one failure, a button with
no hover, fixed and its suite rerun), Mac app `build.mjs --test`. Pages were looked at as offscreen pictures. Not checked:
a real account or server, and nobody has clicked through the running app.

iPhone and iPad: the app compiles. `FoleviScreensTests` ran in a headless iPhone 18 Pro simulator (Mac-only targets taken
out of `Package.swift` for the run, then restored): 30 issues. 26 of them also fail on `main` (`df112e09a`) with identical
pictures. The other four were Settings > Notifications, re-recorded for its new Vault row.
