// Importing a library again (importSync.ts): the content fingerprint, what an import does with a page it made
// before, and how missing attachments go into a page edited here.
import { describe, expect, it } from "vitest";
import { canSkipReimport, editedSinceImport, fnv1a64, importContentHash, mergeImportedAttachments, reimportAction, type WireBlock } from "../src";

const p = (id: string, rank: string, text: string, extra: Partial<WireBlock> = {}): WireBlock => ({ id, type: "paragraph", parentId: null, rank, schemaVersion: 1, text: [{ type: "text", text }], props: {}, ...extra });
const img = (id: string, rank: string, fileId: string): WireBlock => ({ id, type: "image", parentId: null, rank, schemaVersion: 1, text: [], props: { fileId, alt: "", caption: "" } });
const file = (id: string, rank: string, fileId: string, name: string): WireBlock => ({ id, type: "file", parentId: null, rank, schemaVersion: 1, text: [], props: { fileId, name, size: 4, mimeType: "application/pdf" } });
const dead = (id: string, rank: string, href: string, text: string): WireBlock => ({ ...p(id, rank, ""), text: [{ type: "text", text, marks: [{ type: "link", href }] }] });

describe("importContentHash", () => {
  it("is the same for the same content under other ids and ranks, and differs when the text does", () => {
    const a = importContentHash([p("1", "a", "Hello"), p("2", "b", "World")]);
    expect(importContentHash([p("9", "m", "Hello"), p("8", "n", "World")])).toBe(a);
    expect(importContentHash([p("2", "b", "World"), p("1", "a", "Hello")])).toBe(a);
    expect(importContentHash([p("1", "a", "Hello"), p("2", "b", "World!")])).not.toBe(a);
    expect(importContentHash([p("1", "b", "Hello"), p("2", "a", "World")])).not.toBe(a);
  });

  it("can leave out which file a picture is", () => {
    expect(importContentHash([img("1", "a", "F1")])).not.toBe(importContentHash([img("1", "a", "F2")]));
    expect(importContentHash([img("1", "a", "F1")], { ignoreFiles: true })).toBe(importContentHash([img("1", "a", "F2")], { ignoreFiles: true }));
  });

  it("fnv1a64 is 16 hex digits and stable", () => {
    expect(fnv1a64("")).toBe("cbf29ce484222325");
    expect(fnv1a64("a")).toBe("af63dc4c8601ec8c");
  });
});

describe("reimportAction", () => {
  const source = { modified: 1000, hash: "H", attachments: ["A1"], missing: 0 };
  it("makes a page for a note that has none", () => expect(reimportAction(null, 1000)).toBe("create"));
  it("leaves a page alone when nothing changed and nothing is missing", () => {
    expect(reimportAction({ source, currentHash: "H" }, 1000)).toBe("unchanged");
    expect(reimportAction({ source, currentHash: "edited" }, 900)).toBe("unchanged");
  });
  it("replaces a page not edited here when the note changed or something is missing", () => {
    expect(reimportAction({ source, currentHash: "H" }, 2000)).toBe("replace");
    expect(reimportAction({ source: { ...source, missing: 2 }, currentHash: "H" }, 1000)).toBe("replace");
  });
  it("only adds to a page edited here", () => {
    expect(reimportAction({ source, currentHash: "edited" }, 2000)).toBe("merge");
    expect(reimportAction({ source, currentHash: "H", pendingEdits: true }, 2000)).toBe("merge");
  });
  it("always reads a page from an import before keys were kept", () => {
    expect(reimportAction({ currentHash: "X" }, 1000)).toBe("replace");
    expect(reimportAction({ currentHash: "X", editedLegacy: true }, 1000)).toBe("merge");
  });
});

describe("canSkipReimport", () => {
  const s = { documentId: "D", legacy: false, modified: 1000, missing: 0 };
  it("skips only a page that holds the note as it is now", () => {
    expect(canSkipReimport(s, 1000)).toBe(true);
    expect(canSkipReimport(s, 999)).toBe(true);
    expect(canSkipReimport(s, 1001)).toBe(false);
    expect(canSkipReimport({ ...s, missing: 1 }, 1000)).toBe(false);
    expect(canSkipReimport({ ...s, legacy: true }, 1000)).toBe(false);
    expect(canSkipReimport({ ...s, documentId: null }, 1000)).toBe(false);
  });
});

describe("editedSinceImport", () => {
  it("tells a page written after its import from one only imported", () => {
    expect(editedSinceImport([{ createdAt: 0, updatedAt: 0 }, { createdAt: 10, updatedAt: 10 }])).toBe(false);
    expect(editedSinceImport([{ createdAt: 0, updatedAt: 120_000 }])).toBe(true);
    expect(editedSinceImport([{ createdAt: 0, updatedAt: 0 }, { createdAt: 300_000, updatedAt: 300_000 }])).toBe(true);
    expect(editedSinceImport([])).toBe(false);
  });
});

describe("mergeImportedAttachments", () => {
  it("puts each missing picture and file where the old importer left a link, and keeps the page's own text", () => {
    const current = [p("a", "a", "My edit"), dead("b", "b", "https://apple-notes-image-1", "apple-notes-image-1"), dead("c", "c", "https://apple-notes-file-1", "Tickets.pdf"), p("d", "d", "End")];
    const imported = [p("x", "a", "Original"), img("y", "b", "F1"), file("z", "c", "F2", "Tickets.pdf")];
    const keys: Record<string, string> = { F1: "IMG", F2: "PDF" };
    const r = mergeImportedAttachments(current, imported, { keyOf: (b) => keys[b.props.fileId as string] ?? null, have: new Set(), appendRest: false });
    expect(r.blocks.map((b) => [b.id, b.type, b.rank])).toEqual([
      ["a", "paragraph", "a"],
      ["b", "image", "b"],
      ["c", "file", "c"],
      ["d", "paragraph", "d"],
    ]);
    expect(r.blocks[0]!.text).toEqual([{ type: "text", text: "My edit" }]);
    expect(r.added.sort()).toEqual(["IMG", "PDF"]);
  });

  it("adds the attachments a page doesn't hold at its end, never one it holds", () => {
    const current = [p("a", "a", "Text"), img("b", "b", "OLD")];
    const imported = [p("x", "a", "Text"), img("y", "b", "F1"), img("z", "c", "F2")];
    const keys: Record<string, string> = { F1: "IMG1", F2: "IMG2" };
    const r = mergeImportedAttachments(current, imported, { keyOf: (b) => keys[b.props.fileId as string] ?? null, have: new Set(["IMG1"]) });
    expect(r.blocks).toHaveLength(3);
    expect(r.blocks[2]).toMatchObject({ type: "image", props: { fileId: "F2" }, parentId: null });
    expect(r.blocks[2]!.rank > "b").toBe(true);
    expect(r.added).toEqual(["IMG2"]);
  });

  it("changes nothing when nothing is missing", () => {
    const current = [p("a", "a", "Text"), img("b", "b", "OLD")];
    const r = mergeImportedAttachments(current, [img("y", "b", "F1")], { keyOf: () => "IMG1", have: new Set(["IMG1"]) });
    expect(r.blocks).toEqual(current);
    expect(r.added).toEqual([]);
  });

  it("leaves a link the person wrote", () => {
    const current = [dead("a", "a", "https://example.com", "example")];
    const r = mergeImportedAttachments(current, [img("y", "b", "F1")], { keyOf: () => "IMG1", have: new Set(), appendRest: false });
    expect(r.blocks).toEqual(current);
  });
});
