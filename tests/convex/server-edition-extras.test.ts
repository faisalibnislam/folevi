// Folevi Server, the parts finished after the first backend build (docs/self-hosting/CONTRACT.md §7.1, §8):
// guests limited to what's shared with them, Google sign-in with the owner's keys, cover photos from the
// owner's Unsplash key or through Folevi Connect, email to note from the owner's mailbox (IMAP), and the
// approve page's "too many servers" answer. With FOLEVI_EDITION unset, Folevi Cloud behaves as before.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ulid } from "@folevi/editor-schema";
import { readNoteEmail } from "@folevi/email";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { sha256Hex } from "../../convex/lib/crypto";
import { parseRawEmail } from "../../convex/lib/mime";
import { inWorkspace, join, para, person, PERSONAL, setup, type T } from "./helpers";

process.env.BETTER_AUTH_SECRET ??= "test-secret-".repeat(4); // gitleaks:allow (a fake secret for tests)

const ENV = ["FOLEVI_EDITION", "FOLEVI_SETUP_TOKEN_HASH", "FOLEVI_CONNECT_TOKEN", "FOLEVI_CONNECT_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "UNSPLASH_ACCESS_KEY", "CONNECT_SERVICE_KEY"] as const;
const SETUP_TOKEN = "setup-code-for-tests-0123456789"; // gitleaks:allow (a fake setup code)
const ORIGIN = "http://app.localhost:3000";
let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
  for (const k of ENV) delete process.env[k];
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    const data = (e as { data?: { code?: string } }).data;
    return data?.code ?? String((e as Error).message);
  }
  return "ok";
}

async function ownedServer(t: T, email = "owner@example.com") {
  process.env.FOLEVI_EDITION = "server";
  process.env.FOLEVI_SETUP_TOKEN_HASH = await sha256Hex(SETUP_TOKEN);
  const owner = await person(t, email);
  await owner.as.mutation(api.server.claimOwner, { setupToken: SETUP_TOKEN });
  return owner;
}

const newNote = (id = ulid()) => ({ opId: ulid(), kind: "document.create", document: { id, parentDocumentId: null, folderId: null, kind: "document", title: "Mine", icon: null } });

const personalDocs = (t: T, profileId: string) =>
  t.run(async (ctx) => await ctx.db.query("documents").withIndex("by_owner_trash_title", (q) => q.eq("ownerProfileId", profileId as Id<"profiles">)).collect());

// ---------------------------------------------------------------------------------------------------
// Guests
// ---------------------------------------------------------------------------------------------------

describe("Folevi Server: guests use only what's shared with them", () => {
  test("a guest makes nothing of their own: notes, folders, tasks, workspaces, email to note", async () => {
    const t = setup();
    const owner = await ownedServer(t);
    const g = await person(t, "guest@example.com");
    const before = await personalDocs(t, g.profileId);
    expect(before.length).toBeGreaterThan(0);
    await owner.as.mutation(api.serverAdmin.setRole, { userId: g.profileId, role: "guest" });
    const me = await g.as.query(api.users.me, {});
    expect(me.state === "ready" && me.profile.serverGuest).toBe(true);

    expect(await codeOf(g.as.mutation(api.documents.create, { scope: PERSONAL, title: "x" }))).toBe("guest_read_only");
    const [made] = await g.as.mutation(api.sync.push, { scope: PERSONAL, deviceId: "guest-device", ops: [newNote()] as never });
    expect(made).toMatchObject({ status: "rejected", error: { code: "guest_read_only", message: "Guests can only use what's shared with them." } });
    expect(await codeOf(g.as.mutation(api.organization.createFolder, { scope: PERSONAL, name: "Mine" }))).toBe("guest_read_only");
    expect(await codeOf(g.as.mutation(api.tasks.quickAdd, { scope: PERSONAL, title: "Buy milk", today: "2026-12-03" }))).toBe("guest_read_only");
    expect(await codeOf(g.as.mutation(api.workspaces.createTeamWorkspace, { name: "Mine" }))).toBe("guest_read_only");
    expect(await codeOf(g.as.mutation(api.emailNotes.create, {}))).toBe("guest_read_only");
    // Notes kept from before stay readable, not changeable.
    const old = before[0]!;
    expect((await g.as.query(api.documents.get, { documentId: old.publicId }))!.access).toBe("read");
    expect((await personalDocs(t, g.profileId)).length).toBe(before.length);
  });

  test("a guest opens, comments on and (when allowed) edits what's shared, and works in a workspace they belong to", async () => {
    const t = setup();
    const owner = await ownedServer(t);
    const g = await person(t, "guest2@example.com");
    await owner.as.mutation(api.serverAdmin.setRole, { userId: g.profileId, role: "guest" });
    const shared = ulid();
    await owner.as.mutation(api.sync.push, { scope: PERSONAL, deviceId: "owner-device", ops: [newNote(shared)] as never });
    await owner.as.mutation(api.sharing.grant, { documentId: shared, email: "guest2@example.com", role: "editor" });
    expect((await g.as.query(api.documents.get, { documentId: shared }))!.access).toBe("write");
    const [edit] = await g.as.mutation(api.sync.push, {
      scope: PERSONAL,
      deviceId: "guest-device",
      ops: [{ opId: ulid(), kind: "block.upsert", documentId: shared, block: para(ulid(), "From the guest"), baseRevision: null, fields: ["content", "position"] }] as never,
    });
    expect(edit!.status).toBe("applied");
    await g.as.mutation(api.comments.create, { documentId: shared, body: [{ type: "text", text: "Looks good" }] });
    // A workspace they were invited into: what they may do there follows the role they were given.
    const { id } = await owner.as.mutation(api.workspaces.createTeamWorkspace, { name: "Family" });
    await join(t, owner, g, "guest2@example.com", id, "editor");
    const [inTeam] = await g.as.mutation(api.sync.push, { scope: inWorkspace(id), deviceId: "guest-device", ops: [newNote()] as never });
    expect(inTeam!.status).toBe("applied");
  });

  test("someone invited as a guest gets no starter notes", async () => {
    const t = setup();
    const owner = await ownedServer(t);
    const inv = await owner.as.mutation(api.serverAdmin.invite, { email: "visitor@example.com", role: "guest" });
    await t.mutation(internal.server.spendInviteAtSignUp, { inviteToken: inv.token, email: "visitor@example.com" });
    const v = await person(t, "visitor@example.com");
    expect(await personalDocs(t, v.profileId)).toEqual([]);
    await v.as.mutation(api.users.completeOnboardingStep, { step: "uses", useCases: ["journal"] });
    expect(await personalDocs(t, v.profileId)).toEqual([]);
  });

  test("Folevi Cloud: the flag means nothing", async () => {
    const t = setup();
    const p = await person(t, "cloud-guest@example.com");
    await t.run(async (ctx) => ctx.db.patch(p.profileId as Id<"profiles">, { serverGuest: true }));
    const me = await p.as.query(api.users.me, {});
    expect(me.state === "ready" && "serverGuest" in me.profile).toBe(false);
    const [made] = await p.as.mutation(api.sync.push, { scope: PERSONAL, deviceId: "cloud-device", ops: [newNote()] as never });
    expect(made!.status).toBe("applied");
    await p.as.mutation(api.workspaces.createTeamWorkspace, { name: "Still fine" });
  });
});

// ---------------------------------------------------------------------------------------------------
// Google sign-in with the owner's keys
// ---------------------------------------------------------------------------------------------------

const googleStart = (t: T) =>
  t.fetch("/api/auth/sign-in/social", { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ provider: "google", callbackURL: "/documents" }) });

describe("Folevi Server: Google sign-in with the owner's keys", () => {
  test("off until turned on with keys; then Better Auth sends people to Google with the owner's client id", async () => {
    const t = setup();
    const owner = await ownedServer(t);
    expect((await t.query(api.server.info, {})).signIn.google).toBe(false);
    expect((await googleStart(t)).status).toBe(404);
    // Keys in the environment don't turn it on by themselves on a server.
    process.env.GOOGLE_CLIENT_ID = "env-client.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "env-secret"; // gitleaks:allow (a fake secret)
    expect((await googleStart(t)).status).toBe(404);
    await owner.as.mutation(api.serverAdmin.updateSettings, { patch: { signIn: { google: true }, google: { clientId: "owner-client.apps.googleusercontent.com", clientSecret: "owner-secret" } } }); // gitleaks:allow (a fake secret)
    expect((await t.query(api.server.info, {})).signIn.google).toBe(true);
    expect(await t.query(api.signInOptions.options, {})).toMatchObject({ google: true, apple: false });
    const res = await googleStart(t);
    expect(res.status).toBe(200);
    const url = new URL(((await res.json()) as { url: string }).url);
    expect(url.hostname).toBe("accounts.google.com");
    expect(url.searchParams.get("client_id")).toBe("owner-client.apps.googleusercontent.com");
  });

  test("turned off again: refused, whatever keys are saved", async () => {
    const t = setup();
    const owner = await ownedServer(t);
    await owner.as.mutation(api.serverAdmin.updateSettings, { patch: { signIn: { google: true }, google: { clientId: "owner-client.apps.googleusercontent.com", clientSecret: "owner-secret" } } }); // gitleaks:allow (a fake secret)
    await owner.as.mutation(api.serverAdmin.updateSettings, { patch: { signIn: { google: false } } });
    expect((await googleStart(t)).status).toBe(404);
    expect(await t.query(api.signInOptions.options, {})).toMatchObject({ google: false });
    expect((await t.query(api.server.info, {})).signIn.google).toBe(false);
  });

  test("with sign-in on and no saved keys, the environment's keys are used", async () => {
    const t = setup();
    const owner = await ownedServer(t);
    await owner.as.mutation(api.serverAdmin.updateSettings, { patch: { signIn: { google: true } } });
    expect((await googleStart(t)).status).toBe(404);
    process.env.GOOGLE_CLIENT_ID = "env-client.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "env-secret"; // gitleaks:allow (a fake secret)
    const res = await googleStart(t);
    expect(new URL(((await res.json()) as { url: string }).url).searchParams.get("client_id")).toBe("env-client.apps.googleusercontent.com");
  });

  test("Folevi Cloud: Google comes from the environment, as before", async () => {
    const t = setup();
    expect((await googleStart(t)).status).toBe(404);
    process.env.GOOGLE_CLIENT_ID = "cloud-client.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "cloud-secret"; // gitleaks:allow (a fake secret)
    expect(await t.query(api.signInOptions.options, {})).toMatchObject({ google: true });
    const res = await googleStart(t);
    expect(new URL(((await res.json()) as { url: string }).url).searchParams.get("client_id")).toBe("cloud-client.apps.googleusercontent.com");
  });
});

// ---------------------------------------------------------------------------------------------------
// Cover photos
// ---------------------------------------------------------------------------------------------------

function unsplashStub() {
  const calls: { url: string; auth: string | null }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      calls.push({ url, auth: new Headers(init?.headers).get("authorization") });
      const photo = { id: "abc123", width: 10, height: 10, color: "#aabbcc", urls: { regular: "https://images.unsplash.com/r", small: "https://images.unsplash.com/s" }, links: { html: "https://unsplash.com/photos/abc123" }, user: { name: "Ana", links: { html: "https://unsplash.com/@ana" } } };
      const body = url.includes("/search/") ? { results: [photo], total_pages: 1 } : [photo];
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}

describe("Folevi Server: cover photos", () => {
  test("off by default: photo search is hidden", async () => {
    const t = setup();
    const owner = await ownedServer(t);
    process.env.UNSPLASH_ACCESS_KEY = "cloud-key"; // gitleaks:allow (a fake key; ignored on a server)
    expect(await t.query(api.unsplash.available, {})).toBe(false);
    expect(await owner.as.action(api.unsplash.search, { query: "cat" })).toEqual({ configured: false });
    expect((await t.query(api.server.info, {})).features).toMatchObject({ covers: false });
  });

  test("the owner's Unsplash key", async () => {
    const t = setup();
    const owner = await ownedServer(t);
    await owner.as.mutation(api.serverAdmin.updateSettings, { patch: { covers: { mode: "unsplash", unsplashKey: "owner-unsplash-key" } } }); // gitleaks:allow (a fake key)
    expect(await t.query(api.unsplash.available, {})).toBe(true);
    expect((await t.query(api.server.info, {})).features).toMatchObject({ covers: true });
    const calls = unsplashStub();
    const r = await owner.as.action(api.unsplash.search, { query: "cat" });
    expect(r).toMatchObject({ configured: true, photos: [{ id: "abc123" }] });
    expect(calls[0]!.url).toMatch(/^https:\/\/api\.unsplash\.com\/search\/photos\?/);
    expect(calls[0]!.auth).toBe("Client-ID owner-unsplash-key");
  });

  test("through Folevi Connect with the server's token", async () => {
    const t = setup();
    const owner = await ownedServer(t);
    await owner.as.mutation(api.serverAdmin.updateSettings, { patch: { covers: { mode: "folevi" } } });
    expect(await t.query(api.unsplash.available, {})).toBe(false);
    process.env.FOLEVI_CONNECT_TOKEN = "connect-token-for-tests"; // gitleaks:allow (a fake token)
    process.env.FOLEVI_CONNECT_URL = "https://connect.test";
    expect(await t.query(api.unsplash.available, {})).toBe(true);
    const calls = unsplashStub();
    expect(await owner.as.action(api.unsplash.search, { query: "" })).toMatchObject({ configured: true, photos: [{ id: "abc123" }] });
    await owner.as.action(api.unsplash.trackDownload, { photoId: "abc123" });
    expect(calls.map((c) => c.url)).toEqual(["https://connect.test/v1/unsplash/photos/random?count=24&content_filter=high", "https://connect.test/v1/unsplash/photos/abc123/download"]);
    expect(calls.every((c) => c.auth === "Bearer connect-token-for-tests")).toBe(true);
  });

  test("Folevi Cloud: the deployment's key, as before", async () => {
    const t = setup();
    const p = await person(t, "cloud-covers@example.com");
    expect(await t.query(api.unsplash.available, {})).toBe(false);
    process.env.UNSPLASH_ACCESS_KEY = "cloud-key"; // gitleaks:allow (a fake key)
    expect(await t.query(api.unsplash.available, {})).toBe(true);
    const calls = unsplashStub();
    await p.as.action(api.unsplash.search, { query: "" });
    expect(calls[0]).toEqual({ url: "https://api.unsplash.com/photos?per_page=24&page=1&order_by=popular", auth: "Client-ID cloud-key" });
  });
});

// ---------------------------------------------------------------------------------------------------
// Email to note from the owner's mailbox
// ---------------------------------------------------------------------------------------------------

const IMAP = { host: "imap.example.com", port: 993, username: "notes@example.com", password: "imap-password", folder: "INBOX" }; // gitleaks:allow (a fake password)

describe("Folevi Server: email to note from the owner's mailbox", () => {
  test("off by default: no address, nothing polled, and the test says so", async () => {
    const t = setup();
    const owner = await ownedServer(t);
    expect(await codeOf(owner.as.mutation(api.emailNotes.create, {}))).toBe("forbidden");
    expect((await t.query(api.server.info, {})).features).toMatchObject({ emailIn: false });
    await t.mutation(internal.emailIn.tick, {});
    expect(await t.run(async (ctx) => await ctx.db.query("systemSettings").withIndex("by_key", (q) => q.eq("key", "server.emailIn")).unique())).toBeNull();
    expect(await owner.as.action(api.serverAdmin.testEmailIn, {})).toEqual({ ok: false, error: "Email to note is off on this server." });
    await owner.as.mutation(api.serverAdmin.updateSettings, { patch: { emailIn: { mode: "folevi" } } });
    expect((await owner.as.action(api.serverAdmin.testEmailIn, {})).error).toMatch(/isn't available yet/);
    const member = await person(t, "member@example.com");
    expect(await codeOf(member.as.action(api.serverAdmin.testEmailIn, {}))).toBe("not_found");
  });

  test("with IMAP: the address is the mailbox's plus the token; the cron starts one poll at a time", async () => {
    vi.useFakeTimers();
    try {
      const t = setup();
      const owner = await ownedServer(t, "jane@example.com");
      await owner.as.mutation(api.serverAdmin.updateSettings, { patch: { emailIn: { mode: "imap", imap: IMAP } } });
      expect((await t.query(api.server.info, {})).features).toMatchObject({ emailIn: true });
      const { address } = await owner.as.mutation(api.emailNotes.create, {});
      expect(address).toMatch(/^notes\+n-[a-z0-9]{24}@example\.com$/);
      expect((await owner.as.query(api.emailNotes.status, {}))!.address).toBe(address);
      // The poll's settings come with the password (internal only); the public view never has it.
      expect(await t.query(internal.emailIn.imapSettings, {})).toEqual(IMAP);
      expect(JSON.stringify(await owner.as.query(api.serverAdmin.getSettings, {}))).not.toContain("imap-password");
      await t.mutation(internal.emailIn.tick, {});
      await t.mutation(internal.emailIn.tick, {});
      const scheduled = await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((f) => f.name.includes("emailInPoll")));
      expect(scheduled).toHaveLength(1);
      await t.mutation(internal.emailIn.finish, { mailbox: "m", uidValidity: "1", lastUid: 7, error: null });
      expect(await t.query(internal.emailIn.position, { mailbox: "m", uidValidity: "1" })).toBe(7);
      expect(await t.query(internal.emailIn.position, { mailbox: "m", uidValidity: "2" })).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  test("a raw message finds its person and becomes a note through the email-to-note pipeline", async () => {
    const t = setup();
    const owner = await ownedServer(t, "jane@example.com");
    await owner.as.mutation(api.serverAdmin.updateSettings, { patch: { emailIn: { mode: "imap", imap: IMAP } } });
    const { address } = await owner.as.mutation(api.emailNotes.create, {});
    const token = /\+n-([a-z0-9]+)@/.exec(address)![1]!;
    const raw = [
      "Authentication-Results: mx.example.com; spf=pass; dkim=pass; dmarc=pass header.from=example.com",
      "From: Jane <jane@example.com>",
      `To: ${address}`,
      "Subject: Groceries",
      "Message-ID: <g1@example.com>",
      "",
      "- eggs",
      "- milk",
    ].join("\r\n");
    const { message, recipients } = parseRawEmail(new TextEncoder().encode(raw));
    expect(await t.query(internal.emailIn.route, { recipients, fromAddress: "jane@example.com" })).toEqual([token]);
    // No token among the recipients: the sender's own account, when it has an address.
    expect(await t.query(internal.emailIn.route, { recipients: ["notes@example.com"], fromAddress: "Jane@Example.com" })).toEqual([token]);
    expect(await t.query(internal.emailIn.route, { recipients: ["notes@example.com"], fromAddress: "stranger@example.com" })).toEqual([]);
    const note = readNoteEmail(message)!;
    const args = { token, emailId: "imap:1:7", fromAddress: note.fromAddress, fromName: note.fromName, subject: note.subject, text: note.text, truncated: note.truncated, rfcMessageId: note.rfcMessageId, receivedAt: note.receivedAt, attachments: note.attachments, authentication: note.authentication };
    expect(await t.mutation(internal.emailNotes.receive, args)).toMatchObject({ outcome: "saved" });
    expect(await t.mutation(internal.emailNotes.receive, args)).toMatchObject({ outcome: "duplicate" });
    // Without the mail server's DMARC pass, nothing is saved.
    expect(await t.mutation(internal.emailNotes.receive, { ...args, emailId: "imap:1:8", rfcMessageId: null, authentication: null })).toMatchObject({ outcome: "rejected_unverified" });
  });
});

// ---------------------------------------------------------------------------------------------------
// Linking a server: the account's limit
// ---------------------------------------------------------------------------------------------------

describe("Folevi Cloud: approving a server link", () => {
  test("Connect's too_many_servers comes back as its own error", async () => {
    const t = setup();
    const p = await person(t, "linker@example.com");
    process.env.CONNECT_SERVICE_KEY = "connect-service-key-for-tests"; // gitleaks:allow (a fake key)
    process.env.FOLEVI_CONNECT_URL = "https://connect.test";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "too_many_servers" }), { status: 409 })));
    expect(await p.as.action(api.connect.approveLink, { code: "ABCD-1234" })).toEqual({ ok: false, error: "too_many_servers" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "conflict" }), { status: 409 })));
    expect(await p.as.action(api.connect.approveLink, { code: "ABCD-1234" })).toEqual({ ok: false, error: "failed" });
  });
});
