import { appOrigin, METADATA_HEADERS } from "@/lib/server/mcp";

const MCP_SCOPES = ["notes:read", "notes:write", "notes:edit", "notes:share", "tasks:read", "tasks:write"];

/**
 * OAuth 2.0 Protected Resource Metadata (RFC 9728) for Folevi's MCP server and its REST API: which authorization
 * server issues their tokens and what those can be for. Apps find it from the 401 each answers with (WWW-Authenticate
 * resource_metadata), at /.well-known/oauth-protected-resource/mcp and /.well-known/oauth-protected-resource/api/v1.
 * A token is good only at the one it was issued for (`resource`).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ resource?: string[] }> }) {
  const origin = appOrigin();
  const rest = (await params).resource?.join("/") === "api/v1";
  return Response.json(
    {
      resource: rest ? `${origin}/api/v1` : `${origin}/mcp`,
      authorization_servers: [`${origin}/api/auth`],
      scopes_supported: rest ? ["account:read", "folders:create", ...MCP_SCOPES] : MCP_SCOPES,
      bearer_methods_supported: ["header"],
      resource_name: rest ? "Folevi REST API" : "Folevi",
      resource_documentation: `https://folevi.com/help-center/${rest ? "rest-api" : "connected-apps"}`,
    },
    { headers: METADATA_HEADERS },
  );
}
