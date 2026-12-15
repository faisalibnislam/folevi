# Folevi Server and Folevi Connect (`server/`, `services/connect`, `packaging/`)

Keep this short and true: rewrite it when things change, and put history in `handoff/log/`.

## Current state

- **PAUSED since 2026-12-15 (owner).** Folevi Server is no longer offered: the website says it's coming soon with no downloads, and the apps don't offer "Your own server" sign-in (`SELF_HOSTING_AVAILABLE`). The code, packages and Connect stay; no server releases until the owner resumes it (`docs/claude-context/memory/server-paused-2026-12-15.md`). The Folevi Connect relay's Fly machine is stopped too (owner, 2026-12-15); the paid IPv4 137.66.16.104 was released, so resuming needs a new IPv4 (`fly ips allocate-v4`), fly.toml's `CONNECT_RELAY_IPV4` and the Cloudflare A records updated, then `fly machine start 48ed5d20a73658 -a folevi-connect`. The lines below describe where it stood.
- The server edition, the supervisor (`server/folevid`), Connect and the NAS and Linux packaging are in `main`; every app has "Your own server" sign-in. A server only accepts apps at 1.6.0 or later (`minAppVersion`).
- Folevi Connect is live (`connect.folevi.com`, `<id>.folevi.app` names, relay); the owner's Synology DS223 test server registered and is reachable through it.
- Accounts survive a server's address change (PR 130, merged 2026-11-26).
- The DS223 runs Folevi Server 1.5.73-0003 on Connect as `6ge2xhr4kl.folevi.app` (owner, 2026-11-25: keep Connect and the relay on). A 1.6.78-0001 package with the PR 130 fix is built (`~/FoleviServerTest/folevi-server-1.6.78-0001-dsm7-armv8.spk`); installing it is on hold until the owner says so.
- `folevi.app` and `www.folevi.app` answered 522/525 (Namecheap parking records imported into Cloudflare, proxied, no HTTPS at the origin). Owner, 2026-11-26: redirect both to https://folevi.com (301, path and query kept) with a Cloudflare redirect rule on proxied placeholder records; the owner makes the change in the dashboard. Leave `relay.folevi.app`, the Connect `*.folevi.app` names and the Resend records as they are.
- On `main` after PR 261 (2026-12-03): guests limited to what's shared, owner Google keys, cover photos, email-to-note over IMAP, folevid `trustedProxies` and token redaction in logs. Not in a released package yet.
- Folevi Server 1.9.83 (Early Beta) is published on folevi.com/server: Synology .spk (x86_64, armv8) and Linux .deb and .rpm (x86_64, aarch64, unsigned). R2 `folevi-updates`, `server/1.9.83/`, `server/latest.json`. Nothing is in any NAS store or Synology Package Center source yet.

## Next steps

- Wrangler uploads stop at 300 MiB per file; the 1.9.83 .spk files are 233 and 236 MiB.
- QNAP old-glibc test: the exit 139 was apt's patchelf 0.18.0 breaking node (fixed 2026-12-03: patchelf 0.19.3 pinned, patched files checked at build time; passes in an Ubuntu 16.04 chroot with the real x86_64 binaries). Re-run the Server packages workflow (owner's OK) to confirm aarch64 and centos:7, then test on a real QNAP.
- Each further upload and each Fly.io deploy needs the owner's OK.
- Check that https://folevi.app and https://www.folevi.app answer 301 to folevi.com once the owner has changed Cloudflare.
- Install 1.6.78 on the DS223 when the owner says so, then check sign-in there (no "Finish setting up").

Detail from before 2026-11-26 is in `handoff/archive/` (search it for this area's name); nothing there is kept up to date.
