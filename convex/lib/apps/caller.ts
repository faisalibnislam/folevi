// Who is asking: a connected app by its grant, or a script by its token. (In a file of its own that imports nothing of
// convex/mcp.ts, so the validator is there whichever of the modules that need it loads first.)
import { v, type Infer } from "convex/values";

export const vCaller = v.union(v.object({ grantId: v.id("mcpGrants") }), v.object({ tokenId: v.id("apiTokens") }));
export type Caller = Infer<typeof vCaller>;
