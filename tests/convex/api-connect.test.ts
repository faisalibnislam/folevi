// What another service needs to connect with one token (convex/lib/apps/connect.ts, convex/webhooks.ts): who the
// token belongs to, its own webhooks (made, listed and removed by it, gone with it), events a receiver can put in
// order, and notes made from templates. Encrypted places never give up a template or make a readable copy.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import { join, para, person, PERSONAL, setup, teamWorkspace, ulid, type T } from "./helpers";
import { encryptScope, sealDoc } from "./e2ee-ai-helpers";

type Person = Awaited<ReturnType<typeof person>>;

const HOOK = "https://hooks.example.com/in";
const ALL = ["notes:read", "notes:write", "notes:edit", "tasks:read", "tasks:write"];

let sent: { url: string; headers: Headers; body: string }[] = [];
let reply: (n: number) => number = () => 200;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-27T09:00:00Z"));
  sent = [];
  reply = () => 200;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("https://dns.google/resolve")) return new Response(JSON.stringify({ Status: 0, Answer: url.includes("type=AAAA") ? [] : [{ type: 1, data: "93.184.216.34" }] }), { status: 200 });
      if (!url.startsWith("https://hooks.")) return new Response("not found", { status: 404 });
      sent.push({ url, headers: new Headers(init?.headers), body: String(init?.body ?? "") });
      return new Response("ok", { status: reply(sent.length) });
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const settle = (t: T) => t.finishAllScheduledFunctions(vi.runAllTimers);
const events = () => sent.map((s) => JSON.parse(s.body) as { id: string; type: string; sequence: number; createdAt: string; data: Record<string, unknown> });

async function token(who: Person, opts: { scopes?: string[]; personal?: boolean; workspaceIds?: string[]; expiresInDays?: number | null; name?: string } = {}) {
  const made = await who.as.mutation(api.apiTokens.create, {
    name: opts.name ?? "Connection",
    scopes: opts.scopes ?? ALL,
    personal: opts.personal ?? true,
    workspaceIds: opts.workspaceIds ?? [],
    expiresInDays: opts.expiresInDays === undefined ? null : opts.expiresInDays,
  });
  return made.token;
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

/** A page (or a template) with these lines, as the app makes it. */
async function page(who: Person, title: string, lines: string[], opts: { kind?: "document" | "template"; scope?: Person["scope"] } = {}) {
  const id = ulid();
  await who.as.mutation(api.sync.push, {
    scope: opts.scope ?? PERSONAL,
    deviceId: "device-connect",
    ops: [
      { opId: ulid(), kind: "document.create", document: { id, parentDocumentId: null, folderId: null, kind: opts.kind ?? "document", title, icon: null } },
      ...lines.map((text, i) => ({ opId: ulid(), kind: "block.upsert", documentId: id, block: para(ulid(), text, String.fromCharCode(80 + i)), baseRevision: null, fields: ["content", "position"] })),
    ] as never,
  });
  return id;
}

async function revoke(who: Person, name: string) {
  const row = (await who.as.query(api.apiTokens.list, {})).find((x) => x.name === name)!;
  await who.as.mutation(api.apiTokens.revoke, { tokenId: row.id });
}

/** The one token there is expires this long from now. */
const expireIn = (t: T, ms: number) =>
  t.run(async (ctx) => {
    await ctx.db.patch((await ctx.db.query("apiTokens").first())!._id, { expiresAt: Date.now() + ms });
  });

/** Time passing a second at a time, with what falls due in it finished before the next. */
async function pass(t: T, seconds: number) {
  for (let i = 0; i < seconds; i++) {
    await vi.advanceTimersByTimeAsync(1000);
    await t.finishInProgressScheduledFunctions();
  }
}

describe("GET /me", () => {
  test("says whose token it is, with any scope, and nothing private", async () => {
    const t = setup();
    const a = await person(t, "me-a@example.com");
    const b = await person(t, "me-b@example.com");
    const one = await call(t, await token(a, { scopes: ["tasks:read"] }), "GET", "/me");
    expect(one.status).toBe(200);
    expect(one.json).toEqual({ id: a.profileId, name: expect.any(String) });
    expect(JSON.stringify(one.json)).not.toContain("me-a@example.com");
    expect((await call(t, await token(b), "GET", "/me")).json.id).toBe(b.profileId);
    expect((await call(t, "fvpat_nope", "GET", "/me")).status).toBe(401);
  });
});

describe("a token's own webhooks", () => {
  test("made, listed and removed by the token; the secret is shown once and signs what's sent", async () => {
    const t = setup();
    const a = await person(t, "hook-own@example.com");
    const raw = await token(a);
    const made = await call(t, raw, "POST", "/webhooks", { url: HOOK, events: ["note.created", "note.deleted"] });
    expect(made.status).toBe(201);
    expect(made.json).toMatchObject({ url: HOOK, events: ["note.created", "note.deleted"], places: [{ id: "personal", name: "Personal" }], enabled: true });
    expect(made.json.secret).toMatch(/^whsec_/);

    const listed = await call(t, raw, "GET", "/webhooks");
    expect(listed.json.data).toHaveLength(1);
    expect(listed.json.data[0]).toMatchObject({ id: made.json.id, url: HOOK, enabled: true });
    expect(JSON.stringify(listed.json)).not.toContain("whsec_");

    await page(a, "Brief", ["Hello"]);
    await settle(t);
    expect(events().map((e) => e.type)).toEqual(["note.created"]);
    const [stamp, mac] = sent[0]!.headers.get("folevi-signature")!.split(",").map((p) => p.split("=")[1]!);
    const { createHmac } = await import("node:crypto");
    expect(mac).toBe(createHmac("sha256", made.json.secret as string).update(`${stamp}.${sent[0]!.body}`).digest("hex"));

    const gone = await call(t, raw, "DELETE", `/webhooks/${made.json.id}`);
    expect(gone.status).toBe(200);
    expect((await call(t, raw, "GET", "/webhooks")).json.data).toEqual([]);
    expect((await call(t, raw, "DELETE", `/webhooks/${made.json.id}`)).status).toBe(404);
    await page(a, "After", ["Quiet"]);
    await settle(t);
    expect(sent).toHaveLength(1);
  });

  test("it can't see or remove one made in Settings, by another token or by someone else", async () => {
    const t = setup();
    const a = await person(t, "hook-sep@example.com");
    const b = await person(t, "hook-sep-b@example.com");
    const settings = await a.as.mutation(api.webhooks.create, { url: HOOK, events: ["note.created"], personal: true, workspaceIds: [] });
    const first = await token(a, { name: "First" });
    const second = await token(a, { name: "Second" });
    const mine = await call(t, first, "POST", "/webhooks", { url: `${HOOK}/first`, events: ["note.created"] });
    const theirs = await token(b);
    for (const other of [second, theirs]) {
      expect((await call(t, other, "GET", "/webhooks")).json.data).toEqual([]);
      expect((await call(t, other, "DELETE", `/webhooks/${mine.json.id}`)).status).toBe(404);
    }
    expect((await call(t, first, "DELETE", `/webhooks/${settings.id}`)).status).toBe(404);
    // The person sees both in Settings.
    expect(await a.as.query(api.webhooks.list, {})).toHaveLength(2);
  });

  test("it hears only what the token may read, in the token's places", async () => {
    const t = setup();
    const a = await person(t, "hook-reach@example.com");
    const { workspaceId } = await teamWorkspace(a, "Studio");
    const tasks = await token(a, { scopes: ["tasks:read"], name: "Tasks" });
    expect((await call(t, tasks, "POST", "/webhooks", { url: HOOK, events: ["task.created", "note.created"] })).status).toBe(403);
    expect((await call(t, tasks, "POST", "/webhooks", { url: HOOK, events: ["comment.created"] })).status).toBe(403);
    expect((await call(t, tasks, "POST", "/webhooks", { url: HOOK, events: ["task.created"], places: [workspaceId] })).status).toBe(403);
    expect((await call(t, tasks, "POST", "/webhooks", { url: HOOK, events: ["task.created"] })).status).toBe(201);
    const writer = await token(a, { scopes: ["notes:write"], name: "Writer" });
    expect((await call(t, writer, "POST", "/webhooks", { url: HOOK, events: ["note.created"] })).status).toBe(403);
    // Left out, its places are the token's.
    const both = await token(a, { workspaceIds: [workspaceId], name: "Both" });
    expect((await call(t, both, "POST", "/webhooks", { url: HOOK, events: ["note.created"] })).json.places.map((p: { id: string }) => p.id)).toEqual(["personal", workspaceId]);
    expect((await call(t, both, "POST", "/webhooks", { url: HOOK, events: ["note.created"], places: [workspaceId] })).json.places).toEqual([{ id: workspaceId, name: "Studio" }]);
    for (const body of [{ url: "http://hooks.example.com/x", events: ["note.created"] }, { url: "https://10.0.0.1/x", events: ["note.created"] }, { url: HOOK, events: [] }, { url: HOOK, events: ["note.exploded"] }, { url: HOOK, events: ["note.created"], places: [] }, { events: ["note.created"] }]) {
      expect((await call(t, both, "POST", "/webhooks", body)).status, JSON.stringify(body)).toBe(422);
    }
  });

  test("revoking the token removes them at once, with what was waiting; an expired token's stop", async () => {
    const t = setup();
    const a = await person(t, "hook-revoke@example.com");
    const raw = await token(a, { name: "Gone" });
    await call(t, raw, "POST", "/webhooks", { url: HOOK, events: ["note.created"] });
    await page(a, "Waiting", ["x"]);
    await revoke(a, "Gone");
    await settle(t);
    expect(sent).toEqual([]);
    for (const table of ["webhooks", "webhookPlaces", "webhookDeliveries", "webhookAttempts"] as const) expect(await t.run(async (ctx) => await ctx.db.query(table).collect()), table).toEqual([]);

    const short = await token(a, { name: "Short", expiresInDays: 30 });
    await call(t, short, "POST", "/webhooks", { url: HOOK, events: ["note.created"] });
    await expireIn(t, -1);
    await page(a, "Too late", ["x"]);
    await settle(t);
    expect(sent).toEqual([]);
  });

  test("a retry already waiting when the token expires isn't sent", async () => {
    const t = setup();
    const a = await person(t, "hook-expire@example.com");
    const raw = await token(a, { expiresInDays: 30 });
    await call(t, raw, "POST", "/webhooks", { url: HOOK, events: ["note.created"] });
    reply = () => 500;
    await expireIn(t, 5 * 60_000);
    await page(a, "Nearly", ["x"]);
    await pass(t, 100);
    await settle(t);
    // The first try and the one a minute later; the third, ten minutes on, is past the expiry.
    expect(sent).toHaveLength(2);
  });

  test("a retried request makes one webhook and gets the same secret, which is never kept in the clear", async () => {
    const t = setup();
    const a = await person(t, "hook-idem@example.com");
    const raw = await token(a);
    const body = { url: HOOK, events: ["note.created"] };
    const first = await call(t, raw, "POST", "/webhooks", body, { "idempotency-key": "setup-1" });
    const again = await call(t, raw, "POST", "/webhooks", body, { "idempotency-key": "setup-1" });
    expect(again.status).toBe(201);
    expect(again.json).toEqual(first.json);
    expect((await call(t, raw, "GET", "/webhooks")).json.data).toHaveLength(1);
    const kept = await t.run(async (ctx) => JSON.stringify([await ctx.db.query("apiRequests").collect(), await ctx.db.query("webhooks").collect()]));
    expect(kept).not.toContain((first.json.secret as string).slice(6));
  });

  test("the app's own device token can't set one up", async () => {
    const t = setup();
    const a = await person(t, "hook-device@example.com");
    const { token: raw } = await a.as.mutation(api.apiTokens.ensureDevice, { deviceId: "device-0001", family: "iPhone", model: "iPhone" });
    expect((await call(t, raw!, "POST", "/webhooks", { url: HOOK, events: ["note.created"] })).status).toBe(403);
  });
});

describe("the order of events", () => {
  test("each endpoint's sequence only goes up, and a retry keeps its own", async () => {
    const t = setup();
    const a = await person(t, "order@example.com");
    const raw = await token(a);
    await call(t, raw, "POST", "/webhooks", { url: HOOK, events: ["note.created", "note.updated", "note.deleted"] });
    const id = await page(a, "First", ["one"]);
    // The first event fails once, so it arrives again after the later ones.
    reply = (n) => (n === 1 ? 500 : 200);
    await pass(t, 33);
    expect(sent).toHaveLength(1);
    await a.as.mutation(api.documents.moveToTrash, { documentId: id });
    await pass(t, 3);
    await settle(t);
    const got = events();
    const created = got.filter((e) => e.type === "note.created");
    const deleted = got.find((e) => e.type === "note.deleted")!;
    expect(created).toHaveLength(2);
    expect(created[0]!.id).toBe(created[1]!.id);
    expect(created[0]!.sequence).toBe(created[1]!.sequence);
    expect(Number.isInteger(deleted.sequence)).toBe(true);
    expect(deleted.sequence).toBeGreaterThan(created[0]!.sequence);
    expect(got.indexOf(deleted)).toBeLessThan(got.lastIndexOf(created[1]!));
  });

  test("webhooks from before count from 1, and a test event counts too", async () => {
    const t = setup();
    const a = await person(t, "order-old@example.com");
    const { id } = await a.as.mutation(api.webhooks.create, { url: HOOK, events: ["note.created"], personal: true, workspaceIds: [] });
    await a.as.mutation(api.webhooks.sendTest, { webhookId: id });
    await settle(t);
    await page(a, "Next", ["x"]);
    await settle(t);
    expect(events().map((e) => e.sequence)).toEqual([1, 2]);
  });
});

describe("notes from templates", () => {
  test("a folder for a client, and a note from the person's template in it", async () => {
    const t = setup();
    const a = await person(t, "tpl@example.com");
    const template = await page(a, "Kick-off", ["Goals", "Dates"], { kind: "template" });
    await page(a, "Ordinary", ["Not a template"]);
    const raw = await token(a);
    const list = await call(t, raw, "GET", "/templates");
    expect(list.json.data.find((x: { id: string }) => x.id === template)).toEqual({ id: template, title: "Kick-off", place: { id: "personal", name: "Personal" } });
    expect(list.json.data.map((x: { title: string }) => x.title)).not.toContain("Ordinary");
    expect(list.json.data.some((x: { id: string; place: unknown }) => x.id.startsWith("builtin:") && x.place === null)).toBe(true);

    const folder = await call(t, raw, "POST", "/folders", { name: "Acme" });
    expect(folder.status).toBe(201);
    const made = await call(t, raw, "POST", "/notes", { title: "Acme kick-off", templateId: template, folderId: folder.json.folderId }, { "idempotency-key": "acme" });
    expect(made.status).toBe(201);
    expect(made.json).toMatchObject({ title: "Acme kick-off", place: { id: "personal", name: "Personal" }, inInbox: false });
    const again = await call(t, raw, "POST", "/notes", { title: "Acme kick-off", templateId: template, folderId: folder.json.folderId }, { "idempotency-key": "acme" });
    expect(again.json.id).toBe(made.json.id);
    const read = await call(t, raw, "GET", `/notes/${made.json.id}`);
    expect(read.json).toMatchObject({ title: "Acme kick-off", folder: { id: folder.json.folderId, name: "Acme" } });
    expect(read.json.markdown).toContain("Goals");
    expect(read.json.markdown).toContain("Dates");
  });

  test("a built-in template works by its id, and not once an admin turned it off", async () => {
    const t = setup();
    const a = await person(t, "tpl-builtin@example.com");
    const raw = await token(a);
    const made = await call(t, raw, "POST", "/notes", { title: "Monday", templateId: "builtin:daily-page" });
    expect(made.status).toBe(201);
    expect((await call(t, raw, "GET", `/notes/${made.json.id}`)).json.markdown).toContain("Intentions");
    await t.run(async (ctx) => {
      await ctx.db.insert("builtInTemplates", { key: "daily-page", name: "Daily Page", description: "", icon: "sun", enabled: false, rank: "V", updatedAt: Date.now() });
    });
    expect((await call(t, raw, "GET", "/templates")).json.data.map((x: { id: string }) => x.id)).not.toContain("builtin:daily-page");
    expect((await call(t, raw, "POST", "/notes", { title: "Tuesday", templateId: "builtin:daily-page" })).status).toBe(404);
  });

  test("only templates of the token's places the person can read, and only real ones", async () => {
    const t = setup();
    const owner = await person(t, "tpl-owner@example.com");
    const member = await person(t, "tpl-member@example.com");
    const { workspaceId, scope } = await teamWorkspace(owner, "Board");
    await join(t, owner, member, "tpl-member@example.com", workspaceId, "editor");
    const shared = await page(owner, "Shared", ["ok"], { kind: "template", scope });
    const closed = await page(owner, "Closed", ["secret"], { kind: "template", scope });
    await owner.as.mutation(api.sharing.setAccessMode, { documentId: closed, mode: "restricted" });
    const note = await page(member, "Mine", ["x"]);
    const raw = await token(member, { workspaceIds: [workspaceId] });
    const personalOnly = await token(member, { name: "Personal" });
    const ids = (await call(t, raw, "GET", "/templates")).json.data.map((x: { id: string }) => x.id);
    expect(ids).toContain(shared);
    expect(ids).not.toContain(closed);
    expect((await call(t, personalOnly, "GET", "/templates")).json.data.map((x: { id: string }) => x.id)).not.toContain(shared);
    expect((await call(t, raw, "POST", "/notes", { title: "a", templateId: shared, place: workspaceId })).status).toBe(201);
    for (const [who, templateId] of [[raw, closed], [raw, note], [raw, "01NOPE0000000000000000000"], [personalOnly, shared]] as const) expect((await call(t, who, "POST", "/notes", { title: "b", templateId })).status, templateId).toBe(404);
    expect((await call(t, await token(member, { scopes: ["tasks:read"], name: "T" }), "GET", "/templates")).status).toBe(403);
    expect((await call(t, await token(member, { scopes: ["notes:read"], name: "R" }), "POST", "/notes", { title: "c", templateId: "builtin:daily-page" })).status).toBe(403);
  });

  test("a note needs Markdown or a template, never both", async () => {
    const t = setup();
    const a = await person(t, "tpl-body@example.com");
    const raw = await token(a);
    for (const body of [{ title: "x" }, { title: "x", markdown: "y", templateId: "builtin:daily-page" }, { title: "x", templateId: "builtin:daily-page", inInbox: true }, { templateId: "builtin:daily-page" }]) expect((await call(t, raw, "POST", "/notes", body)).status, JSON.stringify(body)).toBe(422);
    expect((await call(t, raw, "POST", "/notes", { title: "x", markdown: "" })).status).toBe(201);
    expect((await call(t, raw, "POST", "/notes", { title: "x", templateId: "builtin:daily-page", folderId: "nope" })).status).toBe(404);
  });

  test("an encrypted place: its templates aren't listed or used, and no readable note is made there", async () => {
    const t = setup();
    const a = await person(t, "tpl-sealed@example.com");
    const template = await page(a, "Private plan", ["secret words"], { kind: "template" });
    const { workspaceId } = await teamWorkspace(a, "Open");
    const raw = await token(a, { workspaceIds: [workspaceId] });
    await encryptScope(t, a, { switches: { apps: true } });
    // One always encrypted on its own, in a place that isn't.
    const locked = await page(a, "Locked plan", ["more secret words"], { kind: "template", scope: { kind: "workspace", workspaceId } });
    await sealDoc(t, locked, { locked: true });
    expect((await call(t, raw, "GET", "/templates")).json.data.map((x: { id: string }) => x.id)).not.toContain(locked);
    expect((await call(t, raw, "POST", "/notes", { title: "Out", templateId: locked, place: workspaceId })).status).toBe(404);
    const before = await t.run(async (ctx) => (await ctx.db.query("documents").collect()).length);
    expect((await call(t, raw, "GET", "/templates")).json.data.map((x: { id: string }) => x.id)).not.toContain(template);
    expect((await call(t, raw, "POST", "/notes", { title: "Out", templateId: template, place: workspaceId })).status).toBe(404);
    const refused = await call(t, raw, "POST", "/notes", { title: "In", templateId: "builtin:daily-page", place: "personal" });
    expect(refused.status).toBe(409);
    expect(refused.json.error.code).toBe("e2ee_device_only");
    expect(await t.run(async (ctx) => (await ctx.db.query("documents").collect()).length)).toBe(before);
  });
});

test("an expired or revoked token's webhook check doesn't touch the ones made in Settings", async () => {
  const t = setup();
  const a = await person(t, "hook-settings@example.com");
  await a.as.mutation(api.webhooks.create, { url: HOOK, events: ["note.created"], personal: true, workspaceIds: [] });
  await token(a, { name: "Other" });
  await revoke(a, "Other");
  await page(a, "Still", ["x"]);
  await settle(t);
  expect(events()).toHaveLength(1);
});
