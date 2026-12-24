// What the server refuses is kept, said and sent again by Retry: the client's own reducer against the real server.
import { describe, expect, test } from "vitest";
import { LIMITS, plainText, repairWireBlock, sync, type SyncOp, type SyncState, type WireBlock } from "@folevi/editor-schema";
import { api } from "../../convex/_generated/api";
import { para, person, PERSONAL, setup, ulid } from "./helpers";

type Person = Awaited<ReturnType<typeof person>>;

/** A device: the reducer's state, and a way to send all that waits. */
function device(p: Person, deviceId: string, opts?: { refile?: boolean }) {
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
        const ops = state.inflight.map(({ sent: _sent, apart: _apart, ...op }) => op);
        state = sync.applyResults(state, (await p.as.mutation(api.sync.push, { scope: PERSONAL, deviceId, ops: ops as never })) as never, opts);
      }
    },
    /** Sent, and the answer never came back. */
    async sendUnanswered() {
      const sent = sync.takeBatch(state);
      await p.as.mutation(api.sync.push, { scope: PERSONAL, deviceId, ops: sent.inflight.map(({ sent: _sent, apart: _apart, ...op }) => op) as never });
      state = sync.batchFailed(sent, "server");
    },
    remove: (documentId: string, blockId: string) => (state = sync.localDelete(state, { opId: ulid(), documentId, blockId })),
    take: (from: SyncState) => (state = from),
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

  test("a page made under one that's gone stays here with its words, and is never put anywhere else by itself", async () => {
    const p = await person(setup(), "under@example.com");
    const d = device(p, "device-under");
    const doc = d.create({ parentDocumentId: ulid(), scope: undefined });
    d.write(doc, para(ulid(), "still here"));
    await d.send();
    expect(await p.as.query(api.documents.get, { documentId: doc })).toBeNull();
    expect(d.state.errors.map((e) => e.document?.title ?? plainText(e.block!.text))).toEqual(["Plan", "still here"]);
  });

  test("a page and its sub-page go to Drafts as they were, one under the other", async () => {
    const p = await person(setup(), "nested@example.com");
    const d = device(p, "device-nested");
    const top = d.create({ folderId: ulid() });
    const under = d.create({ parentDocumentId: top, scope: undefined, title: "Under it" });
    d.write(under, para(ulid(), "in the sub-page"));
    await d.send();
    expect(await note(p, top)).toMatchObject({ folderId: null, parentDocumentId: null });
    expect(await note(p, under)).toMatchObject({ title: "Under it", parentDocumentId: top });
    expect(await d.lines(under)).toEqual(["in the sub-page"]);
    expect(d.state.errors).toEqual([]);
  });

  test("a note that was to be encrypted, or might be, is never sent again without its folder", async () => {
    const p = await person(setup(), "sealed@example.com");
    for (const how of ["known", "unsure"] as const) {
      const d = device(p, `device-${how}`, how === "unsure" ? { refile: false } : undefined);
      const doc = d.create({ folderId: ulid() });
      if (how === "known") d.state.sealedNotes = { [doc]: "personal" };
      d.write(doc, para(ulid(), "secret"));
      await d.send();
      expect(await p.as.query(api.documents.get, { documentId: doc })).toBeNull();
      expect(d.state.errors).toHaveLength(2);
    }
  });

  test("a title written before its page's create was refused goes with the page", async () => {
    const p = await person(setup(), "folded@example.com");
    const d = device(p, "device-folded");
    const folder = (await p.as.mutation(api.organization.createFolder, { scope: PERSONAL, name: "Trips" })) as { id: string };
    const parent = d.create();
    await d.send();
    await bulk(p, parent, "trash");
    const doc = d.create({ parentDocumentId: parent, scope: undefined, title: "" });
    d.title(doc, "Named right away", null);
    await d.send();
    expect(d.state.errors).toMatchObject([{ document: { id: doc, title: "Named right away" } }]);
    await bulk(p, parent, "restore");
    d.retry();
    await d.send();
    expect((await note(p, doc)).title).toBe("Named right away");
    expect(folder.id).toBeTruthy();
  });

  test("a second daily note for the same day stays here, also when the first answer was lost", async () => {
    const p = await person(setup(), "daily@example.com");
    const daily = { kind: "daily", dailyDate: "2026-12-24", title: "December 24" };
    const phone = device(p, "device-phone");
    phone.create(daily);
    await phone.send();
    for (const lost of [false, true]) {
      const laptop = device(p, "device-laptop");
      const second = laptop.create(daily);
      laptop.write(second, para(ulid(), "from the laptop, offline"));
      if (lost) await laptop.sendUnanswered();
      await laptop.send();
      expect(laptop.state.errors.map((e) => [e.code, e.document?.title ?? plainText(e.block!.text)])).toEqual([
        ["exists", "December 24"],
        ["not_found", "from the laptop, offline"],
      ]);
    }
  });

  test("a server from before that answers \"sent already\" with no page: the note isn't taken for made", () => {
    const op: SyncOp = { opId: "op-daily-1", kind: "document.create", document: { id: "d", kind: "daily", title: "December 24" } as never };
    const state = sync.applyResults({ ...sync.emptySyncState(), inflight: [op] }, [{ opId: op.opId, status: "duplicate" }]);
    expect(state.errors).toMatchObject([{ document: { id: "d", title: "December 24" } }]);
  });

  test("a title in conflict is still said when the answer that said so was lost", async () => {
    const p = await person(setup(), "lost@example.com");
    const [laptop, phone] = [device(p, "device-laptop"), device(p, "device-phone")];
    const doc = laptop.create();
    await laptop.send();
    laptop.title(doc, "Laptop", 1);
    phone.title(doc, "Phone", 1);
    await phone.send();
    await laptop.sendUnanswered();
    await laptop.send();
    expect(laptop.state.errors).toMatchObject([{ code: "title_conflict", message: "Phone", patch: { title: "Laptop" } }]);
  });
});

describe("two tabs' changes to one line or title, the second made without seeing the first", () => {
  const two = async (email: string) => {
    const p = await person(setup(), email);
    const d = device(p, "device-tabs");
    const doc = d.create();
    const line = para(ulid(), "base");
    d.write(doc, line);
    await d.send();
    const op = (text: string, apart?: true): SyncOp => ({ opId: ulid(), kind: "block.upsert", documentId: doc, block: para(line.id, text), baseRevision: 1, fields: ["content"], ...(apart ? { apart } : {}) });
    const title = (text: string, apart?: true): SyncOp => ({ opId: ulid(), kind: "document.update", documentId: doc, patch: { title: text }, baseRevision: 1, ...(apart ? { apart } : {}) });
    const queue = () => {
      d.take({
        ...d.state,
        pending: [op("first tab"), title("First"), op("second tab", true), title("Second", true)],
        blocks: { ...d.state.blocks, [line.id]: { ...d.state.blocks[line.id]!, block: para(line.id, "second tab") } },
      });
    };
    return { p, d, doc, line, queue };
  };

  test("both in conflict with a third device: each has its own words", async () => {
    const { p, d, doc, line, queue } = await two("apart@example.com");
    const phone = device(p, "device-phone");
    phone.take(d.state);
    phone.write(doc, para(line.id, "the phone's"));
    phone.title(doc, "Phone", 1);
    await phone.send();
    queue();
    await d.send();
    expect(d.state.conflicts.map((c) => plainText(c.client.text))).toEqual(["first tab", "second tab"]);
    expect(d.state.errors.map((e) => e.patch?.title)).toEqual(["First", "Second"]);
  });

  test("both refused (the note is in Trash), then sent again: nothing is missing", async () => {
    const { p, d, doc, queue } = await two("apart2@example.com");
    await bulk(p, doc, "trash");
    queue();
    await d.send();
    expect(d.state.errors.map((e) => e.patch?.title ?? plainText(e.block!.text)).sort()).toEqual(["First", "Second", "first tab", "second tab"]);
    await bulk(p, doc, "restore");
    d.retry();
    await d.send();
    expect((await d.lines(doc)).sort()).toEqual(["first tab", "second tab"]);
  });
});

test("a note that was made, then deleted for good before its answer came: it isn't listed as not saved", async () => {
  const t = setup();
  const p = await person(t, "landed@example.com");
  const d = device(p, "device-landed");
  const doc = d.create();
  await d.sendUnanswered();
  // (Its row, as the purge leaves it: deleting for good finishes in the background.)
  await t.run(async (ctx) => {
    const row = await ctx.db.query("documents").withIndex("by_public_id", (q) => q.eq("publicId", doc)).unique();
    await ctx.db.delete(row!._id);
  });
  expect(await p.as.query(api.documents.get, { documentId: doc })).toBeNull();
  await d.send();
  expect(d.state.errors).toEqual([]);
});

describe("Retry", () => {
  const refused = async (email: string) => {
    const p = await person(setup(), email);
    const d = device(p, "device-retry");
    const doc = d.create();
    const line = para(ulid(), "short");
    d.write(doc, line);
    await d.send();
    d.write(doc, { ...line, text: [{ type: "text", text: LONG }] });
    await d.send();
    return { p, d, doc, line };
  };

  test("the line was deleted meanwhile: the refused words go on lines of their own", async () => {
    const { d, doc, line } = await refused("deleted@example.com");
    d.remove(doc, line.id);
    d.retry();
    await d.send();
    expect((await d.lines(doc)).join(" ")).toBe(LONG);
    expect(d.state.errors).toEqual([]);
  });

  test("in two tabs that both list the change: the lines aren't there twice", async () => {
    const { p, d, doc, line } = await refused("twice@example.com");
    d.write(doc, { ...line, text: [{ type: "text", text: "newer" }] });
    const other = device(p, "device-retry");
    other.take(d.state);
    for (const tab of [d, other]) {
      tab.retry();
      await tab.send();
    }
    expect((await d.lines(doc)).slice(1).join(" ")).toBe(LONG);
  });
});
