// Move to another place (convex/moves.ts) and copy a folder (convex/copies.ts copyFolder): notes and folders
// between your Personal and workspaces.
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { SCHEMA_VERSION } from "@folevi/editor-schema";
import { SCOPED_TABLES } from "../../convex/lib/scope";
import { join, person, PERSONAL, setup, teamWorkspace, ulid, verifyAccountModel, type ScopeArg, type T } from "./helpers";
import { encryptScope } from "./e2ee-ai-helpers";

type Person = Awaited<ReturnType<typeof person>>;

afterEach(() => {
  vi.useRealTimers();
});

async function push(p: Person, scope: ScopeArg, ops: unknown[]) {
  const results = await p.as.mutation(api.sync.push, { scope, deviceId: "device-move-to", ops: ops as never });
  for (const r of results) expect(r.status).toBe("applied");
}

async function newDoc(p: Person, title: string, scope: ScopeArg = PERSONAL, extra: Record<string, unknown> = {}) {
  const id = ulid();
  await push(p, scope, [{ opId: ulid(), kind: "document.create", document: { id, parentDocumentId: null, folderId: null, kind: "document", title, icon: null, ...extra } }]);
  return id;
}

const block = (type: string, props: Record<string, unknown>, text: unknown[] = [], rank = "a") => ({ id: ulid(), type, parentId: null, rank, schemaVersion: SCHEMA_VERSION, text, props });
const words = (text: string, rank = "a") => block("paragraph", {}, [{ type: "text", text }], rank);

async function addBlocks(p: Person, scope: ScopeArg, documentId: string, blocks: unknown[]) {
  await push(p, scope, blocks.map((b) => ({ opId: ulid(), kind: "block.upsert", documentId, block: b, baseRevision: null, fields: ["content", "position"] })));
}

const docRow = async (t: T, publicId: string) => await t.run(async (ctx) => (await ctx.db.query("documents").withIndex("by_public_id", (q) => q.eq("publicId", publicId)).unique())!);
const folderRow = async (t: T, publicId: string) => await t.run(async (ctx) => (await ctx.db.query("folders").withIndex("by_public_id", (q) => q.eq("publicId", publicId)).unique())!);
const workspaceRow = async (t: T, id: string) => await t.run(async (ctx) => (await ctx.db.query("workspaces").withIndex("by_public_id", (q) => q.eq("publicId", id)).unique())!);
const personalUsed = async (t: T, p: Person) => await t.run(async (ctx) => (await ctx.db.get(p.profileId as Id<"profiles">))!.personalStorageUsedBytes ?? 0);
const blocksOf = async (p: Person, documentId: string) => (await p.as.query(api.blocks.list, { documentId }))!.blocks;
const titlesIn = async (p: Person, scope: ScopeArg) => (await p.as.query(api.documents.list, { scope, view: "all", paginationOpts: { numItems: 200, cursor: null } })).page.map((d) => d.title);
const folder = async (p: Person, scope: ScopeArg, name: string, parentFolderId?: string) => (await p.as.mutation(api.organization.createFolder, { scope, name, parentFolderId })).id;
const titlesInFolder = async (p: Person, scope: ScopeArg, folderId: string) =>
  (await p.as.query(api.documents.list, { scope, view: "folder", folderId, paginationOpts: { numItems: 200, cursor: null } })).page.map((d) => d.title).sort();
const foldersIn = async (p: Person, scope: ScopeArg) => (await p.as.query(api.organization.index, { scope })).folders;

async function uploadInto(t: T, documentId: string, content: string, extra: Partial<Doc<"files">> = {}) {
  const publicId = ulid();
  await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(new Blob([content], { type: "image/png" }));
    const doc = (await ctx.db.query("documents").withIndex("by_public_id", (q) => q.eq("publicId", documentId)).unique())!;
    const place = doc.ownerProfileId ? { ownerProfileId: doc.ownerProfileId } : { workspaceId: doc.workspaceId! };
    await ctx.db.insert("files", { publicId, storageId, ...place, documentId: doc._id, uploadedBy: doc.createdBy, filename: "photo.png", mimeType: "image/png", size: content.length, sha256: "x", kind: "image", width: 4, height: 3, status: "ready", createdAt: Date.now(), ...extra });
    if (doc.ownerProfileId) await ctx.db.patch(doc.ownerProfileId, { personalStorageUsedBytes: ((await ctx.db.get(doc.ownerProfileId))!.personalStorageUsedBytes ?? 0) + content.length });
    else await ctx.db.patch(doc.workspaceId!, { storageUsedBytes: (await ctx.db.get(doc.workspaceId!))!.storageUsedBytes + content.length });
  });
  return publicId;
}

/** Every scoped row that names one of these notes, whichever table it's in, with the place it says it's in. */
async function placesOf(t: T, publicIds: string[]) {
  return await t.run(async (ctx) => {
    const ids = new Set<string>();
    for (const p of publicIds) ids.add((await ctx.db.query("documents").withIndex("by_public_id", (q) => q.eq("publicId", p)).unique())!._id);
    const out: { table: string; place: string }[] = [];
    for (const table of SCOPED_TABLES) {
      for (const r of (await ctx.db.query(table).collect()) as Record<string, unknown>[]) {
        if (![r._id, r.documentId, r.sourceDocumentId].some((x) => typeof x === "string" && ids.has(x))) continue;
        out.push({ table, place: r.ownerProfileId ? `p:${r.ownerProfileId as string}` : `w:${r.workspaceId as string}` });
      }
    }
    return out;
  });
}

describe("move a note to another place", () => {
  test("Personal to a workspace: the note itself goes, with its sub-pages, comments, versions, tags, tasks and files", async () => {
    const t = setup();
    const a = await person(t, "move-a@example.com");
    const { workspaceId, scope } = await teamWorkspace(a, "Acme Studio");
    const target = await folder(a, scope, "Projects");
    const root = await newDoc(a, "Plan");
    const child = await newDoc(a, "Details", PERSONAL, { parentDocumentId: root });
    const image = await uploadInto(t, root, "png-bytes!");
    await addBlocks(a, PERSONAL, root, [words("Ship the thing"), block("image", { fileId: image, alt: "", caption: "" }, [], "b"), block("todo", { checked: false }, [{ type: "text", text: "Call Sam" }], "c")]);
    await addBlocks(a, PERSONAL, child, [words("More words")]);
    await a.as.mutation(api.comments.create, { documentId: root, body: [{ type: "text", text: "A comment" }] });
    await a.as.mutation(api.documents.createSnapshot, { documentId: root, reason: "manual" } as never);
    const tag = (await a.as.mutation(api.organization.createTag, { scope: PERSONAL, name: "Launch" })).id;
    await a.as.mutation(api.organization.setDocumentTags, { documentId: root, tagIds: [tag] });
    await a.as.mutation(api.documents.setStarred, { documentId: root, starred: true });
    const before = await blocksOf(a, root);
    const personalBefore = await personalUsed(t, a);
    const countBefore = (await workspaceRow(t, workspaceId)).documentCount;

    const r = await a.as.mutation(api.moves.moveTo, { documentId: root, destination: scope, folderId: target });
    expect(r).toMatchObject({ id: root, title: "Plan", pages: 2, place: "Acme Studio" });

    // The same note, in the folder chosen; nothing of it left behind in Personal.
    const ws = await workspaceRow(t, workspaceId);
    expect(await docRow(t, root)).toMatchObject({ workspaceId: ws._id, title: "Plan" });
    expect((await docRow(t, root)).ownerProfileId).toBeUndefined();
    expect(await titlesInFolder(a, scope, target)).toEqual(["Plan"]);
    expect(await titlesIn(a, PERSONAL)).not.toContain("Plan");
    const rows = await placesOf(t, [root, child]);
    expect(rows.filter((x) => x.place !== `w:${ws._id}`)).toEqual([]);
    expect(new Set(rows.map((x) => x.table))).toEqual(new Set([...rows.map((x) => x.table), "documents", "blocks", "commentThreads", "comments", "documentSnapshots", "documentTags", "tasks", "files", "stars", "documentText"]));
    expect((await blocksOf(a, root)).map((b) => [b.id, b.text])).toEqual(before.map((b) => [b.id, b.text]));
    expect((await docRow(t, child)).parentDocumentId).toBe((await docRow(t, root))._id);

    // Its tag is the workspace's own; Personal's stays where it was.
    const tags = (await a.as.query(api.organization.index, { scope })).tags;
    expect(tags.map((x: { name: string }) => x.name)).toContain("Launch");
    expect(tags.map((x: { id: string }) => x.id)).not.toContain(tag);

    // Storage and note counts follow.
    expect(await personalUsed(t, a)).toBe(personalBefore - "png-bytes!".length);
    expect(ws.storageUsedBytes).toBe("png-bytes!".length);
    expect(ws.documentCount).toBe(countBefore + 2);
    // Search finds it in its new place only.
    const found = async (s: ScopeArg) => JSON.stringify(await a.as.query(api.search.documents, { scope: s, query: "Ship the thing" }));
    expect(await found(scope)).toContain(root);
    expect(await found(PERSONAL)).not.toContain(root);
    expect((await verifyAccountModel(t)) as { problems?: unknown[] }).toMatchObject({ done: true });
  });

  test("a workspace note to Personal and back: devices are told, and the note is never dropped", async () => {
    const t = setup();
    const a = await person(t, "move-back@example.com");
    const { scope } = await teamWorkspace(a, "Acme");
    const id = await newDoc(a, "Trip", scope);
    await addBlocks(a, scope, id, [words("one"), words("two", "b")]);
    const wsHead = (await a.as.query(api.sync.pullAll, { scope, cursor: 0 })).head;
    const myHead = (await a.as.query(api.sync.pullAll, { scope: PERSONAL, cursor: 0 })).head;

    await a.as.mutation(api.moves.moveTo, { documentId: id, destination: PERSONAL });
    const left = await a.as.query(api.sync.pullAll, { scope, cursor: wsHead });
    expect(left.removed).toEqual([{ kind: "document", id }]);
    const came = await a.as.query(api.sync.pullAll, { scope: PERSONAL, cursor: myHead });
    expect(came.documents.map((d) => d.id)).toContain(id);
    expect(came.blocks.filter((b) => b.documentId === id)).toHaveLength(2);
    const seqs = came.blocks.map((b) => b.seq);
    expect(Math.max(...seqs)).toBeLessThanOrEqual(came.head);

    await a.as.mutation(api.moves.moveTo, { documentId: id, destination: scope });
    const back = await a.as.query(api.sync.pullAll, { scope, cursor: wsHead });
    expect(back.documents.map((d) => d.id)).toContain(id);
    expect(back.removed).toEqual([]);
    expect((await a.as.query(api.sync.pullAll, { scope: PERSONAL, cursor: myHead })).removed).toEqual([{ kind: "document", id }]);
  });

  test("an edit made on another device before it heard of the move still lands on the note", async () => {
    const t = setup();
    const a = await person(t, "move-late@example.com");
    const { scope } = await teamWorkspace(a, "Acme");
    const id = await newDoc(a, "Late");
    await a.as.mutation(api.moves.moveTo, { documentId: id, destination: scope });
    await addBlocks(a, PERSONAL, id, [words("typed offline")]);
    expect((await blocksOf(a, id)).map((b) => b.type)).toEqual(["paragraph"]);
    const places = await placesOf(t, [id]);
    expect(new Set(places.map((p) => p.place)).size).toBe(1);
  });

  test("who may move: people who could delete it, into places where they can add pages", async () => {
    const t = setup();
    const a = await person(t, "move-owner@example.com");
    const b = await person(t, "move-editor@example.com");
    const c = await person(t, "move-viewer@example.com");
    const { workspaceId, scope } = await teamWorkspace(a, "Acme");
    await join(t, a, b, "move-editor@example.com", workspaceId, "editor");
    await join(t, a, c, "move-viewer@example.com", workspaceId, "viewer");
    const theirs = await newDoc(a, "Company plan", scope);
    const own = await newDoc(b, "My draft", scope);
    // An editor can't take someone else's note out of the workspace, only their own.
    await expect(b.as.mutation(api.moves.moveTo, { documentId: theirs, destination: PERSONAL })).rejects.toThrow(/can't move/i);
    await b.as.mutation(api.moves.moveTo, { documentId: own, destination: PERSONAL });
    await expect(a.as.query(api.documents.get, { documentId: own })).resolves.toBeNull();
    // A viewer can't add to the workspace.
    const mine = await newDoc(c, "Viewer note");
    await expect(c.as.mutation(api.moves.moveTo, { documentId: mine, destination: scope })).rejects.toThrow();
    expect((await docRow(t, mine)).ownerProfileId).toBe(c.profileId);
    // Nor can anyone outside see that the note exists.
    const d = await person(t, "move-stranger@example.com");
    await expect(d.as.mutation(api.moves.moveTo, { documentId: theirs, destination: PERSONAL })).rejects.toThrow(/not found/i);
  });

  test("sharing starts over: grants, invitations and public links don't follow the note", async () => {
    const t = setup();
    const a = await person(t, "move-share@example.com");
    const b = await person(t, "move-guest@example.com");
    const { scope } = await teamWorkspace(a, "Acme");
    const id = await newDoc(a, "Shared");
    await t.run(async (ctx) => {
      const doc = (await ctx.db.query("documents").withIndex("by_public_id", (q) => q.eq("publicId", id)).unique())!;
      const place = { ownerProfileId: a.profileId as Id<"profiles"> };
      await ctx.db.insert("documentPermissions", { documentId: doc._id, ...place, profileId: b.profileId as Id<"profiles">, role: "editor", grantedBy: a.profileId as Id<"profiles">, createdAt: 1 });
      await ctx.db.insert("publicLinks", { publicId: ulid(), documentId: doc._id, ...place, tokenHash: "h", tokenHint: "h", allowIndexing: false, createdBy: a.profileId as Id<"profiles">, createdAt: 1, viewCount: 0 });
    });
    await b.as.mutation(api.documents.setStarred, { documentId: id, starred: true });
    expect(await b.as.query(api.documents.get, { documentId: id })).not.toBeNull();
    await a.as.mutation(api.moves.moveTo, { documentId: id, destination: scope });
    expect(await b.as.query(api.documents.get, { documentId: id })).toBeNull();
    const left = await t.run(async (ctx) => ({ grants: await ctx.db.query("documentPermissions").collect(), links: await ctx.db.query("publicLinks").collect(), stars: await ctx.db.query("stars").collect() }));
    expect(left.grants).toEqual([]);
    expect(left.links.every((l) => l.revokedAt !== undefined)).toBe(true);
    expect(left.stars).toEqual([]);
  });

  test("a restricted page stays restricted in the workspace it goes to", async () => {
    const t = setup();
    const a = await person(t, "move-private@example.com");
    const b = await person(t, "move-colleague@example.com");
    const one = await teamWorkspace(a, "One");
    const two = await teamWorkspace(a, "Two");
    await join(t, a, b, "move-colleague@example.com", two.workspaceId, "editor");
    const id = await newDoc(a, "Salaries", one.scope);
    await a.as.mutation(api.sharing.setAccessMode, { documentId: id, mode: "restricted" });
    await a.as.mutation(api.moves.moveTo, { documentId: id, destination: two.scope });
    expect(await b.as.query(api.documents.get, { documentId: id })).toBeNull();
    expect(await a.as.query(api.documents.get, { documentId: id })).not.toBeNull();
  });

  test("refused: the place it's already in, a note in Trash, a folder of another place, a full place", async () => {
    const t = setup();
    const a = await person(t, "move-refused@example.com");
    const { workspaceId, scope } = await teamWorkspace(a, "Acme");
    const id = await newDoc(a, "Note");
    await expect(a.as.mutation(api.moves.moveTo, { documentId: id, destination: PERSONAL })).rejects.toThrow(/already/i);
    const mine = await folder(a, PERSONAL, "Mine");
    await expect(a.as.mutation(api.moves.moveTo, { documentId: id, destination: scope, folderId: mine })).rejects.toThrow(/folder not found/i);
    await uploadInto(t, id, "0123456789");
    await t.run(async (ctx) => {
      const ws = (await ctx.db.query("workspaces").withIndex("by_public_id", (q) => q.eq("publicId", workspaceId)).unique())!;
      await ctx.db.patch(ws._id, { storageQuotaOverrideBytes: 5 });
    });
    await expect(a.as.mutation(api.moves.moveTo, { documentId: id, destination: scope })).rejects.toThrow(/storage/i);
    expect((await docRow(t, id)).ownerProfileId).toBe(a.profileId);
    await a.as.mutation(api.documents.moveToTrash, { documentId: id });
    await expect(a.as.mutation(api.moves.moveTo, { documentId: id, destination: scope })).rejects.toThrow(/Trash/);
  });

  test("a to-do given to someone who can't open the new place is no longer theirs", async () => {
    const t = setup();
    const a = await person(t, "move-todo@example.com");
    const b = await person(t, "move-assignee@example.com");
    const { workspaceId, scope } = await teamWorkspace(a, "Acme");
    await join(t, a, b, "move-assignee@example.com", workspaceId, "editor");
    const id = await newDoc(a, "Work", scope);
    await addBlocks(a, scope, id, [block("todo", { checked: false, assigneeId: b.profileId }, [{ type: "text", text: "Do it" }])]);
    const tasks = async () => await t.run(async (ctx) => (await ctx.db.query("tasks").collect()).filter((x) => x.title === "Do it"));
    expect((await tasks())[0]!.assigneeId).toBe(b.profileId);
    await a.as.mutation(api.moves.moveTo, { documentId: id, destination: PERSONAL });
    expect((await tasks())[0]!.assigneeId).toBeUndefined();
  });
});

/** A Personal folder "Client" (2 notes) with a subfolder "Invoices" (1 note), and links between its notes. */
async function clientFolder(a: Person, scope: ScopeArg = PERSONAL) {
  const top = await folder(a, scope, "Client");
  const sub = await folder(a, scope, "Invoices", top);
  const brief = await newDoc(a, "Brief", scope, { folderId: top });
  const notes = await newDoc(a, "Notes", scope, { folderId: top });
  const march = await newDoc(a, "March", scope, { folderId: sub });
  await addBlocks(a, scope, brief, [block("paragraph", {}, [{ type: "pageLink", documentId: march, label: "March" }])]);
  return { top, sub, brief, notes, march };
}

describe("move a folder to another place", () => {
  test("its subfolders and notes go with it, and the original folder is gone", async () => {
    const t = setup();
    const a = await person(t, "move-folder@example.com");
    const { scope } = await teamWorkspace(a, "Acme");
    const src = await clientFolder(a);
    await a.as.mutation(api.organization.setFolderColor, { folderId: src.top, color: "blue" });
    const color = (await folderRow(t, src.top)).color;
    const r = await a.as.mutation(api.moves.moveFolder, { folderId: src.top, destination: scope });
    expect(r).toMatchObject({ name: "Client", place: "Acme", notes: 3, left: 0, more: false });
    const there = await foldersIn(a, scope);
    expect(there.map((f: { name: string }) => f.name).sort()).toEqual(["Client", "Invoices"]);
    const top = there.find((f: { name: string }) => f.name === "Client")!;
    const sub = there.find((f: { name: string }) => f.name === "Invoices")!;
    expect(top.id).toBe(r.id);
    expect(top.color).toBe(color);
    expect(sub.parentFolderId).toBe(top.id);
    expect(await titlesInFolder(a, scope, top.id)).toEqual(["Brief", "Notes"]);
    expect(await titlesInFolder(a, scope, sub.id)).toEqual(["March"]);
    // The notes themselves moved.
    expect((await docRow(t, src.brief)).folderId).toBe((await folderRow(t, top.id))._id);
    expect((await foldersIn(a, PERSONAL)).map((f: { name: string }) => f.name)).not.toContain("Client");
    expect((await foldersIn(a, PERSONAL)).map((f: { name: string }) => f.name)).not.toContain("Invoices");
  });

  test("a big folder keeps going in the background until everything is there", async () => {
    vi.useFakeTimers();
    const t = setup();
    const a = await person(t, "move-big@example.com");
    const { scope } = await teamWorkspace(a, "Acme");
    const top = await folder(a, PERSONAL, "Archive");
    for (let i = 0; i < 45; i++) await newDoc(a, `N${i}`, PERSONAL, { folderId: top });
    const r = await a.as.mutation(api.moves.moveFolder, { folderId: top, destination: scope });
    expect(r.more).toBe(true);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await titlesInFolder(a, scope, r.id)).toHaveLength(45);
    expect((await folderRow(t, top)).deletedAt).toBeDefined();
  });

  test("notes the person can't take stay, in their folder", async () => {
    const t = setup();
    const a = await person(t, "move-mixed-owner@example.com");
    const b = await person(t, "move-mixed@example.com");
    const { workspaceId, scope } = await teamWorkspace(a, "Acme");
    await join(t, a, b, "move-mixed@example.com", workspaceId, "editor");
    const top = await folder(b, scope, "Mixed");
    await newDoc(a, "Company", scope, { folderId: top });
    await newDoc(b, "Mine", scope, { folderId: top });
    const r = await b.as.mutation(api.moves.moveFolder, { folderId: top, destination: PERSONAL });
    expect(r).toMatchObject({ notes: 1, left: 1 });
    expect(await titlesInFolder(b, PERSONAL, r.id)).toEqual(["Mine"]);
    expect(await titlesInFolder(a, scope, top)).toEqual(["Company"]);
    expect((await folderRow(t, top)).deletedAt).toBeUndefined();
  });

  test("a folder whose notes can't be taken at all isn't half moved", async () => {
    const t = setup();
    const a = await person(t, "move-none-owner@example.com");
    const b = await person(t, "move-none@example.com");
    const { workspaceId, scope } = await teamWorkspace(a, "Acme");
    await join(t, a, b, "move-none@example.com", workspaceId, "editor");
    const top = await folder(a, scope, "Company");
    await newDoc(a, "Plan", scope, { folderId: top });
    await expect(b.as.mutation(api.moves.moveFolder, { folderId: top, destination: PERSONAL })).rejects.toThrow(/can't move/i);
    expect((await foldersIn(b, PERSONAL)).map((f: { name: string }) => f.name)).not.toContain("Company");
  });

  test("into a folder there, unless that nests too deep", async () => {
    const t = setup();
    const a = await person(t, "move-deep@example.com");
    const { scope } = await teamWorkspace(a, "Acme");
    const src = await clientFolder(a);
    let at = await folder(a, scope, "1");
    const first = at;
    for (const n of ["2", "3", "4"]) at = await folder(a, scope, n, at);
    await expect(a.as.mutation(api.moves.moveFolder, { folderId: src.top, destination: scope, parentFolderId: at })).rejects.toThrow(/deep|level/i);
    const r = await a.as.mutation(api.moves.moveFolder, { folderId: src.top, destination: scope, parentFolderId: first });
    expect((await folderRow(t, r.id)).parentFolderId).toBe((await folderRow(t, first))._id);
  });

  test("a note in Trash stays in the Trash it's in", async () => {
    const t = setup();
    const a = await person(t, "move-trash@example.com");
    const { scope } = await teamWorkspace(a, "Acme");
    const src = await clientFolder(a);
    await a.as.mutation(api.documents.moveToTrash, { documentId: src.notes });
    const r = await a.as.mutation(api.moves.moveFolder, { folderId: src.top, destination: scope });
    expect(r).toMatchObject({ notes: 2, left: 0 });
    const trashed = await docRow(t, src.notes);
    expect(trashed.ownerProfileId).toBe(a.profileId);
    expect(trashed.folderId).toBeUndefined();
    expect((await folderRow(t, src.top)).deletedAt).toBeDefined();
  });
});

describe("copy a folder to another place", () => {
  test("new folders with copies of the notes, links between them following; the original is untouched", async () => {
    const t = setup();
    const a = await person(t, "copy-folder@example.com");
    const { scope } = await teamWorkspace(a, "Acme");
    const src = await clientFolder(a);
    const r = await a.as.mutation(api.copies.copyFolder, { folderId: src.top, destination: scope });
    expect(r).toMatchObject({ name: "Client", place: "Acme", notes: 3, more: false });
    expect(await titlesInFolder(a, scope, r.id)).toEqual(["Brief", "Notes"]);
    const sub = (await foldersIn(a, scope)).find((f: { name: string }) => f.name === "Invoices")!;
    expect(sub.parentFolderId).toBe(r.id);
    const inSub = (await a.as.query(api.documents.list, { scope, view: "folder", folderId: sub.id, paginationOpts: { numItems: 10, cursor: null } })).page;
    const brief = (await a.as.query(api.documents.list, { scope, view: "folder", folderId: r.id, paginationOpts: { numItems: 10, cursor: null } })).page.find((d) => d.title === "Brief")!;
    const text = (await blocksOf(a, brief.id))[0]!.text as { documentId?: string }[];
    expect(text.find((n) => n.documentId)!.documentId).toBe(inSub[0]!.id);
    expect(inSub[0]!.id).not.toBe(src.march);
    // The original is as it was.
    expect(await titlesInFolder(a, PERSONAL, src.top)).toEqual(["Brief", "Notes"]);
  });

  test("a big folder keeps going in the background", async () => {
    vi.useFakeTimers();
    const t = setup();
    const a = await person(t, "copy-big@example.com");
    const { scope } = await teamWorkspace(a, "Acme");
    const top = await folder(a, PERSONAL, "Archive");
    for (let i = 0; i < 45; i++) await newDoc(a, `N${i}`, PERSONAL, { folderId: top });
    const r = await a.as.mutation(api.copies.copyFolder, { folderId: top, destination: scope });
    expect(r.more).toBe(true);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await titlesInFolder(a, scope, r.id)).toHaveLength(45);
  });

  test("a copy in the same place is named as one", async () => {
    const t = setup();
    const a = await person(t, "copy-here@example.com");
    const src = await clientFolder(a);
    const r = await a.as.mutation(api.copies.copyFolder, { folderId: src.top, destination: PERSONAL });
    expect(r.name).toBe("Client (copy)");
    expect(await titlesInFolder(a, PERSONAL, r.id)).toEqual(["Brief", "Notes"]);
  });

  test("a reader can copy a folder out; a viewer can't copy one in", async () => {
    const t = setup();
    const a = await person(t, "copy-reader-owner@example.com");
    const b = await person(t, "copy-reader@example.com");
    const { workspaceId, scope } = await teamWorkspace(a, "Acme");
    await join(t, a, b, "copy-reader@example.com", workspaceId, "viewer");
    const src = await clientFolder(a, scope);
    const hidden = await newDoc(a, "Hidden", scope, { folderId: src.top });
    await a.as.mutation(api.sharing.setAccessMode, { documentId: hidden, mode: "restricted" });
    const r = await b.as.mutation(api.copies.copyFolder, { folderId: src.top, destination: PERSONAL });
    expect(await titlesInFolder(b, PERSONAL, r.id)).toEqual(["Brief", "Notes"]);
    const mine = await folder(b, PERSONAL, "Mine");
    await expect(b.as.mutation(api.copies.copyFolder, { folderId: mine, destination: scope })).rejects.toThrow();
  });
});

describe("devices that already have the note", () => {
  test("a copy kept from before the move still hears of every later edit, in a quieter place too", async () => {
    const t = setup();
    const a = await person(t, "move-held@example.com");
    const { scope } = await teamWorkspace(a, "Acme");
    // Personal has seen many more changes than the new workspace.
    for (let i = 0; i < 12; i++) await newDoc(a, `Busy ${i}`);
    const id = await newDoc(a, "Note");
    await addBlocks(a, PERSONAL, id, [words("Before")]);
    const held = (await a.as.query(api.blocks.list, { documentId: id }))!;
    await a.as.mutation(api.moves.moveTo, { documentId: id, destination: scope });
    const line = words("After", "b");
    await addBlocks(a, scope, id, [line]);
    const changes = (await a.as.query(api.blocks.changes, { documentId: id, since: held.head }))!;
    expect(changes.blocks.map((b) => b.id)).toContain(line.id);
    expect(changes.head).toBeGreaterThan(held.head);
  });
});

describe("moving synced and encrypted notes", () => {
  const synced = (sourceId: string) => block("synced", { sourceId });
  async function source(p: Person, noteId: string, scope: ScopeArg, text: string) {
    const id = ulid();
    await push(p, scope, [{ opId: ulid(), kind: "document.create", document: { id, parentDocumentId: null, folderId: null, kind: "synced", title: "", icon: null, scope } }]);
    await addBlocks(p, scope, id, [words(text)]);
    await addBlocks(p, scope, noteId, [synced(id)]);
    return id;
  }

  test("synced content only the note shows goes with it; content another note shows stays", async () => {
    const t = setup();
    const a = await person(t, "move-synced@example.com");
    const { workspaceId, scope } = await teamWorkspace(a, "Acme");
    const [one, two] = [await newDoc(a, "One"), await newDoc(a, "Two")];
    const own = await source(a, one, PERSONAL, "Only here");
    const shared = await source(a, one, PERSONAL, "In both");
    await addBlocks(a, PERSONAL, two, [synced(shared)]);
    const ws = await workspaceRow(t, workspaceId);
    const r = await a.as.mutation(api.moves.moveTo, { documentId: one, destination: scope });
    expect(r.pages).toBe(1);
    expect((await docRow(t, own)).workspaceId).toBe(ws._id);
    expect((await docRow(t, shared)).ownerProfileId).toBe(a.profileId);
    expect((await verifyAccountModel(t)).done).toBe(true);
  });

  test("an encrypted place takes no moved notes or folders, and nothing changes", async () => {
    const t = setup();
    const p = await person(t, "move-sealed@example.com");
    const { scope } = await teamWorkspace(p, "Acme");
    const top = await folder(p, scope, "Client");
    const id = await newDoc(p, "Note", scope, { folderId: top });
    await encryptScope(t, p, { level: "selected" });
    await expect(p.as.mutation(api.moves.moveTo, { documentId: id, destination: PERSONAL })).rejects.toThrow();
    await expect(p.as.mutation(api.moves.moveFolder, { folderId: top, destination: PERSONAL })).rejects.toThrow();
    expect((await docRow(t, id)).workspaceId).toBeDefined();
    expect((await foldersIn(p, PERSONAL)).map((f) => f.name)).not.toContain("Client");
  });
});
