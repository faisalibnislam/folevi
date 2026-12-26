// Ways a connected app's or script's ordinary calls could show a note to more people, lose words, leave words behind
// once a note is encrypted, or change something twice (or not at all).
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { purgeDerivedPlaintext } from "../../convex/lib/e2ee/purge";
import { ALL_SCOPES, call, connect, linesOf, note, rpc, textOfNote } from "./appHelpers";
import { encryptScope, mirror, sealDoc } from "./e2ee-ai-helpers";
import { join, person, setup, teamWorkspace, ulid, type T } from "./helpers";

type Person = Awaited<ReturnType<typeof person>>;

async function start(email: string, lines = ["one", "two"]) {
  const t = setup();
  const a = await person(t, email);
  return { t, a, bearer: await connect(t, a, { scopes: ALL_SCOPES }), id: await note(a, "Trip", lines) };
}
const script = async (who: Person, scopes = ALL_SCOPES) => (await who.as.mutation(api.apiTokens.create, { name: "Script", scopes, personal: true, workspaceIds: [], expiresInDays: 90 })).token;
async function rest(t: T, token: string, method: string, path: string, body?: unknown, key?: string) {
  const res = await t.fetch(`/api/v1${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(key ? { "idempotency-key": key } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- read field by field
  return { status: res.status, replayed: res.headers.get("idempotent-replayed") === "true", json: (await res.json()) as Record<string, any> };
}
/** A change to a note by its person, in the app. */
const update = async (who: Person, documentId: string, patch: Record<string, unknown>, scope = who.scope) =>
  await who.as.mutation(api.sync.push, { scope, deviceId: "device-person", ops: [{ opId: ulid(), kind: "document.update", documentId, patch, baseRevision: null }] as never });

const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
const png = () => new Response(PNG, { headers: { "content-type": "image/png" } });
const pdf = () => new Response("%PDF-1.4\n%%EOF", { headers: { "content-type": "application/pdf" } });
const web = (pages: Record<string, () => Response | Promise<Response>>) =>
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = new URL(String(input));
    if (url.hostname === "dns.google") return new Response(JSON.stringify({ Status: 0, Answer: url.searchParams.get("type") === "A" ? [{ type: 1, data: "93.184.216.34" }] : [] }));
    return await pages[url.href]!();
  });
const files = async (t: T) => await t.run(async (ctx) => await ctx.db.query("files").collect());

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("who can see a note", () => {
  test("a page of a restricted page doesn't come back from Trash without it, even for its manager", async () => {
    const t = setup();
    const owner = await person(t, "safe-hr@example.com");
    const other = await person(t, "safe-hr-other@example.com");
    const { workspaceId, scope } = await teamWorkspace(owner);
    await join(t, owner, other, "safe-hr-other@example.com", workspaceId, "editor");
    const hr = await note(owner, "HR", ["x"], scope);
    const pay = await note(owner, "Salaries", ["secret pay"], scope);
    await update(owner, pay, { parentDocumentId: hr }, scope);
    await owner.as.mutation(api.sharing.setAccessMode, { documentId: hr, mode: "restricted" });
    const app = await connect(t, owner, { scopes: ALL_SCOPES, workspaceIds: [workspaceId] });
    expect((await call(t, app, "delete_note", { noteId: hr })).isError).toBe(false);
    expect((await call(t, app, "restore_note", { noteId: pay })).text).toMatch(/restricted page that's in Trash/);
    // With its page back it comes back too, still restricted.
    expect((await call(t, app, "restore_note", { noteId: hr })).isError).toBe(false);
    expect((await call(t, app, "get_note", { noteId: pay })).text).toContain("secret pay");
    const theirs = await connect(t, other, { scopes: ALL_SCOPES, workspaceIds: [workspaceId] });
    expect((await call(t, theirs, "get_note", { noteId: pay })).isError).toBe(true);
    // A deleted folder doesn't name it to someone who can't open it.
    const folder = (await call(t, theirs, "create_folder", { name: "Mixed", place: workspaceId })).data!.folderId as string;
    const plain = await note(other, "Plain", ["y"], scope, folder);
    await update(owner, hr, { folderId: folder }, scope);
    expect((await call(t, theirs, "delete_folder", { folderId: folder })).data).toMatchObject({ movedToDrafts: [plain] });
  });

  test("a move that lets someone edit what they could only read, or that someone invited would see, is the person's to make", async () => {
    const { t, a, bearer, id } = await start("safe-move@example.com");
    await person(t, "safe-move-b@example.com");
    const folder = async (name: string) => (await call(t, bearer, "create_folder", { name })).data!.folderId as string;
    const [reads, edits, invited] = [await folder("Reads"), await folder("Edits"), await folder("Invited")];
    await a.as.mutation(api.folderSharing.grant, { folderId: reads, email: "safe-move-b@example.com", role: "viewer" });
    await a.as.mutation(api.folderSharing.grant, { folderId: edits, email: "safe-move-b@example.com", role: "editor" });
    await a.as.mutation(api.folderSharing.grant, { folderId: invited, email: "nobody-yet@example.com", role: "viewer" });
    await update(a, id, { folderId: reads });
    expect((await call(t, bearer, "update_note", { noteId: id, folderId: edits })).text).toMatch(/folder is shared/);
    expect((await call(t, bearer, "update_folder", { folderId: reads, parentFolderId: edits })).text).toMatch(/folder is shared/);
    expect((await call(t, bearer, "update_note", { noteId: id, folderId: null })).isError).toBe(false);
    expect((await call(t, bearer, "update_note", { noteId: id, folderId: invited })).text).toMatch(/folder is shared/);
  });

  test("a note's versions and comments show its words, so they need reading too", async () => {
    const { t, a, id } = await start("safe-read@example.com");
    const token = await script(a, ["notes:edit"]);
    expect((await rest(t, token, "POST", `/notes/${id}/edit`, { edits: [{ action: "replace_text", find: "one", replace: "1" }] })).status).toBe(200);
    for (const path of [`/notes/${id}`, `/notes/${id}/versions`, `/notes/${id}/comments`]) expect((await rest(t, token, "GET", path)).status, path).toBe(403);
    const app = await connect(t, a, { scopes: ["tasks:read", "notes:edit"] });
    const listed = ((await rpc(t, app, "tools/list")).body!.result as { tools: { name: string }[] }).tools.map((x) => x.name);
    expect(listed).toContain("edit_note");
    for (const name of ["get_version", "list_versions", "list_comments"]) {
      expect(listed).not.toContain(name);
      expect((await call(t, app, name, { noteId: id })).status, name).toBe(403);
    }
  });
});

describe("no words are lost", () => {
  test("a long nested list can be rewritten, made at once or accepted later", async () => {
    const { t, a, bearer, id } = await start("safe-nested@example.com", ["x"]);
    const nested = `- top\n${Array.from({ length: 120 }, (_, i) => `  - sub ${i}`).join("\n")}`;
    await call(t, bearer, "append_to_note", { noteId: id, markdown: nested });
    await a.as.mutation(api.users.updateProfile, { reviewAppEdits: true });
    const waits = await call(t, bearer, "rewrite_note", { noteId: id, version: (await textOfNote(t, bearer, id)).version, markdown: "intro" });
    await a.as.mutation(api.proposals.accept, { proposalId: waits.data!.proposalId as string });
    expect((await textOfNote(t, bearer, id)).markdown).toBe("intro");
    await a.as.mutation(api.users.updateProfile, { reviewAppEdits: false });
    await call(t, bearer, "append_to_note", { noteId: id, markdown: nested });
    const now = await call(t, bearer, "rewrite_note", { noteId: id, version: (await textOfNote(t, bearer, id)).version, markdown: "again" });
    expect(now.isError, now.text).toBe(false);
    expect((await textOfNote(t, bearer, id)).markdown).toBe("again");
  });

  test("a note read in part can be edited, never rewritten", async () => {
    const { t, a, bearer } = await start("safe-part@example.com");
    const id = await note(a, "Long", Array.from({ length: 8 }, (_, i) => `line ${i} ${"word ".repeat(30)}`));
    const part = (await call(t, bearer, "get_note", { noteId: id, maxChars: 300 })).data as { version: string; truncated: string };
    expect(part.truncated).toMatch(/first 300/);
    expect((await call(t, bearer, "rewrite_note", { noteId: id, version: part.version, markdown: "short" })).text).toMatch(/only part of this note/);
    const edited = (await call(t, bearer, "edit_note", { noteId: id, version: part.version, edits: [{ action: "replace_text", find: "line 0", replace: "LINE 0" }] })).data as { version: string; changed: number };
    expect(edited.changed).toBe(1);
    expect((await call(t, bearer, "rewrite_note", { noteId: id, version: edited.version, markdown: "short" })).text).toMatch(/only part of this note/);
    const end = (await call(t, bearer, "get_note", { noteId: id, lines: true, fromLine: 3 })).data as { version: string };
    expect((await call(t, bearer, "rewrite_note", { noteId: id, version: end.version, markdown: "short" })).text).toMatch(/only part of this note/);
    const whole = await textOfNote(t, bearer, id);
    expect((await call(t, bearer, "rewrite_note", { noteId: id, version: whole.version, markdown: "short" })).isError).toBe(false);
  });

  test("nor after an edit or a restore made without reading it all, or a line cut short; what was written whole can be", async () => {
    const { t, a, bearer } = await start("safe-long@example.com");
    const id = await note(a, "Long", [`one ${"words ".repeat(700)}`, "two"]);
    const refused = async (version: unknown) => expect((await call(t, bearer, "rewrite_note", { noteId: id, version, markdown: "short" })).text).toMatch(/only part of this note/);
    await refused((await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "replace_text", find: "two", replace: "2" }] })).data!.version);
    const { versions } = (await call(t, bearer, "list_versions", { noteId: id })).data as { versions: { versionId: string }[] };
    await refused((await call(t, bearer, "restore_version", { noteId: id, versionId: versions[0]!.versionId })).data!.version);
    const cut = (await call(t, bearer, "get_note", { noteId: id, lines: true, maxChars: 1000 })).data as { version: string; truncated: string };
    expect(cut.truncated).toBeTruthy();
    await refused(cut.version);
    const only = await note(a, "One line", [`one ${"words ".repeat(700)}`]);
    const line = (await call(t, bearer, "get_note", { noteId: only, lines: true, maxChars: 1000 })).data as { version: string; truncated: string };
    expect(line.truncated).toMatch(/longer than 1000/);
    expect(line.version).toMatch(/\.part$/);
    // Read whole, or by a script: fine, and again with the version that gave.
    const token = await script(a);
    const read = await rest(t, token, "GET", `/notes/${id}`);
    const written = await rest(t, token, "PUT", `/notes/${id}/content`, { version: read.json.version, markdown: read.json.markdown.replace("one", "first") });
    expect(written.json).toMatchObject({ changed: 1, removed: 0 });
    const edited = await call(t, bearer, "edit_note", { noteId: id, version: written.json.version, edits: [{ action: "replace_text", find: "two", replace: "2" }] });
    expect((await call(t, bearer, "rewrite_note", { noteId: id, version: edited.data!.version, markdown: "short" })).isError).toBe(false);
  });

  test("a to-do keeps its details when its line is replaced, and is ticked by its mark", async () => {
    const { t, bearer, id } = await start("safe-todo@example.com", ["x"]);
    const taskId = (await call(t, bearer, "add_task", { noteId: id, text: "Call Sam", dueDate: "2027-01-02", priority: "high" })).data!.taskId as string;
    const line = (await linesOf(t, bearer, id)).find((l) => l[0] === taskId)!;
    await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "replace_line", lineId: taskId, markdown: line[1].replace("Call", "Phone") }] });
    const props = async () => await t.run(async (ctx) => (await ctx.db.query("blocks").withIndex("by_block_id", (q) => q.eq("blockId", taskId)).unique())!.props as Record<string, unknown>);
    expect(await props()).toMatchObject({ priority: "high", dueDate: "2027-01-02", checked: false });
    expect((await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "replace_text", find: "- [ ] Phone Sam", replace: "- [x] Phone Sam" }] })).data).toMatchObject({ changed: 1 });
    expect(await props()).toMatchObject({ checked: true, priority: "high" });
  });
});

describe("encrypted notes", () => {
  test("encrypting a note leaves none of its words in what apps proposed, waiting or decided", async () => {
    const { t, a, bearer, id } = await start("safe-purge@example.com", ["my secret words", "more secret words"]);
    await a.as.mutation(api.users.updateProfile, { reviewAppEdits: true });
    const edit = async (find: string) => (await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "replace_text", find, replace: `changed ${find}` }] })).data!.proposalId as string;
    const [no, yes] = [await edit("more secret"), await edit("my secret")];
    await edit("more");
    await a.as.mutation(api.proposals.reject, { proposalId: no });
    await a.as.mutation(api.proposals.accept, { proposalId: yes });
    const stored = async () => await t.run(async (ctx) => await ctx.db.query("proposals").collect());
    expect(JSON.stringify(await stored())).toContain("secret");
    await t.run(async (ctx) => {
      await purgeDerivedPlaintext(ctx as never, (await ctx.db.query("documents").withIndex("by_public_id", (q) => q.eq("publicId", id)).unique())!);
    });
    const rows = await stored();
    expect(JSON.stringify(rows)).not.toContain("secret");
    expect(rows.map((r) => r.status).sort()).toEqual(["accepted", "expired", "rejected"]);
  });

  test("someone else's encrypted page takes nothing from a guest's app; the person's own changes reach their device", async () => {
    const t = setup();
    const owner = await person(t, "safe-e2ee@example.com");
    const guest = await person(t, "safe-e2ee-guest@example.com");
    const id = await note(owner, "Diary", ["words"]);
    await owner.as.mutation(api.sharing.grant, { documentId: id, email: "safe-e2ee-guest@example.com", role: "editor" });
    await encryptScope(t, owner, { switches: { apps: true } });
    await sealDoc(t, id);
    await mirror(t, id, "apps", { title: "Diary", text: "words" });
    const theirs = await connect(t, guest, { scopes: ALL_SCOPES, includeShared: true });
    const calls: [string, Record<string, unknown>][] = [["append_to_note", { markdown: "x" }], ["edit_note", { edits: [{ action: "replace_text", find: "words", replace: "x" }] }], ["update_note", { title: "x" }]];
    for (const [tool, args] of calls) expect((await call(t, theirs, tool, { noteId: id, ...args })).text, tool).toMatch(/can only be changed in Folevi/);
    expect(await t.run(async (ctx) => await ctx.db.query("e2eeInbox").collect())).toEqual([]);
    // The owner's: at once for a device, or held for them first. Items for others never push theirs off the list.
    const mine = await connect(t, owner, { scopes: ALL_SCOPES });
    expect((await call(t, mine, "append_to_note", { noteId: id, markdown: "x" })).data).toMatchObject({ status: "queued" });
    await owner.as.mutation(api.users.updateProfile, { reviewAppEdits: true });
    expect((await call(t, mine, "edit_note", { noteId: id, edits: [{ action: "replace_text", find: "words", replace: "y" }] })).data).toMatchObject({ proposed: true });
    await t.run(async (ctx) => {
      const { _id, _creationTime, ...row } = (await ctx.db.query("e2eeInbox").first())!;
      for (let i = 0; i < 210; i++) await ctx.db.insert("e2eeInbox", { ...row, publicId: `app-other-${i}`, appliedBy: guest.profileId as Id<"profiles">, receivedAt: 1 });
    });
    expect(await owner.as.query(api.e2ee.inbox.waiting, { scope: { kind: "personal" } })).toHaveLength(1);
  });
});

describe("the same request again", () => {
  test("an Idempotency-Key used again after its day makes a new change", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { t, a, id } = await start("safe-key@example.com");
    const token = await script(a);
    const rename = async (title: string) => await rest(t, token, "PATCH", `/notes/${id}`, { title }, "k");
    expect((await rename("One")).json.title).toBe("One");
    expect((await rename("One")).replayed).toBe(true);
    expect((await rename("Two")).status).toBe(422);
    vi.setSystemTime(Date.now() + 25 * 60 * 60_000);
    await t.mutation(internal.restApi.sweep, {});
    expect((await rename("Two")).json.title).toBe("Two");
    expect((await rest(t, token, "GET", `/notes/${id}`)).json.title).toBe("Two");
  });

  test("publishing: one key is one note's; the same request again finds the same proposal", async () => {
    const { t, a, id } = await start("safe-publish@example.com");
    const other = await note(a, "Other", ["x"]);
    const token = await script(a);
    const first = await rest(t, token, "POST", `/notes/${id}/publish`, { password: "secret-1" }, "p");
    expect(first.status).toBe(202);
    expect((await rest(t, token, "POST", `/notes/${other}/publish`, {}, "p")).status).toBe(422);
    const again = await rest(t, token, "POST", `/notes/${id}/publish`, { password: "secret-1" }, "p");
    expect(again.json.proposalId).toBe(first.json.proposalId);
    expect(again.json.publicUrl).not.toBe(first.json.publicUrl);
    const rows = await a.as.query(api.proposals.list, { now: Date.now() });
    expect(rows.map((p) => p.summary)).toEqual([expect.stringContaining("and its password")]);
    const kept = JSON.stringify(await t.run(async (ctx) => await ctx.db.query("apiRequests").collect()));
    expect(kept).not.toContain(String(again.json.publicUrl).split("/s/")[1]);
    expect(kept).not.toContain("secret-1");
  });

  test("a file asked for again while it's still arriving is added once, over MCP and REST", async () => {
    const { t, a, bearer, id } = await start("safe-twice@example.com");
    const token = await script(a);
    let meanwhile: (() => Promise<unknown>) | null = null;
    web({
      "https://x.example.com/a.png": async () => {
        const again = meanwhile;
        meanwhile = null;
        await again?.();
        return png();
      },
    });
    const asked = { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "add_file", arguments: { noteId: id, url: "https://x.example.com/a.png" } } };
    const mcp = async () => {
      const res = await t.fetch("/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${bearer}` }, body: JSON.stringify(asked) });
      return ((await res.json()) as { result: { structuredContent: { lineId: string } } }).result.structuredContent.lineId;
    };
    const add = async () => await rest(t, token, "POST", `/notes/${id}/files`, { url: "https://x.example.com/a.png" }, "f");
    const lines: string[] = [];
    meanwhile = async () => lines.push(await mcp());
    lines.push(await mcp());
    expect(lines[0]).toBeTruthy();
    expect(lines[1]).toBe(lines[0]);
    expect(await files(t)).toHaveLength(1);
    meanwhile = async () => lines.push((await add()).json.lineId);
    lines.push((await add()).json.lineId);
    expect(lines[2]).toBeTruthy();
    expect(lines[3]).toBe(lines[2]);
    expect(await add()).toMatchObject({ status: 201, replayed: true });
    expect(await files(t)).toHaveLength(2);
  });
});

describe("a file that never makes it into the note", () => {
  const settle = async (t: T) => {
    await new Promise((r) => setTimeout(r, 5));
    await t.finishInProgressScheduledFunctions();
  };
  const reviewed = async (email: string) => {
    const s = await start(email);
    web({ "https://x.example.com/a.pdf": pdf, "https://x.example.com/a.png": png });
    await s.a.as.mutation(api.users.updateProfile, { reviewAppEdits: true });
    const add = async () => {
      const d = (await call(s.t, s.bearer, "add_file", { noteId: s.id, url: "https://x.example.com/a.png" })).data as { proposalId: string; file: { fileId: string; markdown: string } };
      return { proposalId: d.proposalId, ...d.file };
    };
    const decide = async (what: "accept" | "reject", proposalId: unknown) => {
      await s.a.as.mutation(api.proposals[what], { proposalId: proposalId as string });
      await settle(s.t);
    };
    return { ...s, add, decide, left: async () => (await files(s.t)).map((f) => f.publicId) };
  };

  test("goes, bytes and all: a cover that isn't a picture, a change turned down", async () => {
    const { t, a, bearer, id, add, decide, left } = await reviewed("safe-files@example.com");
    await a.as.mutation(api.users.updateProfile, { reviewAppEdits: false });
    expect((await call(t, bearer, "add_file", { noteId: id, url: "https://x.example.com/a.pdf", asCover: true })).text).toMatch(/has to be a picture/);
    await a.as.mutation(api.users.updateProfile, { reviewAppEdits: true });
    await decide("reject", (await add()).proposalId);
    expect(await left()).toEqual([]);
    expect(await t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length)).toBe(0);
    const yes = await add();
    await decide("accept", yes.proposalId);
    expect(await left()).toEqual([yes.fileId]);
  });

  test("stays while another change would show it, and once a version could", async () => {
    const { t, bearer, id, add, decide, left } = await reviewed("safe-files-used@example.com");
    const file = await add();
    const uses = await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "insert_lines", markdown: file.markdown }] });
    const second = await add();
    await decide("accept", uses.data!.proposalId);
    const line = (await linesOf(t, bearer, id)).find((l) => l[1].includes(file.fileId))![0];
    await decide("accept", (await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "delete_line", lineId: line }] })).data!.proposalId);
    await decide("reject", file.proposalId);
    expect(await left()).toContain(file.fileId);
    const third = await add();
    await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "insert_lines", markdown: third.markdown }] });
    await decide("reject", third.proposalId);
    expect(await left()).toContain(third.fileId);
    expect(second.fileId).toBeTruthy();
  });

  test("many of them expiring at once don't hold up everyone's", async () => {
    const { t, a, bearer, id, add } = await reviewed("safe-files-many@example.com");
    await add();
    const other = (await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "replace_text", find: "one", replace: "1" }] })).data!.proposalId as string;
    await t.run(async (ctx) => {
      const { _id, _creationTime, ...row } = (await ctx.db.query("proposals").collect()).find((p) => p.change?.addedFile)!;
      for (let i = 0; i < 60; i++) await ctx.db.insert("proposals", { ...row, publicId: `many-${i}`, requestKey: `many-${i}` });
      for (const p of await ctx.db.query("proposals").collect()) await ctx.db.patch(p._id, { expiresAt: Date.now() - 1 });
    });
    expect(await t.mutation(internal.proposals.sweep, {})).toMatchObject({ expired: 62 });
    // The sweep itself reads no lines: each file is looked at on its own.
    const queued = await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((f) => f.name.includes("discard")).length);
    expect(queued).toBe(61);
    await settle(t);
    expect(await files(t)).toEqual([]);
    expect((await call(t, bearer, "get_change", { changeId: other })).data).toMatchObject({ status: "expired" });
    expect(await a.as.query(api.proposals.list, { now: Date.now() })).toEqual([]);
  });

  test("however large the waiting changes are, Changes opens, they expire, and the note can be encrypted", async () => {
    const { t, a, bearer, id } = await reviewed("safe-large@example.com");
    await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "replace_text", find: "one", replace: "1" }] });
    await t.run(async (ctx) => {
      const { _id, _creationTime, ...row } = (await ctx.db.query("proposals").first())!;
      const text = [{ type: "text", text: "secret ".repeat(90_000) }];
      for (let i = 0; i < 30; i++) await ctx.db.insert("proposals", { ...row, blocks: [{ ...row.blocks[0], text }], publicId: `large-${i}`, requestKey: `large-${i}` });
    });
    const shown = await a.as.query(api.proposals.list, { now: Date.now() });
    expect(shown.length).toBeGreaterThan(5);
    expect(shown.length).toBeLessThan(15);
    // Encrypting takes out what fits in its step; the rest goes right after, in runs of its own.
    await sealDoc(t, id);
    const withWords = async () => await t.run(async (ctx) => (await ctx.db.query("proposals").collect()).filter((p) => p.blocks.length || p.summary).length);
    await t.run(async (ctx) => {
      expect((await purgeDerivedPlaintext(ctx as never, (await ctx.db.query("documents").withIndex("by_public_id", (q) => q.eq("publicId", id)).unique())!)).done).toBe(true);
    });
    expect(await withWords()).toBeGreaterThan(10);
    for (let i = 0; i < 12 && (await withWords()); i++) await settle(t);
    expect(JSON.stringify(await t.run(async (ctx) => await ctx.db.query("proposals").collect()))).not.toContain("secret");
  });
});
