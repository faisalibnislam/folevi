// Connected apps changing a note's words: exact text, lines by id, a whole rewrite; versions, stale reads, places.
import { describe, expect, test } from "vitest";
import { api } from "../../convex/_generated/api";
import { ALL_SCOPES, call, connect, linesOf, note, textOfNote } from "./appHelpers";
import { join, person, setup, teamWorkspace, ulid, type T } from "./helpers";

type Person = Awaited<ReturnType<typeof person>>;

async function start(email: string, lines = ["Leave on Monday.", "Pack light.", "Call Sam."]) {
  const t = setup();
  const a = await person(t, email);
  const bearer = await connect(t, a, { scopes: ALL_SCOPES });
  const id = await note(a, "Trip", lines);
  return { t, a, bearer, id };
}
const versions = async (t: T, id: string) =>
  await t.run(async (ctx) => {
    const doc = await ctx.db.query("documents").withIndex("by_public_id", (q) => q.eq("publicId", id)).unique();
    return await ctx.db.query("documentSnapshots").withIndex("by_document", (q) => q.eq("documentId", doc!._id)).collect();
  });
const typeInto = async (who: Person, documentId: string, blockId: string, text: string, baseRevision: number) =>
  await who.as.mutation(api.sync.push, {
    scope: { kind: "personal" },
    deviceId: "device-person",
    ops: [{ opId: ulid(), kind: "block.upsert", documentId, block: { id: blockId, type: "paragraph", parentId: null, rank: "P", schemaVersion: 1, text: [{ type: "text", text }], props: {} }, baseRevision, fields: ["content"] }] as never,
  });

describe("edit_note", () => {
  test("changes exact text, saves a version first and leaves the other lines alone", async () => {
    const { t, bearer, id } = await start("edit-text@example.com");
    const before = await linesOf(t, bearer, id);
    const r = await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "replace_text", find: "Monday", replace: "**Tuesday**" }] });
    expect(r.isError).toBe(false);
    expect(r.data).toMatchObject({ noteId: id, changed: 1, added: 0, removed: 0 });
    const after = await textOfNote(t, bearer, id);
    expect(after.markdown).toBe("Leave on **Tuesday**.\n\nPack light.\n\nCall Sam.");
    // (Not having read it all, the app gets a version that is good for more edits only.)
    expect((r.data as { version: string }).version).toBe(`${after.version}.part`);
    expect((await linesOf(t, bearer, id)).map((l) => l[0])).toEqual(before.map((l) => l[0]));
    expect((await versions(t, id)).map((v) => v.reason)).toContain("mcp");
    const vias = await t.run(async (ctx) => (await ctx.db.query("blocks").collect()).flatMap((b) => (before.some((l) => l[0] === b.blockId) ? [b.updatedVia ?? null] : [])));
    expect(vias).toEqual(["app", null, null]);
  });

  test("lines by id: replace, insert and delete in one call", async () => {
    const { t, bearer, id } = await start("edit-lines@example.com");
    const [one, two, three] = await linesOf(t, bearer, id);
    const r = await call(t, bearer, "edit_note", {
      noteId: id,
      edits: [
        { action: "replace_line", lineId: one![0], markdown: "# Leave on Tuesday" },
        { action: "delete_line", lineId: two![0] },
        { action: "insert_lines", afterLineId: three![0], markdown: "- [ ] Tickets\n- [ ] Hotel" },
        { action: "insert_lines", markdown: "Draft" },
      ],
    });
    expect(r.isError).toBe(false);
    expect((await textOfNote(t, bearer, id)).markdown).toBe("Draft\n\n# Leave on Tuesday\n\nCall Sam.\n\n- [ ] Tickets\n- [ ] Hotel");
    // The new to-dos are tasks.
    const tasks = ((await call(t, bearer, "list_tasks", { view: "all" })).data as { tasks: { note: { id: string } }[] }).tasks;
    expect(tasks.filter((x) => x.note.id === id)).toHaveLength(2);
  });

  test("deleting a line takes what's nested under it", async () => {
    const { t, bearer, id } = await start("edit-nested@example.com", ["Top"]);
    await call(t, bearer, "append_to_note", { noteId: id, markdown: "- parent\n  - child\n    - grandchild\n- other" });
    const parent = (await linesOf(t, bearer, id)).find((l) => l[1].includes("parent"))![0];
    expect((await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "delete_line", lineId: parent }] })).data).toMatchObject({ removed: 3 });
    expect((await textOfNote(t, bearer, id)).markdown).toBe("Top\n\n- other");
  });

  test("all or nothing: one edit that can't be made leaves the note as it was", async () => {
    const { t, bearer, id } = await start("edit-atomic@example.com");
    const before = await textOfNote(t, bearer, id);
    const r = await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "replace_text", find: "Monday", replace: "Friday" }, { action: "replace_text", find: "Nowhere", replace: "x" }] });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/isn't in this note/);
    expect(await textOfNote(t, bearer, id)).toEqual(before);
  });

  test("what's missing, unknown or doubled is said plainly", async () => {
    const { t, bearer, id } = await start("edit-bad@example.com", ["same", "same"]);
    const say = async (edits: unknown[]) => (await call(t, bearer, "edit_note", { noteId: id, edits })).text;
    expect(await say([{ action: "replace_text", find: "same", replace: "x" }])).toMatch(/2 times/);
    expect(await say([{ action: "replace_text", find: "same" }])).toMatch(/"edits\[0\]\.replace" is required/);
    expect(await say([{ action: "delete_line", lineId: "nope" }])).toMatch(/no line "nope"/);
    expect(await say([{ action: "explode" }])).toMatch(/must be one of/);
    expect(await say([])).toMatch(/can't be empty/);
    const line = (await linesOf(t, bearer, id))[0]![0];
    expect(await say([{ action: "delete_line", lineId: line }, { action: "replace_line", lineId: line, markdown: "x" }])).toMatch(/same line/);
  });

  test("a version that's no longer current is refused, whoever changed the note", async () => {
    const { t, a, bearer, id } = await start("edit-stale@example.com");
    const read = await textOfNote(t, bearer, id);
    const [line] = await linesOf(t, bearer, id);
    await typeInto(a, id, line![0], "Leave on Sunday.", 1);
    for (const [tool, args] of [
      ["edit_note", { edits: [{ action: "replace_text", find: "Pack", replace: "Travel" }] }],
      ["rewrite_note", { markdown: "Gone" }],
    ] as const) {
      const r = await call(t, bearer, tool, { noteId: id, version: read.version, ...args });
      expect(r.isError).toBe(true);
      expect(r.text).toMatch(/changed since you read it/);
    }
    expect((await textOfNote(t, bearer, id)).markdown).toContain("Leave on Sunday.");
    // Without a version an exact edit still goes in: it says itself what it expects.
    expect((await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "replace_text", find: "Pack", replace: "Travel" }] })).isError).toBe(false);
  });
});

describe("rewrite_note", () => {
  test("replaces the note; lines that stay keep their ids; more than a hundred changes go in together", async () => {
    const { t, bearer, id } = await start("rewrite@example.com");
    const before = await linesOf(t, bearer, id);
    const { version } = await textOfNote(t, bearer, id);
    const extra = Array.from({ length: 180 }, (_, i) => `- item ${i}`).join("\n");
    const r = await call(t, bearer, "rewrite_note", { noteId: id, version, markdown: `# Trip\n\nLeave on Monday at 9.\n\nCall Sam.\n\n${extra}` });
    expect(r.isError).toBe(false);
    expect(r.data).toMatchObject({ changed: 1, added: 180, removed: 1 });
    const after = await linesOf(t, bearer, id);
    expect(after[0]).toEqual([before[0]![0], "Leave on Monday at 9."]);
    expect(after[1]![0]).toBe(before[2]![0]);
    expect(after).toHaveLength(182);
  });

  test("more lines than one call can change is said before anything happens, for a rewrite and an addition", async () => {
    const { t, a, bearer, id } = await start("rewrite-huge@example.com");
    const { version, markdown } = await textOfNote(t, bearer, id);
    const lines = Array.from({ length: 450 }, (_, i) => `- item ${i}`).join("\n");
    expect((await call(t, bearer, "rewrite_note", { noteId: id, version, markdown: lines })).text).toMatch(/453 lines at once, and 400 is the most/);
    expect((await call(t, bearer, "append_to_note", { noteId: id, markdown: lines })).text).toMatch(/400 is the most/);
    await a.as.mutation(api.users.updateProfile, { reviewAppEdits: true });
    expect((await call(t, bearer, "rewrite_note", { noteId: id, version, markdown: lines })).text).toMatch(/400 is the most/);
    expect(await textOfNote(t, bearer, id)).toMatchObject({ version, markdown });
    // A new note takes them all.
    expect((await call(t, bearer, "create_note", { title: "Long", markdown: lines })).isError).toBe(false);
  });

  test("the same text back changes nothing and saves no version", async () => {
    const { t, bearer, id } = await start("rewrite-same@example.com");
    const { version, markdown } = await textOfNote(t, bearer, id);
    expect((await call(t, bearer, "rewrite_note", { noteId: id, version, markdown })).data).toMatchObject({ changed: 0, added: 0, removed: 0 });
    expect(await versions(t, id)).toHaveLength(0);
  });
});

describe("whose notes", () => {
  test("not a place it wasn't given, a note in Trash, or a page the person only reads", async () => {
    const t = setup();
    const owner = await person(t, "whose-owner@example.com");
    const member = await person(t, "whose-member@example.com");
    const ws = await teamWorkspace(owner);
    await join(t, owner, member, "whose-member@example.com", ws.workspaceId, "editor");
    const id = await note(owner, "Team plan", ["one"], ws.scope);
    const edit = { noteId: id, edits: [{ action: "replace_text", find: "one", replace: "two" }] };
    const personalOnly = await connect(t, member, { scopes: ALL_SCOPES });
    expect((await call(t, personalOnly, "edit_note", edit)).text).toMatch(/no note with that id/);
    const withTeam = await connect(t, member, { scopes: ALL_SCOPES, workspaceIds: [ws.workspaceId] });
    expect((await call(t, withTeam, "edit_note", edit)).isError).toBe(false);
    await owner.as.mutation(api.documents.moveToTrash, { documentId: id });
    expect((await call(t, withTeam, "edit_note", { ...edit, edits: [{ action: "replace_text", find: "two", replace: "one" }] })).text).toMatch(/no note with that id/);
  });

  test("a page shared from elsewhere: only when allowed, only where they can edit, and never filed or deleted", async () => {
    const t = setup();
    const owner = await person(t, "shared-owner@example.com");
    const guest = await person(t, "shared-guest@example.com");
    const editId = await note(owner, "Can edit", ["alpha"]);
    const readId = await note(owner, "Can read", ["alpha"]);
    await owner.as.mutation(api.sharing.grant, { documentId: editId, email: "shared-guest@example.com", role: "editor" });
    await owner.as.mutation(api.sharing.grant, { documentId: readId, email: "shared-guest@example.com", role: "viewer" });
    const edit = (noteId: string) => ({ noteId, edits: [{ action: "replace_text", find: "alpha", replace: "beta" }] });

    const without = await connect(t, guest, { scopes: ALL_SCOPES });
    expect((await call(t, without, "edit_note", edit(editId))).text).toMatch(/no note with that id/);
    const readsOnly = await connect(t, guest, { scopes: ["notes:read", "notes:write"], includeShared: true });
    expect((await call(t, readsOnly, "append_to_note", { noteId: editId, markdown: "x" })).isError).toBe(true);

    const allowed = await connect(t, guest, { scopes: ALL_SCOPES, includeShared: true });
    expect((await call(t, allowed, "edit_note", edit(editId))).isError).toBe(false);
    expect((await call(t, allowed, "append_to_note", { noteId: editId, markdown: "gamma" })).isError).toBe(false);
    expect((await textOfNote(t, allowed, editId)).markdown).toBe("beta\n\ngamma");
    expect((await call(t, allowed, "edit_note", edit(readId))).text).toMatch(/only read/);
    for (const [tool, args] of [["delete_note", {}], ["duplicate_note", {}], ["update_note", { archived: true }], ["update_note", { addTags: ["x"] }]] as const) {
      const r = await call(t, allowed, tool, { noteId: editId, ...args });
      expect(r.isError, tool).toBe(true);
      expect(r.text).toMatch(/shared with you/);
    }
  });
});
