// Move to another place (convex/moves.ts) and copy a folder (convex/copies.ts copyFolder): notes and folders
// between your Personal and workspaces.
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { SCHEMA_VERSION } from "@folevi/editor-schema";
import { SCOPED_TABLES, scopeKey } from "../../convex/lib/scope";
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

  test("notes the person can't see stay without a word, and their pages' ids aren't given away", async () => {
    const t = setup();
    const a = await person(t, "move-hidden-owner@example.com");
    const b = await person(t, "move-hidden@example.com");
    const { workspaceId, scope } = await teamWorkspace(a, "Acme");
    await join(t, a, b, "move-hidden@example.com", workspaceId, "editor");
    const top = await folder(b, scope, "Mixed");
    for (const title of ["Layoffs", "Pay"]) await a.as.mutation(api.sharing.setAccessMode, { documentId: await newDoc(a, title, scope, { folderId: top }), mode: "restricted" });
    await newDoc(b, "Mine", scope, { folderId: top });
    const r = await b.as.mutation(api.moves.moveFolder, { folderId: top, destination: PERSONAL });
    expect(r).toMatchObject({ notes: 1, left: 0, problem: null });
    expect(await titlesInFolder(a, scope, top)).toEqual(["Layoffs", "Pay"]);

    const parent = await newDoc(a, "Private", scope);
    const child = await newDoc(a, "Under it", scope, { parentDocumentId: parent });
    await a.as.mutation(api.sharing.setAccessMode, { documentId: parent, mode: "restricted" });
    await a.as.mutation(api.moves.moveTo, { documentId: parent, destination: PERSONAL });
    const gone = await t.run(async (ctx) => (await ctx.db.query("e2eeTombstones").collect()).filter((x) => x.publicId === parent || x.publicId === child));
    expect(gone.map((x) => x.restricted)).toEqual([true, true]);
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

/** Moves the note rows' own folder state on, as a device would between two background steps. */
const patchFolder = async (t: T, publicId: string, fields: Partial<Doc<"folders">>) => {
  const row = await folderRow(t, publicId);
  await t.run(async (ctx) => await ctx.db.patch(row._id, fields));
};
const notices = async (t: T, p: Person) => await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.profileId === p.profileId && n.kind === "system"));
async function filledFolder(a: Person, count: number) {
  const top = await folder(a, PERSONAL, "Archive");
  for (let i = 0; i < count; i++) await newDoc(a, `N${i}`, PERSONAL, { folderId: top });
  return top;
}

describe("what must not follow a moved note", () => {
  test("a sub-page in Trash stays in the Trash it's in, and the team can't see it", async () => {
    const t = setup();
    const a = await person(t, "stay-trash@example.com");
    const b = await person(t, "stay-trash-b@example.com");
    const { workspaceId, scope } = await teamWorkspace(a, "Acme");
    await join(t, a, b, "stay-trash-b@example.com", workspaceId, "editor");
    const root = await newDoc(a, "Plan");
    const kept = await newDoc(a, "Details", PERSONAL, { parentDocumentId: root });
    const secret = await newDoc(a, "Secret draft", PERSONAL, { parentDocumentId: root });
    const under = await newDoc(a, "Under it", PERSONAL, { parentDocumentId: secret });
    await a.as.mutation(api.documents.moveToTrash, { documentId: secret });
    const r = await a.as.mutation(api.moves.moveTo, { documentId: root, destination: scope });
    expect(r.pages).toBe(2);
    expect((await docRow(t, kept)).workspaceId).toBeDefined();
    for (const id of [secret, under]) {
      expect((await docRow(t, id)).ownerProfileId).toBe(a.profileId);
      expect(await b.as.query(api.documents.get, { documentId: id })).toBeNull();
    }
    // It can still be restored where it was.
    await a.as.mutation(api.documents.restoreFromTrash, { documentId: secret });
    expect(await docRow(t, secret)).toMatchObject({ inTrash: false });
    expect((await docRow(t, secret)).parentDocumentId).toBeUndefined();
    expect((await docRow(t, under)).parentDocumentId).toBe((await docRow(t, secret))._id);
    expect(await titlesIn(a, PERSONAL)).toContain("Secret draft");
  });

  test("a trashed page left behind by a restricted note is still restricted", async () => {
    const t = setup();
    const a = await person(t, "stay-restricted@example.com");
    const b = await person(t, "stay-restricted-b@example.com");
    const { workspaceId, scope } = await teamWorkspace(a, "Acme");
    await join(t, a, b, "stay-restricted-b@example.com", workspaceId, "editor");
    const root = await newDoc(a, "Salaries", scope);
    const child = await newDoc(a, "Old salaries", scope, { parentDocumentId: root });
    await a.as.mutation(api.sharing.setAccessMode, { documentId: root, mode: "restricted" });
    await a.as.mutation(api.documents.moveToTrash, { documentId: child });
    await a.as.mutation(api.moves.moveTo, { documentId: root, destination: PERSONAL });
    expect((await docRow(t, child)).workspaceId).toBeDefined();
    expect(await b.as.query(api.documents.get, { documentId: child })).toBeNull();
    expect(await a.as.query(api.documents.get, { documentId: child })).not.toBeNull();
  });

  test("whoever moves a note still opens its restricted sub-pages", async () => {
    const t = setup();
    const owner = await person(t, "sub-owner@example.com");
    const admin = await person(t, "sub-admin@example.com");
    const maker = await person(t, "sub-maker@example.com");
    const one = await teamWorkspace(owner, "One");
    const two = await teamWorkspace(owner, "Two");
    await join(t, owner, admin, "sub-admin@example.com", one.workspaceId, "admin");
    await join(t, owner, maker, "sub-maker@example.com", one.workspaceId, "editor");
    await join(t, owner, admin, "sub-admin@example.com", two.workspaceId, "editor");
    const root = await newDoc(admin, "Hiring", one.scope);
    const child = await newDoc(maker, "Offers", one.scope, { parentDocumentId: root });
    const other = await newDoc(admin, "Open page", one.scope, { parentDocumentId: root });
    await owner.as.mutation(api.sharing.setAccessMode, { documentId: child, mode: "restricted" });
    expect(await admin.as.query(api.documents.get, { documentId: child })).not.toBeNull();
    await admin.as.mutation(api.moves.moveTo, { documentId: root, destination: two.scope });
    expect(await admin.as.query(api.documents.get, { documentId: child })).not.toBeNull();
    // Only the page that needs it gets a grant.
    const grants = await t.run(async (ctx) => await ctx.db.query("documentPermissions").collect());
    expect(grants.map((g) => g.documentId)).toEqual([(await docRow(t, child))._id]);
    expect((await docRow(t, other)).workspaceId).toBe((await workspaceRow(t, two.workspaceId))._id);
  });

  test("what encryption left on the note goes; other people's sealed study schedules stay for their devices", async () => {
    const t = setup();
    const a = await person(t, "leftover@example.com");
    const { scope } = await teamWorkspace(a, "Acme");
    const id = await newDoc(a, "Once encrypted");
    const doc = await docRow(t, id);
    const place = { ownerProfileId: a.profileId as Id<"profiles"> };
    await t.run(async (ctx) => {
      // Encryption was on here once: turned off, the place keeps its row.
      await ctx.db.insert("e2eeSpaces", { ...place, scopeKey: scopeKey({ kind: "personal", profileId: place.ownerProfileId }), level: "standard", state: "off", switches: { foliAi: "off", backgroundAi: false, searchEverywhere: false, apps: false, emailToNote: false, webClipper: false, notificationPreviews: false }, currentKeyVersion: 1, lockedCount: 0, changedBy: place.ownerProfileId, changedAt: 1, seq: 1 });
      await ctx.db.insert("e2eeMirrors", { ...place, purpose: "search", documentId: doc._id, title: "Once encrypted", text: "readable", contentHash: "h", updatedAt: 1 });
      const sealed = { ...place, documentId: doc._id, profileId: a.profileId as Id<"profiles">, keyVersion: 1, sealed: new ArrayBuffer(4), size: 4, rev: 1, updatedBy: a.profileId as Id<"profiles">, updatedAt: 1, seq: 1 };
      await ctx.db.insert("e2eeRecords", { ...sealed, kind: "studyReview", recordId: "s" });
      await ctx.db.insert("e2eeRecords", { ...sealed, kind: "fileText", recordId: "f" });
    });
    await a.as.mutation(api.moves.moveTo, { documentId: id, destination: scope });
    const left = await t.run(async (ctx) => ({ mirrors: await ctx.db.query("e2eeMirrors").collect(), records: await ctx.db.query("e2eeRecords").collect() }));
    expect(left.mirrors).toEqual([]);
    expect(left.records.map((r) => r.kind)).toEqual(["studyReview"]);
  });

  test("a webhook event queued in the old place isn't sent with the new place's details", async () => {
    const t = setup();
    const a = await person(t, "hook-move@example.com");
    const { scope } = await teamWorkspace(a, "Acme");
    const id = await newDoc(a, "Note");
    const doc = await docRow(t, id);
    const eventId = await t.run(async (ctx) => {
      const webhookId = await ctx.db.insert("webhooks", { profileId: a.profileId as Id<"profiles">, url: "https://example.com/hook", secretSealed: "s", events: ["note.updated"], personal: true, workspaceIds: [], enabled: true, failedInARow: 0, createdAt: 1 });
      await ctx.db.insert("webhookPlaces", { webhookId, profileId: a.profileId as Id<"profiles">, place: `p:${a.profileId}`, events: ["note.updated"] });
      return await ctx.db.insert("webhookEvents", { place: `p:${a.profileId}`, type: "note.updated", documentId: doc._id, createdAt: 1 });
    });
    await a.as.mutation(api.moves.moveTo, { documentId: id, destination: scope });
    await t.mutation(internal.webhooks.fanout, { eventId });
    expect(await t.run(async (ctx) => await ctx.db.query("webhookDeliveries").collect())).toEqual([]);
  });
});

describe("a folder on its way when something changes", () => {
  test("the right to add there ends midway: the rest stays and the person is told, moving or copying", async () => {
    vi.useFakeTimers();
    for (const how of ["move", "copy"] as const) {
      const t = setup();
      const o = await person(t, `mid-owner-${how}@example.com`);
      const a = await person(t, `mid-${how}@example.com`);
      const { workspaceId, scope } = await teamWorkspace(o, "Acme");
      await join(t, o, a, `mid-${how}@example.com`, workspaceId, "editor");
      const top = await filledFolder(a, 45);
      const args = { folderId: top, destination: scope };
      const r = how === "move" ? await a.as.mutation(api.moves.moveFolder, args) : await a.as.mutation(api.copies.copyFolder, args);
      expect(r.more).toBe(true);
      const there = (await titlesInFolder(o, scope, r.id)).length;
      await t.run(async (ctx) => {
        for (const m of await ctx.db.query("workspaceMembers").collect()) if (m.profileId === a.profileId) await ctx.db.delete(m._id);
      });
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      expect(await titlesInFolder(o, scope, r.id)).toHaveLength(there);
      expect(await titlesInFolder(a, PERSONAL, top)).toHaveLength(how === "move" ? 45 - there : 45);
      const told = await notices(t, a);
      expect(told.map((n) => n.title)).toEqual([expect.stringContaining(`${45 - there} notes`)]);
      expect(told[0]!.body).toMatch(/can't add/i);
    }
  });

  test("the new folder is deleted or locked midway: nothing more goes in", async () => {
    vi.useFakeTimers();
    for (const [how, change] of [["move", { deletedAt: 1 }], ["move", { locked: true }], ["copy", { locked: true }]] as const) {
      const t = setup();
      const a = await person(t, "mid-folder@example.com");
      const { scope } = await teamWorkspace(a, "Acme");
      const top = await filledFolder(a, 45);
      const args = { folderId: top, destination: scope };
      const r = how === "move" ? await a.as.mutation(api.moves.moveFolder, args) : await a.as.mutation(api.copies.copyFolder, args);
      const to = await folderRow(t, r.id);
      const inIt = async () => await t.run(async (ctx) => (await ctx.db.query("documents").withIndex("by_folder", (q) => q.eq("folderId", to._id)).collect()).length);
      const there = await inIt();
      await patchFolder(t, r.id, change);
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      expect(await inIt()).toBe(there);
      expect((await folderRow(t, top)).deletedAt).toBeUndefined();
      expect((await notices(t, a)).map((n) => n.title)).toEqual([expect.stringContaining(`${45 - there} notes`)]);
    }
  });

  test("a note that grew too long to copy is left out, and the notes after it are still copied", async () => {
    vi.useFakeTimers();
    const t = setup();
    const a = await person(t, "mid-long@example.com");
    const { scope } = await teamWorkspace(a, "Acme");
    const top = await filledFolder(a, 45);
    const r = await a.as.mutation(api.copies.copyFolder, { folderId: top, destination: scope });
    await t.run(async (ctx) => {
      const doc = (await ctx.db.query("documents").collect()).find((d) => d.title === "N30" && d.ownerProfileId)!;
      for (let i = 0; i < 101; i++) {
        const { _id, _creationTime, ...row } = doc;
        await ctx.db.insert("documents", { ...row, publicId: ulid(), title: `Sub ${i}`, parentDocumentId: doc._id, folderId: undefined });
      }
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const titles = await titlesInFolder(a, scope, r.id);
    expect(titles).toHaveLength(44);
    expect(titles).not.toContain("N30");
    expect((await notices(t, a)).map((n) => n.title)).toEqual([expect.stringMatching(/^1 note /)]);
  });
});

test("a note with more sub-pages than one move can take is refused, and nothing changes", async () => {
  const t = setup();
  const a = await person(t, "move-many@example.com");
  const { scope } = await teamWorkspace(a, "Acme");
  const root = await newDoc(a, "Wiki");
  for (let i = 0; i < 80; i++) await newDoc(a, `Page ${i}`, PERSONAL, { parentDocumentId: root });
  await expect(a.as.mutation(api.moves.moveTo, { documentId: root, destination: scope })).rejects.toThrow(/up to 80 pages/);
  expect((await docRow(t, root)).ownerProfileId).toBe(a.profileId);
});
