// Importing Apple Notes again (convex/imports.ts, packages/editor-schema importSync.ts): a note that came in
// before is never made twice. Unchanged notes stay as they are; a note changed in Notes is updated in place (the
// page as it was kept in its history); a page edited in Folevi keeps its text and only gets what's missing; a
// page from the old importer (no key, dead links for its pictures) is found by folder and title and repaired.
import { describe, expect, test } from "vitest";
import { api } from "../../convex/_generated/api";
import { join, person, PERSONAL, setup, teamWorkspace, ulid, type T } from "./helpers";

type Person = Awaited<ReturnType<typeof person>>;

async function folder(a: Person, name: string) {
  const id = ulid();
  await a.as.mutation(api.organization.createFolder, { scope: PERSONAL, id, name });
  return id;
}

async function pages(t: T) {
  return await t.run(async (ctx) => {
    const docs = (await ctx.db.query("documents").collect()).filter((d) => !d.inTrash && d.title === "Trip");
    return await Promise.all(
      docs.map(async (d) => {
        const blocks = (await ctx.db.query("blocks").withIndex("by_document", (q) => q.eq("documentId", d._id)).collect()).filter((b) => b.deletedAt === undefined).sort((x, y) => (x.rank < y.rank ? -1 : 1));
        const snapshots = await ctx.db.query("documentSnapshots").withIndex("by_document", (q) => q.eq("documentId", d._id)).collect();
        return { id: d.publicId, title: d.title, importKey: d.importKey, source: d.importSource, blocks: blocks.map((b) => ({ id: b.blockId, type: b.type, props: b.props, text: b.text })), versions: snapshots.length };
      }),
    );
  });
}

const note = (folderId: string, o: { content: string; modified: number; imageMap?: Record<string, string>; fileMap?: Record<string, { fileId: string; name: string; size: number; mimeType: string }>; keys?: Record<string, string>; missing?: number }) => ({
  scope: PERSONAL,
  filename: "Trip.md",
  content: o.content,
  format: "markdown" as const,
  folderId,
  updatedAt: o.modified,
  importKey: "apple-notes:x-coredata://A/ICNote/p1",
  importModified: o.modified,
  ...(o.imageMap ? { imageMap: o.imageMap } : {}),
  ...(o.fileMap ? { fileMap: o.fileMap } : {}),
  ...(o.keys ? { attachmentKeys: o.keys } : {}),
  missingAttachments: o.missing ?? 0,
});

describe("a restricted page with the same title or key", () => {
  test("isn't read, changed or given away by a member's import", async () => {
    const t = setup();
    const owner = await person(t, "import-owner@example.com");
    const member = await person(t, "import-member@example.com");
    const { workspaceId, scope } = await teamWorkspace(owner, "Acme");
    await join(t, owner, member, "import-member@example.com", workspaceId, "editor");
    const f = ulid();
    await owner.as.mutation(api.organization.createFolder, { scope, id: f, name: "Travel" });
    const byTitle = await owner.as.mutation(api.imports.importText, { scope, filename: "Trip.md", format: "markdown", folderId: f, content: "# Trip\n\nSalaries are secret" });
    await owner.as.mutation(api.sharing.setAccessMode, { documentId: byTitle.document.id, mode: "restricted" });

    const mine = { ...note(f, { content: "# Trip\n\nMine", modified: 1000 }), scope };
    const ask = { scope, notes: [{ key: mine.importKey, title: "Trip", folderId: f }] };
    expect(await member.as.query(api.imports.importedState, ask)).toMatchObject([{ documentId: null, legacy: false }]);
    const made = await member.as.mutation(api.imports.importText, mine);
    expect(made.outcome).toBe("created");
    expect(made.document.id).not.toBe(byTitle.document.id);
    expect(JSON.stringify(made)).not.toContain("secret");

    // By the key too: the owner's own import of that note, restricted.
    const keyed = { ...mine, importKey: "apple-notes:theirs", content: "# Trip\n\nAlso secret" };
    const theirs = await owner.as.mutation(api.imports.importText, { ...keyed, folderId: undefined });
    await owner.as.mutation(api.sharing.setAccessMode, { documentId: theirs.document.id, mode: "restricted" });
    const again = await member.as.mutation(api.imports.importText, { ...keyed, folderId: undefined, content: "# Trip\n\nOverwritten" });
    expect(again.outcome).toBe("created");

    const all = await pages(t);
    const text = (id: string) => JSON.stringify(all.find((p) => p.id === id)!.blocks);
    expect(text(byTitle.document.id)).toContain("Salaries are secret");
    expect(all.find((p) => p.id === byTitle.document.id)!.importKey).toBeUndefined();
    expect(text(theirs.document.id)).toContain("Also secret");
    // The owner's next import still finds theirs.
    expect((await owner.as.mutation(api.imports.importText, { ...keyed, folderId: undefined })).document.id).toBe(theirs.document.id);
  });
});

describe("importing Apple Notes again", () => {
  test("makes a page once, leaves it when nothing changed, updates it in place when the note did", async () => {
    const t = setup();
    const a = await person(t, "again@example.com");
    const f = await folder(a, "Travel");
    const first = await a.as.mutation(api.imports.importText, note(f, { content: "# Trip\n\nDay one\n\n![](apple-notes-image-1)", modified: 1000, imageMap: { "apple-notes-image-1": "IMG1" }, keys: { "apple-notes-image-1": "ATT1" } }));
    expect(first.outcome).toBe("created");
    let [page] = await pages(t);
    expect(page).toMatchObject({ importKey: "apple-notes:x-coredata://A/ICNote/p1", source: { modified: 1000, attachments: ["ATT1"], missing: 0 } });

    // The same note again: nothing changes, no second page.
    const again = await a.as.mutation(api.imports.importText, note(f, { content: "# Trip\n\nDay one\n\n![](apple-notes-image-1)", modified: 1000, imageMap: { "apple-notes-image-1": "IMG2" }, keys: { "apple-notes-image-1": "ATT1" } }));
    expect(again).toMatchObject({ outcome: "unchanged", document: { id: first.document.id } });
    expect(await pages(t)).toHaveLength(1);

    // Changed in Notes: the page has the new text, same id, and the old one is in its history.
    const changed = await a.as.mutation(api.imports.importText, note(f, { content: "# Trip\n\nDay one and two\n\n![](apple-notes-image-1)", modified: 2000, imageMap: { "apple-notes-image-1": "IMG3" }, keys: { "apple-notes-image-1": "ATT1" } }));
    expect(changed).toMatchObject({ outcome: "updated", document: { id: first.document.id } });
    const all = await pages(t);
    expect(all).toHaveLength(1);
    page = all[0]!;
    expect(page.blocks.map((b) => b.type)).toEqual(["paragraph", "image"]);
    expect(JSON.stringify(page.blocks[0]!.text)).toContain("Day one and two");
    expect(page.versions).toBeGreaterThanOrEqual(1);
    expect(page.source).toMatchObject({ modified: 2000 });
  });

  test("keeps Folevi's text on a page edited here and adds only the attachments it doesn't have", async () => {
    const t = setup();
    const a = await person(t, "edited@example.com");
    const f = await folder(a, "Travel");
    const first = await a.as.mutation(api.imports.importText, note(f, { content: "# Trip\n\nDay one", modified: 1000, missing: 1 }));
    // Edited in Folevi.
    await t.run(async (ctx) => {
      const doc = (await ctx.db.query("documents").withIndex("by_public_id", (q) => q.eq("publicId", first.document.id)).unique())!;
      const b = (await ctx.db.query("blocks").withIndex("by_document", (q) => q.eq("documentId", doc._id)).first())!;
      await ctx.db.patch(b._id, { text: [{ type: "text", text: "My own words" }], updatedAt: Date.now() + 120_000 });
    });
    const r = await a.as.mutation(api.imports.importText, note(f, { content: "# Trip\n\nDay one changed in Notes\n\n[Tickets.pdf](apple-notes-file-1)", modified: 2000, fileMap: { "apple-notes-file-1": { fileId: "PDF1", name: "Tickets.pdf", size: 4, mimeType: "application/pdf" } }, keys: { "apple-notes-file-1": "ATT-PDF" } }));
    expect(r.outcome).toBe("merged");
    const [page] = await pages(t);
    expect(page!.blocks.map((b) => b.type)).toEqual(["paragraph", "file"]);
    expect(JSON.stringify(page!.blocks[0]!.text)).toContain("My own words");
    expect(page!.blocks[1]!.props).toMatchObject({ fileId: "PDF1", name: "Tickets.pdf" });
    expect(page!.source).toMatchObject({ attachments: ["ATT-PDF"], modified: 2000 });
    // Once more: it holds the PDF now, so nothing is added twice.
    const again = await a.as.mutation(api.imports.importText, note(f, { content: "# Trip\n\nDay one changed in Notes\n\n[Tickets.pdf](apple-notes-file-1)", modified: 3000, fileMap: { "apple-notes-file-1": { fileId: "PDF2", name: "Tickets.pdf", size: 4, mimeType: "application/pdf" } }, keys: { "apple-notes-file-1": "ATT-PDF" } }));
    expect(again.outcome).toBe("unchanged");
    expect((await pages(t))[0]!.blocks.filter((b) => b.type === "file")).toHaveLength(1);
  });

  test("finds a page from the old importer by folder and title and gives it its pictures", async () => {
    const t = setup();
    const a = await person(t, "legacy@example.com");
    const f = await folder(a, "Travel");
    // What the old importer made: no key, and a dead link where the picture should be.
    const old = await a.as.mutation(api.imports.importText, { scope: PERSONAL, filename: "Trip.md", content: "# Trip\n\nDay one\n\n![](apple-notes-image-1)", format: "markdown", folderId: f, updatedAt: 1000 });
    let [page] = await pages(t);
    expect(page!.blocks.map((b) => b.type)).toEqual(["paragraph", "paragraph"]);
    expect(JSON.stringify(page!.blocks[1]!.text)).toContain("apple-notes-image-1");

    const state = await a.as.query(api.imports.importedState, { scope: PERSONAL, notes: [{ key: "apple-notes:x-coredata://A/ICNote/p1", title: "Trip", folderId: f }, { key: "apple-notes:other", title: "Nope", folderId: f }] });
    expect(state).toEqual([
      { key: "apple-notes:x-coredata://A/ICNote/p1", documentId: old.document.id, modified: null, missing: 0, legacy: true },
      { key: "apple-notes:other", documentId: null, modified: null, missing: 0, legacy: false },
    ]);

    const r = await a.as.mutation(api.imports.importText, note(f, { content: "# Trip\n\nDay one\n\n![](apple-notes-image-1)", modified: 1000, imageMap: { "apple-notes-image-1": "IMG1" }, keys: { "apple-notes-image-1": "ATT1" } }));
    expect(r).toMatchObject({ outcome: "updated", document: { id: old.document.id } });
    const all = await pages(t);
    expect(all).toHaveLength(1);
    page = all[0]!;
    expect(page.blocks.map((b) => b.type)).toEqual(["paragraph", "image"]);
    expect(page.importKey).toBe("apple-notes:x-coredata://A/ICNote/p1");
    const later = await a.as.query(api.imports.importedState, { scope: PERSONAL, notes: [{ key: "apple-notes:x-coredata://A/ICNote/p1", title: "Trip", folderId: f }] });
    expect(later[0]).toMatchObject({ documentId: old.document.id, modified: 1000, legacy: false });
  });

  test("repairs the old importer's dead links in place on a page edited here", async () => {
    const t = setup();
    const a = await person(t, "legacy-edited@example.com");
    const f = await folder(a, "Travel");
    const old = await a.as.mutation(api.imports.importText, { scope: PERSONAL, filename: "Trip.md", content: "# Trip\n\nDay one\n\n![](apple-notes-image-1)\n\nEnd", format: "markdown", folderId: f, updatedAt: 1000 });
    await t.run(async (ctx) => {
      const doc = (await ctx.db.query("documents").withIndex("by_public_id", (q) => q.eq("publicId", old.document.id)).unique())!;
      const first = (await ctx.db.query("blocks").withIndex("by_document", (q) => q.eq("documentId", doc._id)).collect()).sort((x, y) => (x.rank < y.rank ? -1 : 1))[0]!;
      await ctx.db.patch(first._id, { text: [{ type: "text", text: "Edited here" }], updatedAt: Date.now() + 120_000 });
    });
    const r = await a.as.mutation(api.imports.importText, note(f, { content: "# Trip\n\nDay one\n\n![](apple-notes-image-1)\n\nEnd", modified: 1000, imageMap: { "apple-notes-image-1": "IMG1" }, keys: { "apple-notes-image-1": "ATT1" } }));
    expect(r.outcome).toBe("merged");
    const [page] = await pages(t);
    expect(page!.blocks.map((b) => b.type)).toEqual(["paragraph", "image", "paragraph"]);
    expect(JSON.stringify(page!.blocks[0]!.text)).toContain("Edited here");
    expect(page!.blocks[1]!.props).toMatchObject({ fileId: "IMG1" });
  });

  test("a note moved or deleted in Notes changes nothing here; one in Trash here comes in again", async () => {
    const t = setup();
    const a = await person(t, "moved@example.com");
    const f = await folder(a, "Travel");
    const g = await folder(a, "Elsewhere");
    const first = await a.as.mutation(api.imports.importText, note(f, { content: "# Trip\n\nDay one", modified: 1000 }));
    // Moved to another folder in Notes: same page, left in its folder.
    const moved = await a.as.mutation(api.imports.importText, note(g, { content: "# Trip\n\nDay one", modified: 1000 }));
    expect(moved).toMatchObject({ outcome: "unchanged", document: { id: first.document.id } });
    const folderOf = await t.run(async (ctx) => {
      const doc = (await ctx.db.query("documents").withIndex("by_public_id", (q) => q.eq("publicId", first.document.id)).unique())!;
      return (await ctx.db.get(doc.folderId!))!.publicId;
    });
    expect(folderOf).toBe(f);
    await t.run(async (ctx) => {
      const doc = (await ctx.db.query("documents").withIndex("by_public_id", (q) => q.eq("publicId", first.document.id)).unique())!;
      await ctx.db.patch(doc._id, { inTrash: true, deletedAt: Date.now() });
    });
    const back = await a.as.mutation(api.imports.importText, note(f, { content: "# Trip\n\nDay one", modified: 1000 }));
    expect(back.outcome).toBe("created");
    expect(back.document.id).not.toBe(first.document.id);
  });
});

describe("an import's uploads", () => {
  test("have their own budget: a library's pictures aren't stopped after 120", async () => {
    const t = setup();
    const a = await person(t, "budget@example.com");
    const ask = (forImport: boolean) => a.as.mutation(api.files.generateUploadUrl, { scope: PERSONAL, filename: "p.png", size: 10, mimeType: "image/png", kind: "image", ...(forImport ? { forImport } : {}) });
    for (let i = 0; i < 130; i++) await ask(true);
    for (let i = 0; i < 120; i++) await ask(false);
    await expect(ask(false)).rejects.toThrow(/Too many requests/);
  });

  test("may be bigger than an editor upload, only for files", async () => {
    const t = setup();
    const a = await person(t, "big@example.com");
    const big = 80 * 1024 * 1024;
    await expect(a.as.mutation(api.files.generateUploadUrl, { scope: PERSONAL, filename: "a.zip", size: big, mimeType: "application/zip", kind: "file" })).rejects.toThrow(/up to 50 MB/);
    const r = await a.as.mutation(api.files.generateUploadUrl, { scope: PERSONAL, filename: "a.zip", size: big, mimeType: "application/zip", kind: "file", forImport: true }).catch((e: Error) => e);
    // Past the size check (a free account's storage quota may still say no).
    expect(r instanceof Error ? r.message : "ok").not.toMatch(/up to/);
    await expect(a.as.mutation(api.files.generateUploadUrl, { scope: PERSONAL, filename: "a.png", size: big, mimeType: "image/png", kind: "image", forImport: true })).rejects.toThrow(/up to 20 MB/);
  });
});
