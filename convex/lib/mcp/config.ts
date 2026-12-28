// Folevi's MCP server: what connected apps (Claude, ChatGPT, Cursor, …) can ask for, and where.
//
// Apps sign in with OAuth 2.1 against Better Auth's OAuth provider (convex/auth.ts) and send the access
// token to the MCP endpoint (convex/mcp/http.ts, served at https://app.folevi.com/mcp). Tokens are opaque:
// stored as a SHA-256 hash and checked against the auth component's table on every request, so revoking
// a connection takes effect at once.

/**
 * What a connected app can be allowed to do. Places (Personal, workspaces) are chosen at consent.
 * notes:write only creates notes and adds to them; notes:edit changes, organizes and deletes what's there and adds
 * files; notes:share asks to publish or invite (each waits for the person). The last two came later, so a connection
 * or token made before them has neither until the person allows it again.
 */
export const MCP_SCOPES = ["notes:read", "notes:write", "notes:edit", "notes:share", "tasks:read", "tasks:write"] as const;

/**
 * For apps that connect to the REST API and need little of it. account:read is whose account it is (GET /me) and the
 * names of the places picked, so an app can connect with everything else left unticked; folders:create makes folders
 * and can't list, change or delete any. Never asked of MCP apps, and not offered for personal access tokens.
 */
export const API_SCOPES = ["account:read", "folders:create"] as const;

const SCOPES = [...MCP_SCOPES, ...API_SCOPES] as const;
export type McpScope = (typeof SCOPES)[number];
const SCOPE_SET = new Set<string>(SCOPES);
export const isScope = (s: string): s is McpScope => SCOPE_SET.has(s);

/** Whether scopes let an app read notes or tasks (account:read reads neither). */
export const readsContent = (scopes: readonly string[]) => scopes.includes("notes:read") || scopes.includes("tasks:read");

/** Scopes "Only add new things" rules out: they are about what's already there. */
export const EXISTING_SCOPES: readonly McpScope[] = ["notes:edit", "notes:share"];

/** Every scope the authorization server knows (refresh tokens come with offline_access). */
export const OAUTH_SCOPES = [...SCOPES, "offline_access"] as const;

/** Prefixes on the tokens apps get, so a leaked one is recognisable (secret scanners, logs). */
export const ACCESS_TOKEN_PREFIX = "fvat_";
export const REFRESH_TOKEN_PREFIX = "fvrt_";

const origin = () => (process.env.SITE_URL ?? process.env.FOLEVI_APP_URL ?? "http://app.localhost:3000").replace(/\/$/, "");

/** The MCP endpoint, which is also the resource (audience) its tokens are issued for. */
export const mcpResourceUrl = () => `${origin()}/mcp`;

/** The REST API, a resource of its own: a token for one isn't good at the other, unless it was issued for both. */
export const apiResourceUrl = () => `${origin()}/api/v1`;

/** The authorization server's issuer: Better Auth's base URL. */
export const authIssuer = () => `${origin()}/api/auth`;
