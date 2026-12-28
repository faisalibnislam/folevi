# OAuth sign-in for the REST API: Allow instead of a pasted token

- Date: 2026-12-28 03:28 UTC
- Area: backend
- Branch: claude/api-oauth

An app can connect to the REST API the way assistants connect to the MCP server: it registers itself, the person presses Allow, and its access token (`fvat_`) works as `Authorization: Bearer` on `/api/v1`. Personal access tokens, MCP connections and the web clipper work as they did.

- Two resources, each checked: `<app>/api/v1` for the REST API and `<app>/mcp` for the MCP server. A token issued for one is refused (401) at the other. A token with no resource (an app that named none) is good at `/mcp` only, as before. The REST API's 401 points to `/.well-known/oauth-protected-resource/api/v1`.
- Two new scopes, for this only: `account:read` (GET /me and the names of the places picked) and `folders:create` (POST /folders; it can't list, change or delete folders). Until now the smallest scope for a folder was `notes:edit`, which also edits and deletes notes. They aren't offered for personal access tokens and the MCP server doesn't ask for them.
- The Allow page offers a REST app exactly what it asked for. `account:read` can't be unticked, the rest can. For MCP apps the page is unchanged.
- A connected app gets the same limits, answers, Idempotency-Key and webhooks as a token, counted per connection (`ApiCaller` in `convex/lib/apps/caller.ts`, `askerOf` in `convex/restApi.ts`). Its changes show under Settings > Connected apps.
- Its webhooks and kept answers go when the person disconnects it. Its webhooks also stop when it gives its access back or lets it run out, and those that would say more than it may read go when the person allows less.
- Schema: `apiRequests.tokenId` is optional now, `grantId` on `apiRequests` and `webhooks`, two indexes. No migration.

Checked: `tests/convex/api-oauth.test.ts` (13, written first), the repo and website suites, types and lint. `apps/web/e2e/api-connect.spec.ts` runs the whole journey (register, Allow, code, API, refresh, revoke) and passed on a production build with a throwaway local Convex, as did `mcp-connect` and `mcp-edit`.

Left: not merged or released; that needs the owner's OK. A code from the Allow page lasts 10 minutes (the library's default, shared with the time the page itself stays valid). An app that gives its access back still shows in Settings until the person disconnects it. The Mac, iPhone and iPad apps describe such an app as "Only adds new things".
