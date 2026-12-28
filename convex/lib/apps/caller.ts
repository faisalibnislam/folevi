// Who is asking: a connected app by its grant (over MCP, or with `api` over the REST API), or a script by its token. (In a file of its own that imports nothing of
// convex/mcp.ts, so the validator is there whichever of the modules that need it loads first.)
import { v, type Infer } from "convex/values";

export const vCaller = v.union(v.object({ grantId: v.id("mcpGrants"), api: v.optional(v.literal(true)) }), v.object({ tokenId: v.id("apiTokens") }));
export type Caller = Infer<typeof vCaller>;

/** Who calls the REST API: a personal access token, or a connected app's grant. */
export const vApiCaller = v.union(v.object({ tokenId: v.id("apiTokens") }), v.object({ grantId: v.id("mcpGrants"), api: v.literal(true) }));
export type ApiCaller = Infer<typeof vApiCaller>;

/** The caller, when it came over the REST API (its limits and retries are that API's). */
export const apiCaller = (c: Caller): ApiCaller | null => ("tokenId" in c ? c : c.api ? { grantId: c.grantId, api: true } : null);
/** A REST caller's id: what its limits, and the keys of its retries, are counted under. */
export const callerId = (c: Caller) => ("tokenId" in c ? c.tokenId : c.grantId);
