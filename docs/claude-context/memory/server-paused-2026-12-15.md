---
name: server-paused-2026-12-15
description: "Owner decision (2026-12-15): Folevi Server (self-hosted) paused and shown as Coming soon; only the web, Mac and iOS apps are offered"
metadata:
  type: project
  modified: 2026-12-15
---

The owner, 2026-12-15: "pause the self-hosted folevi version. mark it as 'coming soon', we will only have web, mac and ios apps".

- Offered: the web app, the Mac app and the iPhone and iPad app. Paused: Folevi Server (self-hosted), on top of the Android, Windows and Linux apps paused on 2026-11-28 ([platforms-paused-2026-11-28](platforms-paused-2026-11-28.md)).
- The website shows Folevi Server as "Coming soon" with no downloads: /server is a noindex Coming soon page out of the sitemap, /downloads lists it with a Coming soon row, and the self-hosting feature page and the Help Center's Folevi Server articles redirect to /server (temporary redirects).
- The apps no longer offer "Your own server" sign-in: `SELF_HOSTING_AVAILABLE` in `apps/web/src/lib/platforms.ts` and its native counterpart gate it, with the line "Folevi Server is coming soon." (`SERVER_COMING_SOON_NOTE`). Resuming is flipping those flags and restoring the site copy.
- Kept: the server edition's code (`server/`, `services/`, `packaging/`, the admin pages), its release scripts, Folevi Connect's code, and the changelog and blog history.
- The Folevi Connect relay is stopped (owner, 2026-12-15: "Stop the relay"): `fly machine stop 48ed5d20a73658 -a folevi-connect`. Its volume `connect_data` and the free dedicated IPv6 are kept. The paid dedicated IPv4 137.66.16.104 was released the same day (owner: "release the IP too, cut the fly io cost"), so resuming needs `fly ips allocate-v4 -a folevi-connect` plus `fly machine start 48ed5d20a73658 -a folevi-connect`, and the new IPv4 goes into `CONNECT_RELAY_IPV4` in fly.toml and the Cloudflare A records for connect.folevi.com, relay.folevi.app and the `<id>.folevi.app` names. connect.folevi.com and `<id>.folevi.app` names don't answer while it's stopped. The Cloudflare A records for relay.folevi.app and 6ge2xhr4kl.folevi.app were deleted (their AAAA records stay); connect.folevi.com's A record is on Namecheap DNS for folevi.com, in a different Namecheap account, and the owner removes it. The DS223 test server is unchanged; withdrawing published server packages is still the owner's call.
- No Folevi Server releases until the owner resumes it.
