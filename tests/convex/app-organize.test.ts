// Connected apps putting notes in order: names, folders, tags, stars, the archive, copies and Trash.
import { describe, expect, test } from "vitest";
import { api } from "../../convex/_generated/api";
import { ALL_SCOPES, call, connect, note, textOfNote } from "./appHelpers";
import { join, person, PERSONAL, setup, teamWorkspace, type T } from "./helpers";

type Person = Awaited<ReturnType<typeof person>>;
type Row = Record<string, unknown>;

async function start(email: string) {
  const t = setup();
  const a = await person(t, email);
  return { t, a, bearer: await connect(t, a, { scopes: ALL_SCOPES }) };
}
const docOf = async (t: T, id: string) => await t.run(async (ctx) => (await ctx.db.query("documents").withIndex("by_public_id", (q) => q.eq("publicId", id)).unique())!);
const titles = async (t: T, bearer: string, args: Row) => ((await call(t, bearer, "list_recent_notes", args)).data as { notes: { title: string }[] }).notes.map((n) => n.title);
const share = async (who: Person, folderId: string, email: string) => await who.as.mutation(api.folderSharing.grant, { folderId, email, role: "editor" });

describe("folders", () => {
  test("folders and subfolders: made, renamed, colored, moved and deleted; the answer says what was inside", async () => {
    const { t, bearer } = await start("folders@example.com");
    const make = async (args: Row) => (await call(t, bearer, "create_folder", args)).data as { folderId: string; path: string; parentFolderId: string | null; color: string };
    const work = await make({ name: "Work" });
    const clients = await make({ name: "Clients", parentFolderId: work.folderId, color: "sage" });
    const acme = await make({ name: "Acme", parentFolderId: clients.folderId });
    expect(acme).toMatchObject({ path: "Work / Clients / Acme", parentFolderId: clients.folderId });
    const listed = ((await call(t, bearer, "list_folders")).data as { folders: Row[] }).folders;
    expect(listed.find((f) => f.id === acme.folderId)).toMatchObject({ path: "Work / Clients / Acme" });

    expect((await call(t, bearer, "update_folder", { folderId: clients.folderId, name: "Customers", icon: "🧾" })).data).toMatchObject({ name: "Customers", path: "Work / Customers" });
    expect((await call(t, bearer, "update_folder", { folderId: work.folderId, parentFolderId: acme.folderId })).text).toMatch(/inside itself/);

    const id = (await call(t, bearer, "create_note", { title: "Invoice", markdown: "x", folderId: clients.folderId })).data!.noteId as string;
    const gone = await call(t, bearer, "delete_folder", { folderId: clients.folderId });
    expect(gone.data).toMatchObject({ deleted: true, movedToDrafts: [id], movedUp: [acme.folderId] });
    expect((await docOf(t, id)).folderId).toBeUndefined();
    const after = ((await call(t, bearer, "list_folders")).data as { folders: Row[] }).folders;
    expect(after.find((f) => f.id === acme.folderId)).toMatchObject({ path: "Work / Acme" });
    expect((await call(t, bearer, "update_folder", { folderId: clients.folderId, name: "x" })).text).toMatch(/no folder with that id/);
  });

  test("a folder of a place it wasn't given can't be used", async () => {
    const { t, a, bearer } = await start("folders-place@example.com");
    const ws = await teamWorkspace(a);
    const { id } = await a.as.mutation(api.organization.createFolder, { scope: ws.scope, name: "Team" });
    const n = await note(a, "Mine", ["x"]);
    for (const [tool, args] of [["update_folder", { folderId: id, name: "x" }], ["delete_folder", { folderId: id }], ["update_note", { noteId: n, folderId: id }], ["create_folder", { name: "x", parentFolderId: id }]] as const) {
      expect((await call(t, bearer, tool, args)).isError, tool).toBe(true);
    }
  });
});

describe("update_note", () => {
  test("title, folder, tags, star, archive and icon in one call; what isn't named stays", async () => {
    const { t, a, bearer } = await start("organize@example.com");
    const id = await note(a, "Plan", ["one"]);
    const folder = (await call(t, bearer, "create_folder", { name: "Work" })).data!.folderId as string;
    const r = await call(t, bearer, "update_note", { noteId: id, title: "Big plan", folderId: folder, addTags: ["#Urgent", "home"], starred: true, icon: "🚀" });
    expect(r.data).toMatchObject({ title: "Big plan", updated: expect.arrayContaining(["title", "folderId", "addTags", "starred", "icon"]) });
    expect(await textOfNote(t, bearer, id)).toMatchObject({ title: "Big plan", folder: "Work", tags: expect.arrayContaining(["Urgent", "home"]), markdown: "one" });
    expect(await titles(t, bearer, { folderId: folder })).toEqual(["Big plan"]);

    await call(t, bearer, "update_note", { noteId: id, removeTags: ["URGENT"], folderId: null, archived: true, starred: false });
    expect(await textOfNote(t, bearer, id)).toMatchObject({ title: "Big plan", folder: null, tags: ["home"] });
    expect(await titles(t, bearer, { in: "archive" })).toEqual(["Big plan"]);
    expect(await titles(t, bearer, { folderId: "none" })).not.toContain("Big plan");
    expect(await t.run(async (ctx) => (await ctx.db.query("stars").collect()).length)).toBe(0);
    expect((await docOf(t, id)).icon).toBe("🚀");
    expect((await call(t, bearer, "update_note", { noteId: id })).text).toMatch(/Say what to change/);
  });

  test("a move that would show the note to more people is left to the person", async () => {
    const { t, a, bearer } = await start("organize-shared@example.com");
    await person(t, "friend@example.com");
    const { id: shared } = await a.as.mutation(api.organization.createFolder, { scope: PERSONAL, name: "Shared" });
    const { id: mine } = await a.as.mutation(api.organization.createFolder, { scope: PERSONAL, name: "Mine" });
    await share(a, shared, "friend@example.com");
    const id = await note(a, "Diary", ["private"], PERSONAL, mine);
    expect((await call(t, bearer, "update_note", { noteId: id, folderId: shared })).text).toMatch(/more people would see/);
    expect((await call(t, bearer, "update_folder", { folderId: mine, parentFolderId: shared })).text).toMatch(/more people would see/);
    // Out of a shared folder is fine.
    const seen = (await call(t, bearer, "create_note", { title: "Seen", markdown: "x", folderId: shared })).data!.noteId as string;
    expect((await call(t, bearer, "update_note", { noteId: seen, folderId: null })).isError).toBe(false);
  });

  test("a page inside a restricted page can't be moved out into the open", async () => {
    const { t, a } = await start("organize-restricted@example.com");
    const ws = await teamWorkspace(a);
    const bearer = await connect(t, a, { scopes: ALL_SCOPES, workspaceIds: [ws.workspaceId] });
    const parent = await note(a, "Salaries", ["x"], ws.scope);
    const child = (await a.as.mutation(api.documents.create, { scope: ws.scope, title: "Raises", parentDocumentId: parent })).id;
    await a.as.mutation(api.sharing.setAccessMode, { documentId: parent, mode: "restricted" });
    expect((await call(t, bearer, "update_note", { noteId: child, folderId: null })).text).toMatch(/restricted page/);
  });
});

describe("Trash and copies", () => {
  test("a note goes to Trash with its sub-pages, is found there, and comes back; nothing deletes for good", async () => {
    const { t, a, bearer } = await start("trash@example.com");
    const id = await note(a, "Old", ["keep me"]);
    const child = (await a.as.mutation(api.documents.create, { scope: PERSONAL, title: "Inside", parentDocumentId: id })).id;
    expect((await call(t, bearer, "delete_note", { noteId: id })).data).toMatchObject({ inTrash: true, pagesInside: 1 });
    expect((await call(t, bearer, "get_note", { noteId: id })).isError).toBe(true);
    expect((await titles(t, bearer, { in: "trash" })).sort()).toEqual(["Inside", "Old"]);
    expect((await call(t, bearer, "delete_note", { noteId: id })).isError).toBe(true);
    expect((await call(t, bearer, "restore_note", { noteId: id })).data).toMatchObject({ inTrash: false });
    expect((await textOfNote(t, bearer, id)).markdown).toBe("keep me");
    expect((await docOf(t, child)).inTrash).toBe(false);
  });

  test("a page someone keeps to themselves under it isn't trashed with it", async () => {
    const t = setup();
    const owner = await person(t, "trash-owner@example.com");
    const member = await person(t, "trash-member@example.com");
    const ws = await teamWorkspace(owner);
    await join(t, owner, member, "trash-member@example.com", ws.workspaceId, "editor");
    const parent = await note(member, "Shared plan", ["x"], ws.scope);
    const secret = (await owner.as.mutation(api.documents.create, { scope: ws.scope, title: "Secret", parentDocumentId: parent })).id;
    await owner.as.mutation(api.sharing.setAccessMode, { documentId: secret, mode: "restricted" });
    const bearer = await connect(t, member, { scopes: ALL_SCOPES, workspaceIds: [ws.workspaceId] });
    expect((await call(t, bearer, "delete_note", { noteId: secret })).text).toMatch(/no note with that id/);
    expect((await call(t, bearer, "delete_note", { noteId: parent })).isError).toBe(false);
    expect((await docOf(t, secret)).inTrash).toBe(false);
  });

  test("a copy is its own note", async () => {
    const { t, a, bearer } = await start("copy@example.com");
    const id = await note(a, "Template", ["one", "two"]);
    const copy = (await call(t, bearer, "duplicate_note", { noteId: id })).data as { noteId: string; title: string };
    expect(copy.title).toBe("Template (copy)");
    await call(t, bearer, "edit_note", { noteId: copy.noteId, edits: [{ action: "replace_text", find: "one", replace: "1" }] });
    expect((await textOfNote(t, bearer, copy.noteId)).markdown).toBe("1\n\ntwo");
    expect((await textOfNote(t, bearer, id)).markdown).toBe("one\n\ntwo");
  });
});
