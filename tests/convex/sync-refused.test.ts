// What the server refuses is kept, said and sent again by Retry: the client's own reducer against the real server.
import { describe, expect, test } from "vitest";
import { LIMITS, plainText, repairWireBlock, sync, type SyncOp, type SyncState, type WireBlock } from "@folevi/editor-schema";
import { api } from "../../convex/_generated/api";
import { para, person, PERSONAL, setup, ulid } from "./helpers";

type Person = Awaited<ReturnType<typeof person>>;

/** A device: the reducer's state, and a way to send all that waits. */
function device(p: Person, deviceId: string) {
  let state: SyncState = sync.emptySyncState();
  const queue = (op: SyncOp) => (state = { ...state, pending: [...state.pending, op] });
  const list = async (documentId: string) => (await p.as.query(api.blocks.list, { documentId }))!.blocks as WireBlock[];
  return {
    get state() {
      return state;
    },
    create: (over: Record<string, unknown> = {}) => {
      const id = ulid();
      queue({ opId: ulid(), kind: "document.create", document: { id, parentDocumentId: null, folderId: null, kind: "document", title: "Plan", icon: "📄", scope: PERSONAL, ...over } as never });
      return id;
    },
    title: (documentId: string, title: string, baseRevision: number | null) => queue({ opId: ulid(), kind: "document.update", documentId, patch: { title }, baseRevision }),
    write: (documentId: string, block: WireBlock) =>
      (state = sync.localUpsert(state, { opId: ulid(), documentId, block, fields: state.blocks[block.id]?.serverRevision == null ? ["content", "position"] : ["content"] })),
    retry: (opts?: Parameters<typeof sync.retryRejected>[1]) => (state = sync.retryRejected(state, opts)),
    async send() {
      for (let i = 0; i < 10; i++) {
        state = sync.takeBatch(state);
        if (!state.inflight.length) return;
        const ops = state.inflight.map(({ sent: _sent, ...op }) => op);
        state = sync.applyResults(state, (await p.as.mutation(api.sync.push, { scope: PERSONAL, deviceId, ops: ops as never })) as never);
      }
    },
    lines: async (documentId: string) => (await list(documentId)).sort((a, b) => (a.rank < b.rank ? -1 : 1)).map((b) => plainText(b.text)),
    list,
  };
}

const note = async (p: Person, documentId: string) => (await p.as.query(api.documents.get, { documentId }))!.document;
const bulk = (p: Person, id: string, kind: "trash" | "restore") => p.as.mutation(api.documents.bulkUpdate, { documentIds: [id], action: { kind } });
const LONG = `Start ${"word ".repeat(LIMITS.maxTextLength / 5)}end`;

describe("a line longer than a block can be", () => {
  test("Retry sends all of it, in as many blocks as it takes", async () => {
    const d = device(await person(setup(), "long@example.com"), "device-long");
    const doc = d.create();
    const [line, below] = [para(ulid(), "short", "M"), para(ulid(), "the next line", "V")];
    d.write(doc, line);
    d.write(doc, below);
    await d.send();
    d.write(doc, { ...line, text: [{ type: "text", text: LONG }] });
    await d.send();
    expect(sync.syncStatus(d.state)).toBe("error");
    d.retry();
    await d.send();
    const lines = await d.lines(doc);
    // (A cut takes the place of the space it falls on.)
    expect(lines.slice(0, -1).join(" ")).toBe(LONG);
    expect(lines.at(-1)).toBe("the next line");
    expect(sync.syncStatus(d.state)).toBe("saved");
  });

  test("written over since: Retry puts it on its own lines below, and the newer words stay", async () => {
    const d = device(await person(setup(), "long2@example.com"), "device-long");
    const doc = d.create();
    const line = para(ulid(), "short");
    d.write(doc, line);
    await d.send();
    d.write(doc, { ...line, text: [{ type: "text", text: LONG }] });
    await d.send();
    d.write(doc, { ...line, text: [{ type: "text", text: "short, and newer" }] });
    d.retry();
    await d.send();
    const lines = await d.lines(doc);
    expect(lines[0]).toBe("short, and newer");
    expect(lines.slice(1).join(" ")).toBe(LONG);
    expect(d.state.errors).toEqual([]);
  });
});

describe("code and formulas over their limit", () => {
  const code = (id: string, n: number): WireBlock => ({ ...para(id, ""), type: "code", props: { code: "x".repeat(n), language: "plaintext" } });

  test("are never emptied: the server keeps the last good version, and Retry sends the rest", async () => {
    const d = device(await person(setup(), "code@example.com"), "device-code");
    const doc = d.create();
    const id = ulid();
    d.write(doc, code(id, LIMITS.maxCodeLength));
    await d.send();
    const { block, issues } = repairWireBlock(code(id, LIMITS.maxCodeLength + 1));
    expect(issues.map((i) => i.code)).toEqual(["too_long"]);
    d.write(doc, block);
    await d.send();
    const sizes = async () => (await d.list(doc)).map((b) => String((b.props as { code: string }).code).length);
    expect(await sizes()).toEqual([LIMITS.maxCodeLength]);
    d.retry();
    await d.send();
    expect((await sizes()).reduce((a, b) => a + b, 0)).toBe(LIMITS.maxCodeLength + 1);
    expect(d.state.errors).toEqual([]);
  });

  test("a formula keeps its text too", () => {
    const formula = { ...para(ulid(), ""), type: "formula", props: { latex: "y".repeat(LIMITS.maxFormulaLength + 1) } } as WireBlock;
    expect((repairWireBlock(formula).block.props as { latex: string }).latex).toHaveLength(LIMITS.maxFormulaLength + 1);
  });
});

describe("a page's own changes", () => {
  test("a title written offline while someone renamed the page is kept, said, and Retry uses it", async () => {
    const p = await person(setup(), "titles@example.com");
    const [laptop, phone] = [device(p, "device-laptop"), device(p, "device-phone")];
    const doc = laptop.create();
    await laptop.send();
    laptop.title(doc, "Written on the laptop", 1);
    phone.title(doc, "Written on the phone", 1);
    await phone.send();
    await laptop.send();
    expect(laptop.state.errors).toMatchObject([{ code: "title_conflict", message: "Written on the phone", patch: { title: "Written on the laptop" } }]);
    expect(sync.syncStatus(laptop.state)).toBe("error");
    // Not without being asked: it replaces their title.
    laptop.retry({ titles: false });
    expect(laptop.state.errors).toHaveLength(1);
    laptop.retry();
    await laptop.send();
    expect((await note(p, doc)).title).toBe("Written on the laptop");
    expect(sync.syncStatus(laptop.state)).toBe("saved");
  });

  test("a title for a note in Trash is said, and goes once the note is back", async () => {
    const p = await person(setup(), "trashed@example.com");
    const d = device(p, "device-trash");
    const doc = d.create();
    await d.send();
    await bulk(p, doc, "trash");
    d.title(doc, "Renamed offline", null);
    await d.send();
    expect(d.state.errors).toMatchObject([{ code: "forbidden", patch: { title: "Renamed offline" } }]);
    await bulk(p, doc, "restore");
    d.retry();
    await d.send();
    expect((await note(p, doc)).title).toBe("Renamed offline");
    expect(d.state.errors).toEqual([]);
  });

  test("a note made in a folder deleted since goes to Drafts with everything in it", async () => {
    const p = await person(setup(), "folder@example.com");
    const d = device(p, "device-folder");
    const doc = d.create({ folderId: ulid() });
    d.write(doc, para(ulid(), "written on the train"));
    await d.send();
    expect(await note(p, doc)).toMatchObject({ title: "Plan", folderId: null });
    expect(await d.lines(doc)).toEqual(["written on the train"]);
    expect(sync.syncStatus(d.state)).toBe("saved");
  });

  test("a page made under one deleted since goes to the writer's own Personal, words and all", async () => {
    const p = await person(setup(), "under@example.com");
    const d = device(p, "device-under");
    const doc = d.create({ parentDocumentId: ulid(), scope: undefined });
    d.write(doc, para(ulid(), "still here"));
    await d.send();
    expect((await note(p, doc)).parentDocumentId).toBeNull();
    expect(await d.lines(doc)).toEqual(["still here"]);
    expect(d.state.errors).toEqual([]);
  });

  test("a second daily note for the same day, written on another device, becomes an ordinary note with its words", async () => {
    const p = await person(setup(), "daily@example.com");
    const [laptop, phone] = [device(p, "device-laptop"), device(p, "device-phone")];
    const daily = { kind: "daily", dailyDate: "2026-12-24", title: "December 24" };
    const first = phone.create(daily);
    phone.write(first, para(ulid(), "from the phone"));
    await phone.send();
    const second = laptop.create(daily);
    laptop.write(second, para(ulid(), "from the laptop, offline"));
    await laptop.send();
    expect(await note(p, first)).toMatchObject({ kind: "daily" });
    expect(await note(p, second)).toMatchObject({ kind: "document", title: "December 24" });
    expect(await phone.lines(first)).toEqual(["from the phone"]);
    expect(await laptop.lines(second)).toEqual(["from the laptop, offline"]);
    expect(sync.syncStatus(laptop.state)).toBe("saved");
  });
});
