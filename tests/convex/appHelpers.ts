// Connected apps in tests: a grant and an access token, then POST /mcp as an app would call it.
import { createHash } from "node:crypto";
import { api, components } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { para, PERSONAL, ulid, type person, type T } from "./helpers";

type Person = Awaited<ReturnType<typeof person>>;

process.env.BETTER_AUTH_SECRET ??= "test-secret-".repeat(4);

export const CLIENT_ID = "claude-test-client";

export async function hashed(token: string) {
  return createHash("sha256").update(token).digest("base64url");
}

/** Registers the test client, saves `who`'s grant for it and issues an access token; returns the bearer value. */
export async function connect(t: T, who: Person, grant: { scopes?: string[]; personal?: boolean; workspaceIds?: string[]; includeShared?: boolean; createOnly?: boolean } = {}) {
  const exists = await t.run(async (ctx) => await ctx.runQuery(components.betterAuth.adapter.findOne, { model: "oauthClient", where: [{ field: "clientId", value: CLIENT_ID }] }));
  if (!exists) {
    await t.run(async (ctx) => {
      await ctx.runMutation(components.betterAuth.adapter.create, { input: { model: "oauthClient", data: { clientId: CLIENT_ID, name: "Claude", redirectUris: ["https://claude.ai/api/mcp/auth_callback"], createdAt: Date.now(), updatedAt: Date.now() } } });
    });
  }
  const scopes = grant.scopes ?? ["notes:read", "notes:write", "tasks:read", "tasks:write"];
  await who.as.mutation(api.mcp.saveGrant, { clientId: CLIENT_ID, scopes, personal: grant.personal ?? true, workspaceIds: grant.workspaceIds ?? [], includeShared: grant.includeShared ?? false, createOnly: grant.createOnly ?? false });
  const authSubject = await t.run(async (ctx) => (await ctx.db.get(who.profileId as Id<"profiles">))!.authSubject);
  const raw = `tok${ulid()}`;
  await t.run(async (ctx) => {
    await ctx.runMutation(components.betterAuth.adapter.create, {
      input: { model: "oauthAccessToken", data: { token: await hashed(raw), clientId: CLIENT_ID, userId: authSubject, scopes, expiresAt: Date.now() + 3_600_000, createdAt: Date.now() } },
    });
  });
  return `fvat_${raw}`;
}

let rpcId = 0;
export async function rpc(t: T, bearer: string | null, method: string, params: Record<string, unknown> = {}, extraHeaders: Record<string, string> = {}) {
  const res = await t.fetch("/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...extraHeaders },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text ? (JSON.parse(text) as { result?: Record<string, unknown>; error?: { code: number; message: string } }) : null };
}

export async function call(t: T, bearer: string, name: string, args: Record<string, unknown> = {}) {
  const r = await rpc(t, bearer, "tools/call", { name, arguments: args });
  const result = r.body?.result as { isError?: boolean; structuredContent?: Record<string, unknown>; content: { text: string }[] } | undefined;
  return { status: r.status, isError: result?.isError === true, data: result?.structuredContent ?? null, text: result?.content?.[0]?.text ?? "", raw: r };
}

export async function note(who: Person, title: string, lines: string[], scope = PERSONAL as Person["scope"], folderId: string | null = null) {
  const id = ulid();
  await who.as.mutation(api.sync.push, {
    scope,
    deviceId: "device-mcp",
    ops: [
      { opId: ulid(), kind: "document.create", document: { id, parentDocumentId: null, folderId, kind: "document", title, icon: null } },
      ...lines.map((text, i) => ({ opId: ulid(), kind: "block.upsert", documentId: id, block: para(ulid(), text, String.fromCharCode(80 + i)), baseRevision: null, fields: ["content", "position"] })),
    ] as never,
  });
  return id;
}

/** Everything an app can be given. */
export const ALL_SCOPES = ["notes:read", "notes:write", "notes:edit", "notes:share", "tasks:read", "tasks:write"];

/** The note's text as get_note shows it, without the wrapper that marks it as someone's words. */
export async function textOfNote(t: T, bearer: string, noteId: string): Promise<{ markdown: string; version: string; title: string; folder: string | null; tags: string[] }> {
  const r = await call(t, bearer, "get_note", { noteId });
  if (r.isError) throw new Error(r.text);
  const d = r.data as { markdown: string; version: string; title: string; folder: string | null; tags: string[] };
  return { ...d, markdown: d.markdown.replace(/^<[^>]+>\n?/, "").replace(/\n?<\/[^>]+>\s*$/, "").trim() };
}

/** Its lines as [id, text]. */
export async function linesOf(t: T, bearer: string, noteId: string): Promise<[string, string][]> {
  const r = await call(t, bearer, "get_note", { noteId, lines: true });
  if (r.isError) throw new Error(r.text);
  return [...String((r.data as { lines: string }).lines).matchAll(/^\s*\[([^\]]+)\] (.*)$/gm)].map((m) => [m[1]!, m[2]!]);
}
