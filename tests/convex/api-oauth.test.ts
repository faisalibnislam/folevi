// Connecting another app to the REST API with Allow, not a pasted token: an OAuth access token issued for the REST API
// works on /api/v1 as a personal access token does, inside the places and scopes the person picked. A token is good
// only where it was issued for (its `resource`): MCP tokens stay on /mcp, REST tokens on /api/v1.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, components } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { apiResourceUrl, mcpResourceUrl, MCP_SCOPES, OAUTH_SCOPES } from "../../convex/lib/mcp/config";
import { hashed, rpc } from "./appHelpers";
import { person, setup, teamWorkspace, ulid, type T } from "./helpers";

type Person = Awaited<ReturnType<typeof person>>;

const CLIENT = "rest-connect-client";
const CONNECT = ["account:read", "folders:create"];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-28T09:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** What the consent screen saves, then a token as the OAuth server issues it. */
async function allow(t: T, who: Person, opts: { scopes?: string[]; tokenScopes?: string[]; personal?: boolean; workspaceIds?: string[]; resources?: string[] | null; clientId?: string } = {}) {
  const clientId = opts.clientId ?? CLIENT;
  const scopes = opts.scopes ?? CONNECT;
  const known = await t.run(async (ctx) => await ctx.runQuery(components.betterAuth.adapter.findOne, { model: "oauthClient", where: [{ field: "clientId", value: clientId }] }));
  if (!known) {
    await t.run(async (ctx) => {
      await ctx.runMutation(components.betterAuth.adapter.create, { input: { model: "oauthClient", data: { clientId, name: "Another App", redirectUris: ["https://other.example/connected"], scopes: [...OAUTH_SCOPES], createdAt: Date.now(), updatedAt: Date.now() } } });
    });
  }
  await who.as.mutation(api.mcp.saveGrant, { clientId, scopes, personal: opts.personal ?? true, workspaceIds: opts.workspaceIds ?? [], includeShared: false, createOnly: false });
  const userId = await t.run(async (ctx) => (await ctx.db.get(who.profileId as Id<"profiles">))!.authSubject);
  const raw = `tok${ulid()}`;
  const resources = opts.resources === undefined ? [apiResourceUrl()] : opts.resources;
  await t.run(async (ctx) => {
    await ctx.runMutation(components.betterAuth.adapter.create, {
      input: { model: "oauthAccessToken", data: { token: await hashed(raw), clientId, userId, scopes: [...(opts.tokenScopes ?? scopes), "offline_access"], ...(resources ? { resources } : {}), expiresAt: Date.now() + 3_600_000, createdAt: Date.now() } },
    });
  });
  return `fvat_${raw}`;
}

async function call(t: T, bearer: string, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await t.fetch(`/api/v1${path}`, {
    method,
    headers: { authorization: `Bearer ${bearer}`, ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- responses are read field by field
  return { status: res.status, headers: res.headers, json: (text ? JSON.parse(text) : null) as Record<string, any> };
}

describe("an app connected with Allow, on the REST API", () => {
  test("says whose account it is and makes a folder, and nothing more", async () => {
    const t = setup();
    const a = await person(t, "oauth-min@example.com");
    const bearer = await allow(t, a);
    const me = await call(t, bearer, "GET", "/me");
    expect(me.status).toBe(200);
    expect(Object.keys(me.json).sort()).toEqual(["id", "name"]);
    const made = await call(t, bearer, "POST", "/folders", { name: "Client" });
    expect(made.status).toBe(201);
    expect(made.json).toMatchObject({ name: "Client" });

    const folder = `/folders/${made.json.id ?? made.json.folderId}`;
    for (const [method, path, body] of [
      ["GET", "/notes", undefined],
      ["GET", "/folders", undefined],
      ["GET", "/tasks", undefined],
      ["GET", "/templates", undefined],
      ["POST", "/notes", { title: "x", markdown: "y" }],
      ["PATCH", folder, { name: "Renamed" }],
      ["DELETE", folder, undefined],
    ] as const) {
      const r = await call(t, bearer, method, path, body);
      expect([method, path, r.status, r.json.error?.code]).toEqual([method, path, 403, "insufficient_scope"]);
    }
  });

  test("still connects with folders left unticked", async () => {
    const t = setup();
    const a = await person(t, "oauth-unticked@example.com");
    const bearer = await allow(t, a, { scopes: ["account:read"] });
    expect((await call(t, bearer, "GET", "/me")).status).toBe(200);
    const refused = await call(t, bearer, "POST", "/folders", { name: "Client" });
    expect(refused.status).toBe(403);
    expect(refused.headers.get("www-authenticate")).toContain('scope="folders:create"');
  });

  test("a token keeps to its own scopes when the person has since allowed more, and loses what they took back", async () => {
    const t = setup();
    const a = await person(t, "oauth-scopes@example.com");
    const narrow = await allow(t, a, { scopes: CONNECT, tokenScopes: ["account:read"] });
    expect((await call(t, narrow, "POST", "/folders", { name: "No" })).status).toBe(403);
    const wide = await allow(t, a);
    expect((await call(t, wide, "POST", "/folders", { name: "Yes" })).status).toBe(201);
    await allow(t, a, { scopes: ["account:read"] });
    expect((await call(t, wide, "POST", "/folders", { name: "Not now" })).status).toBe(403);
  });

  test("only in the places the person picked", async () => {
    const t = setup();
    const a = await person(t, "oauth-places@example.com");
    const { workspaceId: id } = await teamWorkspace(a, "Studio");
    const bearer = await allow(t, a, { personal: false, workspaceIds: [id] });
    expect((await call(t, bearer, "GET", "/places")).json.data.map((p: { id: string }) => p.id)).toEqual([id]);
    expect((await call(t, bearer, "POST", "/folders", { name: "Client" })).json.place).toBe("Studio");
    expect((await call(t, bearer, "POST", "/folders", { name: "Client", place: "personal" })).status).toBe(403);
  });

  test("reads and writes notes when those scopes are given, with retries, limits and history as for a token", async () => {
    const t = setup();
    const a = await person(t, "oauth-notes@example.com");
    const bearer = await allow(t, a, { scopes: ["account:read", "notes:read", "notes:write", "notes:edit"] });
    const key = { "idempotency-key": "one" };
    const first = await call(t, bearer, "POST", "/notes", { title: "Plan", markdown: "- one" }, key);
    expect(first.status).toBe(201);
    const again = await call(t, bearer, "POST", "/notes", { title: "Plan", markdown: "- one" }, key);
    expect(again.json.id).toBe(first.json.id);
    expect(again.headers.get("idempotent-replayed")).toBe("true");
    expect((await call(t, bearer, "POST", "/notes", { title: "Other", markdown: "x" }, key)).json.error.code).toBe("idempotency_key_reused");
    expect((await call(t, bearer, "GET", "/notes")).json.data.filter((n: { title: string }) => n.title === "Plan")).toHaveLength(1);
    expect((await call(t, bearer, "POST", `/notes/${first.json.id}/append`, { markdown: "two" })).status).toBe(200);
    expect((await call(t, bearer, "GET", `/notes/${first.json.id}/versions`)).json.data.length).toBeGreaterThan(0);

    const [grant] = await a.as.query(api.mcp.listGrants, {});
    expect(grant!.lastUsedAt).not.toBeNull();
    expect(grant!.recent.map((r) => r.tool)).toEqual(expect.arrayContaining(["create_note", "append_to_note"]));

    let limited: Awaited<ReturnType<typeof call>> | null = null;
    for (let i = 0; i < 125 && !limited; i++) {
      const r = await call(t, bearer, "POST", "/notes", { title: `n${i}`, markdown: "x" });
      if (r.status === 429) limited = r;
    }
    expect(limited?.json.error.code).toBe("rate_limited");
    expect(Number(limited?.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});

describe("a token is good only where it was issued for", () => {
  test("one for the MCP server, or for nothing in particular, isn't for the REST API", async () => {
    const t = setup();
    const a = await person(t, "oauth-aud@example.com");
    for (const resources of [[mcpResourceUrl()], null, []]) {
      const bearer = await allow(t, a, { scopes: [...MCP_SCOPES], resources });
      const r = await call(t, bearer, "GET", "/me");
      expect([resources, r.status, r.json.error.code]).toEqual([resources, 401, "unauthorized"]);
      // What connected apps do today is unchanged.
      expect((await rpc(t, bearer, "tools/list")).status).toBe(200);
    }
  });

  test("one for the REST API isn't for the MCP server; one for both is good at both", async () => {
    const t = setup();
    const a = await person(t, "oauth-aud2@example.com");
    const rest = await allow(t, a, { scopes: ["notes:read"] });
    expect((await call(t, rest, "GET", "/notes")).status).toBe(200);
    const refused = await rpc(t, rest, "tools/list");
    expect(refused.status).toBe(401);
    expect(refused.headers.get("www-authenticate")).toContain('error="invalid_token"');
    const both = await allow(t, a, { scopes: ["notes:read"], resources: [mcpResourceUrl(), apiResourceUrl()] });
    expect((await call(t, both, "GET", "/notes")).status).toBe(200);
    expect((await rpc(t, both, "tools/list")).status).toBe(200);
  });

  test("a wrong, expired, revoked or key-bound one is refused, and says where to connect", async () => {
    const t = setup();
    const a = await person(t, "oauth-dead@example.com");
    const wrong = await call(t, "fvat_nope", "GET", "/me");
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get("www-authenticate")).toContain("/.well-known/oauth-protected-resource/api/v1");
    for (const update of [{ expiresAt: Date.now() - 1 }, { revoked: Date.now() }, { confirmation: JSON.stringify({ jkt: "x" }) }]) {
      const bearer = await allow(t, a);
      expect((await call(t, bearer, "GET", "/me")).status).toBe(200);
      const token = await hashed(bearer.slice("fvat_".length));
      await t.run(async (ctx) => {
        await ctx.runMutation(components.betterAuth.adapter.updateOne, { input: { model: "oauthAccessToken", where: [{ field: "token", value: token }], update: update as never } });
      });
      expect((await call(t, bearer, "GET", "/me")).status).toBe(401);
    }
  });
});

describe("taking it back", () => {
  test("disconnecting in Settings ends it at once, with its webhooks and kept answers", async () => {
    const t = setup();
    const a = await person(t, "oauth-remove@example.com");
    const bearer = await allow(t, a, { scopes: ["notes:read", "notes:write"] });
    const hook = await call(t, bearer, "POST", "/webhooks", { url: "https://hooks.example.com/in", events: ["note.created"] }, { "idempotency-key": "hook" });
    expect(hook.status).toBe(201);
    expect((await call(t, bearer, "GET", "/webhooks")).json.data).toHaveLength(1);
    const other = await allow(t, a, { scopes: ["notes:read"], clientId: "someone-else" });
    expect((await call(t, other, "GET", "/webhooks")).json.data).toEqual([]);
    expect((await call(t, other, "DELETE", `/webhooks/${hook.json.id}`)).status).toBe(404);

    const mine = (await a.as.query(api.mcp.listGrants, {})).find((g) => g.canWrite)!;
    await a.as.mutation(api.mcp.revokeGrant, { grantId: mine.id });
    expect((await call(t, bearer, "GET", "/me")).status).toBe(401);
    const left = await t.run(async (ctx) => ({ hooks: await ctx.db.query("webhooks").collect(), kept: await ctx.db.query("apiRequests").collect() }));
    expect(left).toEqual({ hooks: [], kept: [] });
  });

  test("allowing less later ends the webhooks that would say more", async () => {
    const t = setup();
    const a = await person(t, "oauth-less@example.com");
    const { workspaceId: id } = await teamWorkspace(a, "Studio");
    const bearer = await allow(t, a, { scopes: ["notes:read", "tasks:read"], workspaceIds: [id] });
    const add = (events: string[], places: string[]) => call(t, bearer, "POST", "/webhooks", { url: "https://hooks.example.com/in", events, places });
    const kept = await add(["note.created"], ["personal"]);
    await add(["task.created"], ["personal"]);
    await add(["note.created"], [id]);
    await allow(t, a, { scopes: ["notes:read"] });
    expect((await call(t, bearer, "GET", "/webhooks")).json.data.map((h: { id: string }) => h.id)).toEqual([kept.json.id]);
  });

  test("an app that gave its access back hears nothing more", async () => {
    const t = setup();
    const a = await person(t, "oauth-gaveback@example.com");
    const sent: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.startsWith("https://dns.google/resolve")) return new Response(JSON.stringify({ Status: 0, Answer: url.includes("type=AAAA") ? [] : [{ type: 1, data: "93.184.216.34" }] }));
        if (url.startsWith("https://hooks.")) sent.push(url);
        return new Response("ok");
      }),
    );
    const bearer = await allow(t, a, { scopes: ["notes:read", "notes:write"] });
    await call(t, bearer, "POST", "/webhooks", { url: "https://hooks.example.com/in", events: ["note.created"] });
    await call(t, bearer, "POST", "/notes", { title: "Heard", markdown: "x" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(sent).toHaveLength(1);
    await call(t, bearer, "POST", "/notes", { title: "Not heard", markdown: "x" });
    const token = await hashed(bearer.slice("fvat_".length));
    await t.run(async (ctx) => {
      await ctx.runMutation(components.betterAuth.adapter.deleteOne, { input: { model: "oauthAccessToken", where: [{ field: "token", value: token }] } });
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(sent).toHaveLength(1);
  });
});

describe("the consent choice", () => {
  test("an app that only asks who you are isn't counted as reading notes", async () => {
    const t = setup();
    const a = await person(t, "oauth-list@example.com");
    await allow(t, a);
    expect((await a.as.query(api.mcp.listGrants, {}))[0]).toMatchObject({ canRead: false, canWrite: false, canEdit: false, createOnly: true, includeShared: false, createsFolders: true });
    // What is about notes already there needs reading them.
    await allow(t, a, { scopes: ["account:read", "notes:edit"] });
    expect((await a.as.query(api.mcp.listGrants, {}))[0]).toMatchObject({ canEdit: false });
  });

  test("apps register themselves with an https address or a localhost one, and nothing else", async () => {
    vi.useRealTimers();
    const t = setup();
    const register = async (redirect_uris: string[], scope = "account:read folders:create offline_access") => {
      const res = await t.fetch("/api/auth/oauth2/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Another App", redirect_uris, token_endpoint_auth_method: "none", scope }) });
      return { status: res.status, body: (await res.json()) as Record<string, unknown> };
    };
    for (const uris of [["https://other.example/connected"], ["http://localhost:5173/connected"], ["https://other.example/connected", "http://localhost:5173/connected"]]) {
      const r = await register(uris);
      expect([uris, r.status]).toEqual([uris, 201]);
      expect(r.body.redirect_uris).toEqual(uris);
      expect(r.body.client_secret).toBeUndefined();
    }
    expect((await register(["http://other.example/connected"])).status).toBe(400);
    expect((await register(["https://other.example/connected"], "notes:everything")).status).toBe(400);
  });
});
