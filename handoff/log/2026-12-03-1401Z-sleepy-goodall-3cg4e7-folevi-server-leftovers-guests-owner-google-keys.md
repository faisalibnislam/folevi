# Folevi Server leftovers: guests, owner Google keys, covers, email-to-note, trusted proxies, log redaction, dialogs, switches

- Date: 2026-12-03 14:01 UTC
- Area: server
- Branch: claude/sleepy-goodall-3cg4e7

## What changed

- Guests (`convex/lib/serverGuest.ts`): a server guest can only use what's shared with them. Creating notes, folders,
  tags, tasks, collections, imports, AI notes, mail or workspaces returns `guest_read_only`. A guest invite now makes
  a guest (it used to leave a new account as a member); guests get no starter notes; in a workspace they were invited
  to, a guest follows their workspace role. The web app hides create actions for guests (`users.me.serverGuest`).
- Google sign-in on a server uses the owner's saved keys (settings `google`), per request; refused when off or missing.
- Cover photos on a server: settings `covers` (off by default, the owner's Unsplash key, or Connect's `/v1/unsplash/*`);
  `features.covers` in `server:info`.
- Email-to-note on a server from an IMAP mailbox (settings `emailIn`): `convex/lib/imap.ts` (Node-only, implicit TLS),
  `convex/lib/mime.ts`, `convex/emailIn.ts`, `convex/emailInPoll.ts` (2-minute cron, no overlapping runs), each
  message through `emailNotes.receive`; `serverAdmin:testEmailIn`; `features.emailIn`. A person's address is the
  mailbox's with `+n-<token>`. Needs DMARC results from the mail server; no STARTTLS.
- `connect:approveLink` reports `too_many_servers` and the approve page explains it.
- folevid: `trustedProxies` (config or `FOLEVI_TRUSTED_PROXIES`) for NAS reverse proxies; tokens hidden in every log,
  `/v1/logs` and diagnostics.
- Shared UI: `Dialog` reopens its `<dialog>` after a phone/desktop layout switch and returns focus; dark-mode `Switch`
  off thumb is muted.

## Checked

`pnpm test:convex` (1303), contract, static invariants, e2ee and parity coverage, Convex and web typecheck,
`eslint convex`, new tests (`tests/convex/server-edition-extras.test.ts`, `tests/convex/server-imap.test.ts` with a
fake IMAP server over real TLS, `apps/web/test/dialog-breakpoint.test.tsx`, `apps/web/test/switch-dark.test.tsx`),
Go `vet`/`test` in `server/folevid`, and a full `convex deploy` of the repo to a local backend.

## Left

Dialog and switch fixes were checked on a test page, not the signed-in admin pages. Email-to-note not tried against a
real mailbox. Connect has no inbound mail, so `emailIn` mode `folevi` says "not available yet".
