# Better Auth 1.7.31: sign-in library upgraded, audit exceptions gone

- Date: 2026-12-23 06:38 UTC
- Area: backend
- Branch: claude/better-auth-1-7

`better-auth`, `@better-auth/oauth-provider` and `@better-auth/passkey` go from 1.6.33 to 1.7.31, and
`@convex-dev/better-auth` from 0.12.5 to 0.13.1. The five ignored advisories are gone from `pnpm-workspace.yaml`.
`convex-helpers` is pinned to 0.1.132 (GHSA-wpxp-gqx6-4p5w). Built on `claude/mac-web-parity` (PR 291), which has a second
caller of the changed unlink request.

What changed in the code:

- `convex/betterAuth/schema.ts`: three new tables (`oauthResource`, `oauthClientResource`, `oauthClientAssertion`) and new
  optional fields. Stored rows need no migration.
- `convex/auth.ts`: `validAudiences` became `resources`. Per-client links are off, so apps connected before 1.7 keep working.
  Apps that register without a type are judged by their redirect ("infer"), so Claude Code and Cursor can still register.
- `convex/lib/authAdapter.ts` and `convex/betterAuth/refreshTokens.ts` are deleted. The new adapter handles two refreshes
  at once by itself; `tests/convex/mcp.test.ts` checks it.
- Removing Apple or Google sign-in sends the account's own id. A page or app copy loaded before the deploy still sends the
  old request and shows an error until it reloads.
- Registering an app answers 201 (was 200) and lists every permission an app may ask for. A token still gets only what the
  app asked for and the person allowed.

Checked on local backends:

- Accounts, sessions, two-step verification, backup codes, a reset link and a connected app made on 1.6.33, then this code
  pushed over the same database: all kept working, with the same signing key.
- Convex, web, contract, end-to-end encryption and clipper tests pass; both type checks pass.
- Playwright, headless, 19 of 19: sign-up, two-step verification, passkeys, sessions, password reset, the Mac app's sign-in,
  connecting an app over MCP, the web clipper.

Not checked: a real Google or Apple sign-in, and production data. 1.7 refuses two account rows with the same provider and
account id; look for duplicates in production's `account` table before deploying.

On an empty database, several first sign-ins at once can each create a signing key, and Convex may cache the list before
the last one is in it: every token is then refused until the backend restarts or its cache expires. The code in 0.12.5
creates the first key the same way. Production has its key.
