// Connected apps asking to publish a note or invite someone: always waiting for the person, whatever their review
// setting; nothing opens and no email goes out before they accept.
import { describe, expect, test, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import { ALL_SCOPES, call, connect, note } from "./appHelpers";
import { join, person, setup, teamWorkspace, type T } from "./helpers";

process.env.FOLEVI_SERVER_SECRET ??= "a".repeat(64);

async function start(email: string) {
  const t = setup();
  const a = await person(t, email);
  return { t, a, bearer: await connect(t, a, { scopes: ALL_SCOPES }), id: await note(a, "Launch plan", ["public words"]) };
}
const open = async (t: T, url: string, password?: string) =>
  (await t.mutation(api.sharing.openPublicLink, { token: url.split("/s/")[1]!, serverSecret: process.env.FOLEVI_SERVER_SECRET!, clientKey: "test", ...(password ? { password } : {}) } as never)) as { status: string };
const emails = async (t: T) => await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((f) => f.name.includes("email")).length);

describe("publishing", () => {
  test("the link opens nothing until the person accepts, then opens the note; the address is kept nowhere", async () => {
    const { t, a, bearer, id } = await start("publish@example.com");
    const r = await call(t, bearer, "publish_note", { noteId: id });
    expect(r.isError, r.text).toBe(false);
    expect(r.data).toMatchObject({ proposed: true, status: "pending" });
    const url = r.data!.publicUrl as string;
    expect((await open(t, url)).status).not.toBe("ok");
    const [p] = await a.as.query(api.proposals.list, { now: Date.now() });
    expect(p).toMatchObject({ kind: "publish", summary: "Publish this note to the web. Anyone with the link can read it.", problem: null });
    expect(JSON.stringify(p)).not.toMatch(/hash/i);
    await a.as.mutation(api.proposals.accept, { proposalId: p!.id });
    expect((await open(t, url)).status).toBe("ok");
    const token = url.split("/s/")[1]!;
    const stored = JSON.stringify(await t.run(async (ctx) => [await ctx.db.query("mcpEvents").collect(), await ctx.db.query("proposals").collect(), await ctx.db.query("publicLinks").collect(), await ctx.db.query("notifications").collect()]));
    expect(stored).not.toContain(token);
    // Turning it off is at once, and never needs the address.
    const sharing = (await call(t, bearer, "get_sharing", { noteId: id })).data as { links: { linkId: string }[] };
    expect(sharing.links).toHaveLength(1);
    expect((await call(t, bearer, "stop_sharing", { noteId: id, linkId: sharing.links[0]!.linkId })).data).toMatchObject({ stopped: true });
    expect((await open(t, url)).status).not.toBe("ok");
  });

  test("a rejected or expired one never opens; a password and an end date are kept to", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { t, a, bearer, id } = await start("publish-no@example.com");
      const no = await call(t, bearer, "publish_note", { noteId: id });
      await a.as.mutation(api.proposals.reject, { proposalId: no.data!.proposalId as string });
      expect((await open(t, no.data!.publicUrl as string)).status).not.toBe("ok");
      const until = new Date(Date.now() + 60 * 60_000).toISOString();
      const yes = await call(t, bearer, "publish_note", { noteId: id, password: "secret-1", expiresAt: until });
      expect(yes.text).not.toContain("secret-1");
      await a.as.mutation(api.proposals.accept, { proposalId: yes.data!.proposalId as string });
      const url = yes.data!.publicUrl as string;
      expect((await open(t, url)).status).not.toBe("ok");
      expect((await open(t, url, "secret-1")).status).toBe("ok");
      expect((await call(t, bearer, "publish_note", { noteId: id, expiresAt: "2001-01-01T00:00:00Z" })).text).toMatch(/in the future/);
      const late = await call(t, bearer, "publish_note", { noteId: id, expiresAt: until });
      vi.setSystemTime(Date.now() + 2 * 60 * 60_000);
      expect((await open(t, url, "secret-1")).status).not.toBe("ok");
      await expect(a.as.mutation(api.proposals.accept, { proposalId: late.data!.proposalId as string })).rejects.toThrow(/end date has passed/);
    } finally {
      vi.useRealTimers();
    }
  });

  test("a retried request makes one proposal, and the address it gets last is the one that works", async () => {
    const { t, a, bearer, id } = await start("publish-retry@example.com");
    const send = async () => {
      const res = await t.fetch("/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${bearer}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "publish_note", arguments: { noteId: id } } }) });
      return ((await res.json()) as { result: { structuredContent: { publicUrl: string; proposalId: string } } }).result.structuredContent;
    };
    const first = await send();
    const second = await send();
    expect(second.proposalId).toBe(first.proposalId);
    await a.as.mutation(api.proposals.accept, { proposalId: second.proposalId });
    expect((await open(t, second.publicUrl)).status).toBe("ok");
    expect((await open(t, first.publicUrl)).status).not.toBe("ok");
  });
});

describe("inviting", () => {
  test("nobody hears of it until the person accepts; then it's shared as usual", async () => {
    const { t, a, bearer, id } = await start("invite@example.com");
    const friend = await person(t, "invite-friend@example.com");
    const before = await emails(t);
    const r = await call(t, bearer, "invite_to_note", { noteId: id, email: "Invite-Friend@example.com", role: "comment" });
    expect(r.data).toMatchObject({ proposed: true });
    expect(await friend.as.query(api.sharing.sharedWithMe, {})).toEqual([]);
    expect(await emails(t)).toBe(before);
    const [p] = await a.as.query(api.proposals.list, { now: Date.now() });
    expect(p!.summary).toBe("Share this note with invite-friend@example.com (can comment)");
    await a.as.mutation(api.proposals.accept, { proposalId: p!.id });
    expect((await friend.as.query(api.sharing.sharedWithMe, {}))[0]).toMatchObject({ id, role: "commenter" });
    const sharing = (await call(t, bearer, "get_sharing", { noteId: id })).data as { people: { personId: string; role: string }[] };
    expect(sharing.people).toMatchObject([{ role: "comment" }]);
    await call(t, bearer, "stop_sharing", { noteId: id, personId: sharing.people[0]!.personId });
    expect(await friend.as.query(api.sharing.sharedWithMe, {})).toEqual([]);
    for (const email of ["not-an-email", "invite@example.com"]) expect((await call(t, bearer, "invite_to_note", { noteId: id, email, role: "view" })).isError).toBe(true);
  });
});

describe("who may ask", () => {
  test("only with Share allowed, and only for notes the person can share", async () => {
    const { t, a, id } = await start("share-scope@example.com");
    const noShare = await connect(t, a, { scopes: ALL_SCOPES.filter((s) => s !== "notes:share") });
    for (const [tool, args] of [["publish_note", {}], ["invite_to_note", { email: "x@example.com", role: "view" }], ["get_sharing", {}], ["stop_sharing", { linkId: "x" }]] as const) {
      expect((await call(t, noShare, tool, { noteId: id, ...args })).status, tool).toBe(403);
    }
    const member = await person(t, "share-member@example.com");
    const ws = await teamWorkspace(a);
    await join(t, a, member, "share-member@example.com", ws.workspaceId, "editor");
    const team = await note(a, "Team", ["x"], ws.scope);
    const theirs = await connect(t, member, { scopes: ALL_SCOPES, workspaceIds: [ws.workspaceId], includeShared: true });
    // An editor can't publish a workspace page; the app can't ask for it either.
    expect((await call(t, theirs, "publish_note", { noteId: team })).isError).toBe(true);
    // A page only shared with them isn't theirs to share.
    await a.as.mutation(api.sharing.grant, { documentId: id, email: "share-member@example.com", role: "editor" });
    expect((await call(t, theirs, "publish_note", { noteId: id })).text).toMatch(/only its people can share/);
  });

  test("access lost while it waited: accepting checks again", async () => {
    const t = setup();
    const owner = await person(t, "share-late-owner@example.com");
    const admin = await person(t, "share-late@example.com");
    const ws = await teamWorkspace(owner);
    await join(t, owner, admin, "share-late@example.com", ws.workspaceId, "admin");
    const id = await note(owner, "Team", ["x"], ws.scope);
    const bearer = await connect(t, admin, { scopes: ALL_SCOPES, workspaceIds: [ws.workspaceId] });
    const r = await call(t, bearer, "publish_note", { noteId: id });
    expect(r.data).toMatchObject({ proposed: true });
    await owner.as.mutation(api.workspaces.changeRole, { workspaceId: ws.workspaceId, profileId: admin.profileId, role: "viewer" });
    await expect(admin.as.mutation(api.proposals.accept, { proposalId: r.data!.proposalId as string })).rejects.toThrow();
    expect((await open(t, r.data!.publicUrl as string)).status).not.toBe("ok");
  });
});
