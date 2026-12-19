# First Vault set-up no longer resets itself; Mac covers stay decoded

- Date: 2026-12-19 02:48 UTC
- Area: web
- Branch: claude/vault-setup-reset

- First Vault set-up (web): making the account's encryption keys brings in the encryption router, which redraws the whole page. `KeySessionStarter` then restarted the key session while set-up was still using it, so set-up failed with "Your encrypted notes are locked." and the person saw an empty form with no error. `KeySessionImpl.start` now keeps a session that is unlocked, or whose keys are being made, for the same person. `runVaultWork` (`components/vault/useVault.ts`) keeps the progress and any error outside the form, so the new form says it is setting up, or what went wrong.
- FOLEVI-MAC-1 (Mac hang): the two newest traces (18 and 19 December, both about 06:24 in Dhaka, 1.10.93) start in macOS switching from dark to light, which redraws every window at once. One was preparing an image, with about 175 MB of memory free. `CoverArtProvider` now decodes built-in covers as they load, so a redraw never decodes the file again. This makes that redraw cheaper; it is not proof the hangs are gone. It ships with the next Mac release.

Checked:

- `apps/web/test/e2ee/remount.test.ts` (new): 2 of 3 fail on the old code, all pass now. Full web unit suite passed before the last small edit to `VaultGate.tsx` (a `useCallback`); type check and eslint passed after it.
- `e2e/vault-team.spec.ts` against a local backend and a production build, retries off: 8 of 8 passed. (CI had been failing its first try in about a quarter of recent runs.)
- `swift build --build-tests` and the full `swift test`. Two tests outside this change failed: `enteringTheNextTabBeforeLeavingThisOneStillShowsIt` (timing; passed 3 of 3 on its own) and `noSystemTooltipsInTheMacApp`, which fails every time on system tooltips in `apps/mac/Folevi/Frame/Eon*.swift`, files this change does not touch.
- Decoding 57 covers: first draw 251 ms straight from the files, 33 ms once decoded (one run, this Mac).

Left:

- FOLEVI-MAC-1 and FOLEVI-MAC-3 stay open in Sentry until a release with this has run for a while.
- The system tooltips in the Mac frame need `.foleviTooltip`.
- Running the local backend from a session with a long `TMPDIR` fails with a 500 on push (the Node executor's socket path is too long). Set a short `TMPDIR`.
