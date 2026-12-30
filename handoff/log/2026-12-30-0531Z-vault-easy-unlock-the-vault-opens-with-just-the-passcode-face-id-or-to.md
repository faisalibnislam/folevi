# The Vault opens with just the passcode, Face ID or Touch ID

- Date: 2026-12-30 05:31 UTC
- Area: web
- Branch: claude/vault-easy-unlock

The owner asked for Vault unlocking to be very easy: "just passcode or face id or fingerprint (ios/mac)". For a new
device they chose the passcode alone, everywhere, with the security cost explained (`docs/VAULT_PLAN.md` §13,
`docs/claude-context/memory/vault-passcode-only-2026-12-30.md`).

## What changed

- **Passcode only, on any device.** No encryption step before it on a new browser, iPhone, iPad or Mac. A new grant layer
  `pin` (`convex/vaultKeys.ts` `pin`, `pinUnlock`, `setPin`; `packages/local-store/src/crypto/e2ee/vault.ts`
  `vaultPinKeys`) seals the Vault's key with the passcode. The server gives it out only for the right proof, counts wrong
  tries itself (5 lock for 15 minutes, then an hour; 20 turn this way in off and notify), and seals it again outside the
  database. The account key, and so encrypted notes, stay out of the passcode's reach.
- **The last digit unlocks**, on the web and in the apps (`passcodeDigits` in `vault.get` and `vault.summary`).
- **Touch ID on the Mac, Face ID or Touch ID on the iPad's wide layout.** Neither had it. One file for all three now:
  `FoleviScreens/Vault/VaultBiometrics.swift`. Offered once after a passcode unlock, with a switch in the Vault's
  Settings. Not asked for by itself right after an open Vault locks (on the iPhone, Lock used to ask at once).
- The account's keys are asked for only for a forgotten passcode, a new passcode or a new recovery key.
- The Mac's Vault no longer offers Touch ID for encryption; that switch is still in Settings.
- The feature page and help article no longer say only the person can open a Vault.

## Checked

- Server: `tests/convex/vault-pin.test.ts` (7 new). Device: 2 new tests in `apps/web/test/vault-keys.test.ts`, new crypto
  vectors (the old ones unchanged). All web, server, contract and local-store tests pass; under load 25 server tests and
  two web tests timed out or failed and passed when run again with fewer workers.
- Browser, on a local backend: `vault-unlock` (rewritten, 3), `vault`, `vault-team`. The website demo's Vault chapter.
- Mac: the kit's tests, with 5 new for Touch ID on a stand-in sensor. A signed test program with the app's identity kept a
  passcode behind Touch ID, and it couldn't be read without it.
- iPhone: the app's 91 tests, and by hand in the simulator on a library: set up, lock, opens on the last digit, Face ID
  offered, opens by itself with it on.

## Left

- **Not checked:** a real Face ID or Touch ID prompt (the simulator doesn't enforce it), the iPad's screen, a signed-in
  account on the apps.
- A Vault from before gets this at its next passcode unlock on a device that already has the account key.
- The outside security review (§11.7) must cover §13.
- Needs a Mac release and a TestFlight build to reach the apps.
