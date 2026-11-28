// Apple Notes import (lib/import/appleNotes.ts): the HTML Notes hands over through its scripting interface, as
// pages. The fixtures in fixtures/apple-notes are written in the shape Notes' `body` property has (a div per
// line, the title as the first line, images as data: URIs, tables in a div); no real Notes library is read.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { markdownToBlocks, type WireBlock } from "@folevi/editor-schema";
import { importDocs } from "@/lib/import/run";
import { appleNoteDoc, appleNotesDocs, appleNotesSummary, hashtags, importAppleNotes, ownLines, prepareAppleNote, sniffMime, withoutTitleLine, type AppleNote, type AppleNotesBridge } from "@/lib/import/appleNotes";

const uploads = vi.hoisted(() => ({ n: 0, fail: new Set<string>(), calls: [] as { filename: string; kind: string; forImport?: boolean }[] }));
vi.mock("@/lib/sync/uploads", () => ({
  uploadFileNow: vi.fn(async (_c: unknown, input: { filename: string; kind: string; forImport?: boolean }) => {
    uploads.calls.push({ filename: input.filename, kind: input.kind, forImport: input.forImport });
    if (uploads.fail.has(`${input.kind}:${input.filename}`) || uploads.fail.has(input.filename)) throw new Error("The upload failed (500).");
    return `file-${++uploads.n}`;
  }),
}));
beforeEach(() => {
  uploads.n = 0;
  uploads.fail.clear();
  uploads.calls.length = 0;
});

const fixture = (name: string) => readFileSync(join(__dirname, "fixtures/apple-notes", name), "utf8");
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const HEIC = "AAAAGGZ0eXBoZWljAAAAAG1pZjFoZWlj";
const PDF = btoa("%PDF-1.4 test");
const M4A = "AAAAIGZ0eXBNNEEgAAAAAE00QSBtcDQy";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
/** Stands in for WebKit's decoder: any picture becomes a (tiny) JPEG. */
const convert = async () => new Blob([JPEG], { type: "image/jpeg" });
const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** The blocks importText would make of a call (the server runs the same parser), and the links in them. */
function blocksOf(args: { content: string; imageMap?: Record<string, string>; fileMap?: Record<string, { fileId: string; name: string; size: number; mimeType: string }> }): { blocks: WireBlock[]; hrefs: string[] } {
  const { blocks } = markdownToBlocks(args.content, { resolveImage: (src) => (args.imageMap?.[src] ? { fileId: args.imageMap[src]! } : null), resolveFile: (src) => args.fileMap?.[src] ?? null });
  const hrefs = blocks.flatMap((b) => b.text.flatMap((n) => (n.type === "text" ? (n.marks ?? []).flatMap((m) => (m.type === "link" ? [m.href] : [])) : [])));
  return { blocks, hrefs };
}

/** A note with every kind of attachment Notes has, as the Mac hands it over. */
const everything = (): AppleNote => ({
  id: "x-coredata://A/ICNote/p9",
  title: "Everything",
  html: fixture("everything.html"),
  folder: ["iCloud", "Travel"],
  created: 1_600_000_000_000,
  modified: 1_700_000_000_000,
  attachments: [
    { id: "ATT-HEIC", name: "IMG_0001.heic", mime: "image/heic", data: HEIC },
    { id: "ATT-PNG", name: "Screenshot.png", cid: "cid:PNG-1@notes", mime: "image/png", data: PNG },
    { id: "ATT-DRAW", name: "Drawing", cid: "<DRAW-1@notes>", data: PNG },
    { id: "ATT-RECEIPT", name: "Receipt.pdf", cid: "RECEIPT-1@notes", mime: "application/pdf", data: PDF },
    { id: "ATT-SCAN", name: "Scanned Document.pdf", mime: "application/pdf", data: PDF },
    { id: "ATT-AUDIO", name: "Recording.m4a", mime: "audio/x-m4a", data: M4A },
    { id: "ATT-VIDEO", name: "Clip.mov", mime: "video/quicktime", data: M4A },
    { id: "ATT-LINK", name: "Hotel site", url: "https://example.com/hotel" },
    { id: "ATT-REFUSED", name: "Locked.pages", error: "Notes couldn’t save it" },
    { id: "ATT-BIG", name: "Archive.zip", mime: "application/zip", src: "app://folevi/_import/0123456789abcdef", size: 700 * 1024 * 1024 },
  ],
});

describe("Apple Notes notes as pages", () => {
  it("keeps the text, lists, links and monospaced text, with the title once as the heading", () => {
    const doc = appleNoteDoc({ id: "x-coredata://A/ICNote/p1", title: "Groceries", html: fixture("groceries.html"), folder: ["Home"], attachments: [] });
    expect(doc.content).toBe(
      ["# Groceries", "For the **weekend**, see [recipes](https://example.com/recipes).", "- Milk\n- Bread\n  - Sourdough", "1. Shop\n2. Cook", "`2 * 3`"].join("\n\n"),
    );
    expect(doc.folderPath).toEqual(["Home"]);
    expect(doc.name).toBe("Home / Groceries");
    expect(doc.filename).toBe("Groceries.md");
    expect(doc.warnings).toEqual([]);
    expect(doc.importKey).toBe("apple-notes:x-coredata://A/ICNote/p1");
  });

  it("shows every picture as a picture: HEIC turned into JPEG, in the body and among the attachments", async () => {
    const note = await prepareAppleNote({ id: "p2", title: "Trip photos", html: fixture("photo.html"), folder: [], attachments: [{ id: "A1", name: "IMG_1.png", mime: "image/png", data: PNG }, { id: "A2", name: "IMG_2.heic", mime: "image/heic", data: HEIC }] }, { convert });
    const doc = appleNoteDoc(note);
    expect(doc.content).toBe("# Trip photos\n\nDay one\n\n![](apple-notes-image-1)\n\n![](apple-notes-image-2)\n\nThe end");
    expect([...doc.images.values()].map((i) => i.mime)).toEqual(["image/png", "image/jpeg"]);
    expect(doc.files!.size).toBe(0);
    // Both listed attachments are the body's pictures: nothing is added twice, and each keeps its id.
    expect(doc.attachmentKeys).toEqual({ "apple-notes-image-1": "A1", "apple-notes-image-2": "A2" });
    expect(doc.warnings).toEqual([]);
  });

  it("keeps a picture it can't convert as its file, and says so", () => {
    const doc = appleNoteDoc({ id: "p2", title: "Trip photos", html: fixture("photo.html"), folder: [], attachments: [] });
    expect(doc.content).toBe("# Trip photos\n\nDay one\n\n![](apple-notes-image-1)\n\n[Image](apple-notes-file-1)\n\nThe end");
    expect(doc.files!.get("apple-notes-file-1")).toMatchObject({ filename: "Image.heic", mime: "image/heic" });
    expect(doc.warnings.map((w) => w.message)).toEqual(["Picture “Image.heic” came in as a file: its format (image/heic) couldn’t be turned into JPEG"]);
  });

  it("tells a file's type from its bytes when Notes gives none", () => {
    expect(sniffMime(bytes(PNG))).toBe("image/png");
    expect(sniffMime(bytes(HEIC))).toBe("image/heic");
    expect(sniffMime(bytes(PDF))).toBe("application/pdf");
    expect(sniffMime(bytes(M4A))).toBe("audio/mp4");
    expect(sniffMime(JPEG)).toBe("image/jpeg");
    expect(sniffMime(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it("brings every kind of attachment, each where the note shows it and on a line of its own", async () => {
    const fetchFile = vi.fn(async () => new Blob([new Uint8Array([0x50, 0x4b, 3, 4])], { type: "application/zip" }));
    const doc = appleNoteDoc(await prepareAppleNote(everything(), { convert, fetchFile }));
    expect(fetchFile).toHaveBeenCalledWith("app://folevi/_import/0123456789abcdef");
    expect(doc.content).toBe(
      [
        "# Everything",
        "Photos from the trip #travel",
        "![](apple-notes-image-3)",
        "Screenshot: and more text",
        "![](apple-notes-image-1)",
        "- Packing list\n- Passport",
        "![](apple-notes-image-2)",
        "| Item | Receipt |\n| --- | --- |\n| Hotel | |",
        "[Receipt.pdf](apple-notes-file-1)",
        "- [ ] Book train\n- [ ] Pack",
        "Gone:",
        "The end",
        "[Scanned Document.pdf](apple-notes-file-2)",
        "[Recording.m4a](apple-notes-file-3)",
        "[Clip.mov](apple-notes-file-4)",
        "[Hotel site](https://example.com/hotel)",
        "[Archive.zip](apple-notes-file-5)",
      ].join("\n\n"),
    );
    expect([...doc.images.entries()].map(([k, i]) => [k, i.mime])).toEqual([
      ["apple-notes-image-1", "image/png"],
      ["apple-notes-image-2", "image/png"],
      ["apple-notes-image-3", "image/jpeg"],
    ]);
    expect([...doc.files!.entries()].map(([k, f]) => [k, f.filename, f.mime])).toEqual([
      ["apple-notes-file-1", "Receipt.pdf", "application/pdf"],
      ["apple-notes-file-2", "Scanned Document.pdf", "application/pdf"],
      ["apple-notes-file-3", "Recording.m4a", "audio/x-m4a"],
      ["apple-notes-file-4", "Clip.mov", "video/quicktime"],
      ["apple-notes-file-5", "Archive.zip", "application/zip"],
    ]);
    expect(doc.attachmentKeys).toEqual({
      "apple-notes-image-1": "ATT-PNG",
      "apple-notes-image-2": "ATT-DRAW",
      "apple-notes-image-3": "ATT-HEIC",
      "apple-notes-file-1": "ATT-RECEIPT",
      "apple-notes-file-2": "ATT-SCAN",
      "apple-notes-file-3": "ATT-AUDIO",
      "apple-notes-file-4": "ATT-VIDEO",
      "apple-notes-file-5": "ATT-BIG",
    });
    expect(doc.warnings.map((w) => w.message)).toEqual(["An attachment this note shows wasn’t among the ones Notes handed over", "Attachment “Locked.pages” couldn’t be taken out of Notes: Notes couldn’t save it"]);
    expect(doc.missingAttachments).toBe(1);
    expect(doc.tags).toEqual(["travel"]);
    expect(doc.folderPath).toEqual(["iCloud", "Travel"]);
    expect(doc.importModified).toBe(1_700_000_000_000);
  });

  it("leaves no placeholder in the saved page: every picture is a picture block, every file a file block", async () => {
    const importText = vi.fn(async (_: { content: string }) => ({ document: { id: "D1" }, warnings: [], outcome: "created" as const }));
    const [doc] = appleNotesDocs([everything()], { convert, fetchFile: async () => new Blob([new Uint8Array([0x50, 0x4b, 3, 4])]) });
    const [r] = await importDocs({ query: vi.fn(async () => ({ folders: [] })) } as never, { kind: "personal" }, [doc!], { importText, createFolder: async () => undefined });
    expect(r).toMatchObject({ id: "D1", images: 3, files: 5, outcome: "created" });
    const args = importText.mock.calls[0]![0] as Parameters<typeof blocksOf>[0] & { attachmentKeys: Record<string, string>; importKey: string; missingAttachments: number };
    const { blocks, hrefs } = blocksOf(args);
    expect(blocks.filter((b) => b.type === "image")).toHaveLength(3);
    expect(blocks.filter((b) => b.type === "file")).toHaveLength(5);
    expect(hrefs).toEqual(["https://example.com/hotel"]);
    // Every placeholder in the page is a picture or file the import uploaded (none is left as a link).
    for (const m of args.content.matchAll(/\]\((apple-notes-[a-z]+-\d+)\)/g)) expect(args.imageMap?.[m[1]!] ?? args.fileMap?.[m[1]!]).toBeTruthy();
    expect(args).toMatchObject({ importKey: "apple-notes:x-coredata://A/ICNote/p9", missingAttachments: 1 });
    expect(Object.keys(args.attachmentKeys)).toHaveLength(8);
    // Every upload counts against the import's own budget, not the editor's.
    expect(uploads.calls.every((c) => c.forImport)).toBe(true);
  });

  it("drops a picture or file whose upload failed rather than leave a link to nowhere", async () => {
    uploads.fail.add("image:Screenshot.png");
    uploads.fail.add("file:Screenshot.png");
    uploads.fail.add("Receipt.pdf");
    const importText = vi.fn(async (_: { content: string }) => ({ document: { id: "D1" }, warnings: [] }));
    const [doc] = appleNotesDocs([everything()], { convert, fetchFile: async () => new Blob([new Uint8Array([0x50, 0x4b, 3, 4])]) });
    const [r] = await importDocs({ query: vi.fn(async () => ({ folders: [] })) } as never, { kind: "personal" }, [doc!], { importText, createFolder: async () => undefined });
    const args = importText.mock.calls[0]![0] as Parameters<typeof blocksOf>[0] & { missingAttachments: number };
    expect(args.content).not.toContain("apple-notes-image-1");
    expect(args.content).not.toContain("apple-notes-file-1");
    const { blocks, hrefs } = blocksOf(args);
    expect(hrefs).toEqual(["https://example.com/hotel"]);
    expect(blocks.filter((b) => b.type === "image")).toHaveLength(2);
    expect(args.missingAttachments).toBe(3);
    expect(r!.warnings.map((w) => w.message)).toEqual(expect.arrayContaining(["Image “Screenshot.png” couldn’t be uploaded: Something went wrong. Please try again.", "Attachment “Receipt.pdf” couldn’t be uploaded: Something went wrong. Please try again."]));
  });

  it("brings a picture the server won't take as a picture in as its file", async () => {
    uploads.fail.add("image:Screenshot.png");
    const importText = vi.fn(async (_: { content: string }) => ({ document: { id: "D1" }, warnings: [] }));
    const doc = appleNoteDoc({ id: "p", title: "Shot", html: '<div>Shot</div><div><img src="cid:S"></div>', folder: [], attachments: [{ id: "S1", name: "Screenshot.png", cid: "S", mime: "image/png", data: PNG }] });
    await importDocs({ query: vi.fn() } as never, { kind: "personal" }, [doc], { importText, createFolder: async () => undefined });
    const args = importText.mock.calls[0]![0] as Parameters<typeof blocksOf>[0] & { attachmentKeys: Record<string, string> };
    expect(blocksOf(args).blocks.map((b) => b.type)).toEqual(["file"]);
    expect(blocksOf(args).hrefs).toEqual([]);
  });

  it("sends the attachments, tags, dates and the note's key to importText", async () => {
    const doc = appleNoteDoc({
      id: "p6",
      title: "Trip",
      html: "<div>Trip</div><div>#travel</div>",
      folder: [],
      created: 1_600_000_000_000,
      modified: 1_700_000_000_000,
      attachments: [{ id: "T1", name: "Tickets.pdf", mime: "application/pdf", data: btoa("%PDF") }],
    });
    const importText = vi.fn(async () => ({ document: { id: "D1" }, warnings: [] }));
    const [r] = await importDocs({ query: vi.fn() } as never, { kind: "personal" }, [doc], { importText, createFolder: async () => undefined });
    expect(importText).toHaveBeenCalledWith(
      expect.objectContaining({
        content: "# Trip\n\n#travel\n\n[Tickets.pdf](apple-notes-file-1)",
        fileMap: { "apple-notes-file-1": { fileId: "file-1", name: "Tickets.pdf", size: 4, mimeType: "application/pdf" } },
        tags: ["travel"],
        createdAt: 1_600_000_000_000,
        updatedAt: 1_700_000_000_000,
        importKey: "apple-notes:p6",
        importModified: 1_700_000_000_000,
        attachmentKeys: { "apple-notes-file-1": "T1" },
        missingAttachments: 0,
      }),
    );
    expect(r).toMatchObject({ id: "D1", files: 1 });
  });

  it("finds Notes' tags but not numbers, anchors or repeats", () => {
    expect(hashtags("#Work notes #work, (#ideas) #1 a#b x/#y #to_do- #日本")).toEqual(["Work", "ideas", "to_do", "日本"]);
  });

  it("keeps a Notes table as a table", () => {
    const doc = appleNoteDoc({ id: "p3", title: "Budget", html: fixture("table.html"), folder: ["iCloud", "Money"] });
    expect(doc.content).toBe("# Budget\n\n| Item | Cost |\n| --- | --- |\n| Rent | 1,200 |");
    expect(doc.folderPath).toEqual(["iCloud", "Money"]);
  });

  it("moves a picture out of a list, a table or a line of text, and keeps the rest", () => {
    expect(ownLines("- a ![](apple-notes-image-1)\n- b\n\nafter")).toBe("- a\n- b\n\n![](apple-notes-image-1)\n\nafter");
    expect(ownLines("| x | [f](apple-notes-file-1) |\n| --- | --- |")).toBe("| x | |\n| --- | --- |\n\n[f](apple-notes-file-1)\n");
    expect(ownLines("![](apple-notes-image-1)")).toBe("![](apple-notes-image-1)");
    expect(ownLines("- ![](apple-notes-image-1)")).toBe("\n![](apple-notes-image-1)\n");
  });

  it("drops the first line only when it is the title", () => {
    expect(withoutTitleLine("<div><br></div><div>Plan</div><div>Plan</div>", "Plan")).toBe("<div><br></div><div>Plan</div>");
    expect(withoutTitleLine("<div>Other</div><div>Plan</div>", "Plan")).toBe("<div>Other</div><div>Plan</div>");
  });

  it("titles an untitled note and cleans folder names", () => {
    const doc = appleNoteDoc({ id: "p4", title: "  ", html: "<div>Just text</div>", folder: ["Work\u0007", ""] });
    expect(doc.content).toBe("# Untitled\n\nJust text");
    expect(doc.folderPath).toEqual(["Work"]);
  });
});

describe("Apple Notes import in batches", () => {
  const refs = Array.from({ length: 45 }, (_, i) => ({ id: `n${i}`, title: `Note ${i}`, folder: i % 2 ? ["Notes"] : ["Notes", "Sub"], modified: 1000 }));
  /** Hands over at most `budget` notes a read (as a size budget would), and never n7 (deleted meanwhile). */
  const bridge = (onRead?: (ids: string[]) => void, budget = 20): AppleNotesBridge => ({
    access: async () => "granted",
    scan: async () => ({ notes: refs, locked: 3, folders: [["Notes"], ["Notes", "Sub"], ["Empty"], ["Notes", "Sub", "Deep"]] }),
    read: async (ids) => {
      onRead?.(ids);
      const asked = ids.slice(0, budget);
      return { notes: asked.filter((id) => id !== "n7").map((id) => ({ id, html: `<div>${id}</div><div>Body of ${id}</div>`, attachments: [] })), missing: asked.includes("n7") ? ["n7"] : [] };
    },
  });
  /** The sidebar's folders, and what importedState answers (nothing imported yet unless `imported` says). */
  const client = (imported: Record<string, { modified: number; missing?: number }> = {}) => {
    const folders: { id: string; name: string; parentFolderId: string | null }[] = [{ id: "F1", name: "Notes", parentFolderId: null }];
    const query = vi.fn(async (_ref: unknown, args: { notes?: { key: string }[] }) => {
      if (args.notes) return args.notes.map((n) => ({ key: n.key, documentId: imported[n.key] ? "D" : null, modified: imported[n.key]?.modified ?? null, missing: imported[n.key]?.missing ?? 0, legacy: false }));
      return { folders: [...folders] };
    });
    return { client: { query }, made: (x: { id: string; name: string; parentFolderId?: string }) => void folders.push({ ...x, parentFolderId: x.parentFolderId ?? null }) };
  };

  it("reads in batches, imports every note it gets, makes every folder once (empty ones too) and reports the rest", async () => {
    const reads: number[] = [];
    const created: { name: string }[] = [];
    const { client: c, made } = client();
    let n = 0;
    const importText = vi.fn(async (_: { createdAt?: number }) => ({ document: { id: `D${++n}` }, warnings: [], outcome: "created" as const }));
    const steps: number[] = [];
    const r = await importAppleNotes(c as never, { kind: "personal" }, bridge((ids) => reads.push(ids.length)), {
      importText,
      createFolder: async (x: { id: string; name: string; parentFolderId?: string }) => {
        created.push(x);
        made(x);
      },
      onStep: (s) => steps.push(s.done),
    });
    expect(reads).toEqual([20, 20, 5]);
    expect(importText).toHaveBeenCalledTimes(44);
    expect(r.results.filter((x) => x.id)).toHaveLength(44);
    expect(r.results.find((x) => !x.id)?.name).toBe("Notes / Note 7");
    // "Notes" is there already; the rest are made once, with the first batch.
    expect(created.map((c) => c.name)).toEqual(["Sub", "Empty", "Deep"]);
    expect(appleNotesSummary(r)).toBe("Apple Notes: 44 new, 0 updated, 0 unchanged, 1 failed; 3 locked notes skipped (remove their locks in Notes to import them)");
    // The bar goes from 0 to all 45, never backwards.
    expect(steps[0]).toBe(0);
    expect(steps.at(-1)).toBe(45);
    expect(steps.every((s, i) => i === 0 || s >= steps[i - 1]!)).toBe(true);
  });

  it("doesn't read the notes an earlier import holds as they are now", async () => {
    const reads: string[] = [];
    // n0 to n29 came in before; n3 has changed in Notes since, n5 missed an attachment.
    const imported = Object.fromEntries(refs.slice(0, 30).map((r) => [`apple-notes:${r.id}`, { modified: r.id === "n3" ? 500 : 1000, missing: r.id === "n5" ? 1 : 0 }]));
    const { client: c } = client(imported);
    const importText = vi.fn(async (x: { importKey: string }) => ({ document: { id: x.importKey }, warnings: [], outcome: x.importKey.endsWith(":n3") || x.importKey.endsWith(":n5") ? ("updated" as const) : ("created" as const) }));
    const r = await importAppleNotes(c as never, { kind: "personal" }, bridge((ids) => reads.push(...ids)), { importText, createFolder: async () => undefined });
    expect(reads.slice(0, 2)).toEqual(["n3", "n5"]);
    expect(reads).not.toContain("n0");
    expect(r.unchanged).toBe(28);
    expect(appleNotesSummary(r)).toBe("Apple Notes: 15 new, 2 updated, 28 unchanged; 3 locked notes skipped (remove their locks in Notes to import them)");
  });

  it("asks again for notes a read had no room for", async () => {
    const reads: string[] = [];
    const { client: c } = client();
    const importText = vi.fn(async () => ({ document: { id: "D" }, warnings: [] }));
    const r = await importAppleNotes(c as never, { kind: "personal" }, bridge((ids) => reads.push(ids[0]!), 7), { importText, createFolder: async () => undefined });
    expect(reads.slice(0, 3)).toEqual(["n0", "n7", "n14"]);
    expect(importText).toHaveBeenCalledTimes(44);
    expect(r.total).toBe(45);
  });

  it("stops between notes when cancelled, keeping what's imported", async () => {
    const abort = new AbortController();
    const { client: c } = client();
    let n = 0;
    const importText = vi.fn(async () => {
      if (++n === 5) abort.abort();
      return { document: { id: `D${n}` }, warnings: [], outcome: "created" as const };
    });
    const r = await importAppleNotes(c as never, { kind: "personal" }, bridge(), { importText, createFolder: async () => undefined, signal: abort.signal });
    expect(importText).toHaveBeenCalledTimes(5);
    expect(r.cancelled).toBe(true);
    expect(appleNotesSummary(r)).toMatch(/^Stopped after 6 notes of 45: 5 new, 0 updated, 0 unchanged, 1 failed/);
  });
});
