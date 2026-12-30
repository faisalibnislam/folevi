# Vault: the passcode alone opens it (owner, 2026-12-30)

The owner asked for Vault unlocking to be very easy: "just passcode or face id or fingerprint (ios/mac)". Offered three
ways for a new device (iCloud Keychain, passcode only everywhere, keep the one-time encryption step), with the security
cost of each, the owner chose **passcode only, everywhere**.

**Why:** the encryption step (approve from another device, passphrase or recovery key) before the passcode was too much.

**How to apply:** don't put an encryption step in front of the Vault's passcode again. Keep the server's checks that make
this safe enough (proof before the key, lockouts, off after 20 wrong tries, a second seal outside the database). Don't
write that nobody but the person could ever open a Vault. Design: `docs/VAULT_PLAN.md` §13.
