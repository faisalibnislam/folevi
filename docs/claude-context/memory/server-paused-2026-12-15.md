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
- Not decided by this: the Folevi Connect relay on Fly.io (app `folevi-connect`) and the owner's DS223 test server stay as they are; shutting them down, and withdrawing published server packages, is the owner's call.
- No Folevi Server releases until the owner resumes it.
