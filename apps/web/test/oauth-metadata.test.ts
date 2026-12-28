// Where an app finds out how to connect (RFC 9728): one document for the MCP server, one for the REST API.
import { expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/mcp", () => ({ appOrigin: () => "https://app.folevi.com", METADATA_HEADERS: {} }));

import { GET } from "@/app/.well-known/oauth-protected-resource/[[...resource]]/route";

const read = async (resource?: string[]) => (await (await GET(new Request("https://app.folevi.com/"), { params: Promise.resolve({ resource }) })).json()) as { resource: string; scopes_supported: string[]; authorization_servers: string[] };

test("the MCP server's is as it was, at both of its addresses", async () => {
  for (const at of [undefined, ["mcp"]]) {
    expect(await read(at)).toMatchObject({ resource: "https://app.folevi.com/mcp", authorization_servers: ["https://app.folevi.com/api/auth"], scopes_supported: ["notes:read", "notes:write", "notes:edit", "notes:share", "tasks:read", "tasks:write"] });
  }
});

test("the REST API's names the API and its two small scopes", async () => {
  const doc = await read(["api", "v1"]);
  expect(doc.resource).toBe("https://app.folevi.com/api/v1");
  expect(doc.scopes_supported).toEqual(expect.arrayContaining(["account:read", "folders:create", "notes:read"]));
});
