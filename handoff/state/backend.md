# Backend (Convex, `convex/`)

Keep this short and true: rewrite it when things change, and put history in `handoff/log/`.

## Current state

- Vault `pin` grants (2026-12-30, branch `claude/vault-easy-unlock`, not merged): `vaultKeys.pin`, `pinUnlock`, `setPin`. Sealed under `FOLEVI_HASH_SALT`; changing that secret turns passcode-only unlocking off until people next unlock on a trusted device.
- API tokens can set up their own webhooks (`/webhooks`), webhook events carry a `sequence`, and notes can start from a template (2026-12-27, `convex/webhooks.ts`, `convex/lib/apps/templates.ts`, `tests/convex/api-connect.test.ts`). Live since 2026-12-27 (PR 307).
- Apps can connect to the REST API with OAuth (Allow, no pasted token): resource `<app>/api/v1`, scopes `account:read` and `folders:create` besides the usual ones (2026-12-28, `convex/restApiServer.ts`, `convex/mcp.ts` `authorize`, `tests/convex/api-oauth.test.ts`). Live since PR 308 (`601145fcc`).
- Connected apps and the REST API (2026-12-26, `convex/lib/apps/`, `docs/superpowers/specs/2026-12-26-api-mcp-write-design.md`): with `notes:edit` they edit, organize and delete notes and folders and add files, versions and comments; with `notes:share` they ask to publish or invite, which always waits in Changes. Encrypted notes are changed by the person's device. Guarded by `tests/convex/app-*.test.ts` and `apps/web/e2e/mcp-edit.spec.ts`.
- Moving between Personal and workspaces (2026-12-21, `convex/moves.ts`, `convex/lib/moveScope.ts`): a note keeps its ID, comments, versions and sub-pages; sharing ends. A folder moves or copies (`copies:copyFolder`) in batches that go on in the background. Refused: encrypted notes and places, notes over 80 pages or about 3,000 rows (Convex allows 4,096 database calls in one function; `callsToMove` was counted on a real local deployment). Sub-pages in Trash stay. Block numbers are renumbered above both places' heads, so open devices notice later edits.
- Sign-in: Better Auth 1.7.31 with `@convex-dev/better-auth` 0.13.1 (2026-12-23, `convex/auth.ts`). Connected apps share one `oauthResource` row, the `/mcp` address.
- Production is `fastidious-clownfish-123` (never `--prod`; `handoff/guide.md` section 8). A merge to `main` deploys it with the website.
- Note text lives in `documentText` (PR 93). The owner ran `migrations:narrowDocumentText` on production on 2026-11-25; its first answer was `{ cleared: 100, done: false }` and it schedules its own next pages. Nobody checked that every page finished.
- Foli AI: Folevi Cloud routes each feature to Gemini, OpenAI or Anthropic (`convex/aiConfig.ts`, `convex/lib/ai/provider.ts`); a Folevi Server takes its provider from the server's settings (`serverRoute`, `convex/lib/ai/openaiCompatible.ts`).
- Plans (2026-11-27, PR 173): Free 500 MB and 30 AI credits, Core $2 (5 GB, no credits), Pro $4 (10 GB, 150), Pro AI $10 (25 GB, 450), packs on every plan, no device limit. Core doesn't block AI; turning Foli AI off is `profiles.aiEnabled` or `workspaces.aiDisabled` (`aiBlockedIn`, `convex/lib/credits.ts`). Rules in `docs/BILLING.md`.
- Foli AI on the person's own key (2026-11-27, `convex/lib/ai/ownKey.ts`, docs/AI_ASSISTANT.md "Your own AI key"): AI actions take `ownKey`; own-key holds hold and charge no credits on any plan, keep the hourly limit, and never store or log the key. Accounts with encryption on share their keys, and the provider and model in use, between devices sealed with the master key (`convex/e2ee/accountRecords.ts`).
- `convex/auth.config.ts` must not read environment variables (Convex refuses the deploy); the server bundle has its own (`server/bundle/auth.config.server.ts`).

## Next steps

- Set the new prices on the existing Polar products (Admin > Billing setup), not new products: webhooks match by product id.
- Confirm `narrowDocumentText` finished (no `documents` row with `searchText` that also has a `documentText` row).
- Own AI keys: run deep research inline (not scheduled) when it carries a key; a server owner switch to turn own keys off.
- `migrations:backfillListStats` is optional and speeds up existing folders (the owner's OK first).

Detail from before 2026-11-26 is in `handoff/archive/` (search it for this area's name); nothing there is kept up to date.
