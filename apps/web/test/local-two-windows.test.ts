// Two windows of one library on the device, on the same note (lib/local/functions/sync.ts): what one writes without
// having seen the other's change is asked about, as it is with an account, where it used to go in and take the other's
// words. And the guard for ordinary use: a window never disagrees with itself, however fast it is typed in, nor does
// one that only shows the note. tests/parity/scenarios/blocks.ts holds each answer to the server's.
import { afterEach, describe, expect, test, vi } from "vitest";
import { rankBetween, ulid, type SyncOp, type WireBlock, type WireScope } from "@folevi/editor-schema";
import { MemoryFs } from "@folevi/local-store";
import { api } from "@/lib/convex/api";
import { LocalBackend, LocalClient, MemoryStore } from "@/lib/local";
import { LibraryStore, MemoryLibraryHost, MemoryReplicaDb } from "@/lib/local/store/index";
import { SyncEngine } from "@/lib/sync/engine";
import { clearAllLocalData } from "@/lib/sync/db";

const PERSONAL: WireScope = { kind: "personal" };
const block = (id: string, text: string, rank = "V", more: Partial<WireBlock> = {}): WireBlock => ({ id, type: "paragraph", parentId: null, rank, schemaVersion: 1, text: text ? [{ type: "text", text }] : [], props: {}, ...more });
const words = (b: { text: unknown } | null | undefined) => ((b?.text ?? []) as { text?: string }[]).map((t) => t.text ?? "").join("");

afterEach(async () => {
  MemoryReplicaDb.wipe();
  localStorage.clear();
  await clearAllLocalData();
});

let n = 0;
/** A library with one note, and its windows: each a sync engine of its own on the one backend, as the Mac app's are. */
async function library(kind: "memory" | "folder" = "memory") {
  const store =
    kind === "memory"
      ? new MemoryStore()
      : await LibraryStore.open({ host: new MemoryLibraryHost({ fs: new MemoryFs() }), deviceId: "mac", openDb: async (id) => MemoryReplicaDb.open(`mac-${++n}:${id}`), page: null, scanMs: 0, libraryIds: { recall: () => null, remember: () => undefined }, device: { name: "Mac" } });
  const client = new LocalClient(new LocalBackend(store as never, { deviceId: "mac" }));
  await client.local.setup({ timeZone: "UTC", locale: "en", displayName: "Sam", seed: false });
  const documentId = ulid();
  const push = (ops: SyncOp[]) => client.mutation(api.sync.push, { scope: PERSONAL, deviceId: "engine-device-0", ops: ops as never }) as Promise<{ status: string; revision?: number }[]>;
  await push([{ opId: ulid(), kind: "document.create", document: { id: documentId, parentDocumentId: null, folderId: null, kind: "document", title: "Note", icon: "📝" } }]);
  const stored = async () => ((await client.query(api.blocks.list, { documentId })) as unknown as { blocks: WireBlock[] }).blocks;
  const note = async () => ((await client.query(api.documents.get, { documentId })) as unknown as { document: { title: string; revision: number } }).document;
  const open = async () => {
    const engine = await SyncEngine.open(client as never, `local-win${++n}`, PERSONAL, `engine-win-${n}`);
    engine.reconcileDocument(documentId, await stored());
    engine.setOnline(true);
    return engine;
  };
  /** The window hears what the library holds now, as its subscription tells it. */
  const hear = async (engine: SyncEngine) => engine.reconcileDocument(documentId, await stored());
  return { client, documentId, push, stored, note, open, hear };
}
/** Sends until nothing waits. */
const settle = async (e: SyncEngine) => {
  for (let i = 0; i < 60 && e.pendingCount(); i++) await e.flush();
};

describe("two windows of a library on one line", () => {
  for (const kind of ["memory", "folder"] as const) {
    test(`both write in it unseen: neither's words are lost, and both can be kept (${kind})`, async () => {
      const l = await library(kind);
      const x = ulid();
      await l.push([{ opId: ulid(), kind: "block.upsert", documentId: l.documentId, block: block(x, "beta two"), baseRevision: null, fields: ["content", "position"] }]);
      const a = await l.open();
      const b = await l.open();
      a.upsertBlock(l.documentId, block(x, "beta two FROM-A"), ["content"]);
      await settle(a);
      b.upsertBlock(l.documentId, block(x, "FROM-B beta two"), ["content"]);
      await settle(b);
      expect((await l.stored()).map(words)).toEqual(["beta two FROM-A"]);
      expect(a.state.conflicts).toEqual([]);
      expect(b.state.conflicts.map((c) => [c.reason, words(c.server), words(c.client)])).toEqual([["content", "beta two FROM-A", "FROM-B beta two"]]);
      b.resolveConflict(b.state.conflicts[0]!.id, "both", "W");
      await settle(b);
      expect((await l.stored()).map(words).sort()).toEqual(["FROM-B beta two", "beta two FROM-A"]);
      expect(b.state.conflicts).toEqual([]);
      for (const e of [a, b]) e.dispose();
    });
  }

  test("one deletes the line the other wrote in, and one writes in the line the other deleted", async () => {
    const l = await library();
    const [x, y] = [ulid(), ulid()] as [string, string];
    await l.push([x, y].map((id, i) => ({ opId: ulid(), kind: "block.upsert" as const, documentId: l.documentId, block: block(id, `line ${i}`, "VW"[i]!), baseRevision: null, fields: ["content" as const, "position" as const] })));
    const a = await l.open();
    const b = await l.open();
    a.upsertBlock(l.documentId, block(x, "line 0 and more", "V"), ["content"]);
    a.deleteBlock(l.documentId, y);
    await settle(a);
    b.deleteBlock(l.documentId, x);
    b.upsertBlock(l.documentId, block(y, "line 1 and more", "W"), ["content"]);
    await settle(b);
    expect((await l.stored()).map(words)).toEqual(["line 0 and more"]);
    expect(b.state.conflicts.map((c) => c.reason).sort()).toEqual(["deleted", "edited"]);
    for (const e of [a, b]) e.dispose();
  });

  test("both rename the note: the second is told, and its title is not put over the first", async () => {
    const l = await library();
    const a = await l.open();
    const b = await l.open();
    a.updateDocument(l.documentId, { title: "From A" }, 1);
    await settle(a);
    b.updateDocument(l.documentId, { title: "From B" }, 1);
    await settle(b);
    expect((await l.note()).title).toBe("From A");
    expect(b.state.errors.map((e) => e.code)).toEqual(["title_conflict"]);
    for (const e of [a, b]) e.dispose();
  });
});

describe("ordinary use never makes a conflict", () => {
  /** Hundreds of changes of every kind, sent whenever, with answers and the library's own news coming in between. */
  async function writeAway(kind: "memory" | "folder", seed: number) {
    let s = seed;
    const r = (k: number) => (s = (s * 1103515245 + 12345) & 0x7fffffff) % k;
    const l = await library(kind);
    const me = await l.open();
    const beside = await l.open();
    const now = new Map<string, WireBlock>();
    let last: string | null = null;
    const sends: Promise<unknown>[] = [];
    let title = "Note";
    for (let i = 0; i < 260; i++) {
      const ids = [...now.keys()];
      const id = ids[r(Math.max(1, ids.length))];
      const what = r(12);
      if (!id || what < 2) {
        const b = block(ulid(), "", (last = rankBetween(last, null)), r(3) === 0 ? { type: "toggle", props: { collapsed: false } } : {});
        now.set(b.id, b);
        me.upsertBlock(l.documentId, b, ["content", "position"]);
      } else if (what < 8) {
        const b = { ...now.get(id)!, text: [{ type: "text" as const, text: `${words(now.get(id))}${"abcd"[r(4)]}` }] };
        now.set(id, b);
        me.upsertBlock(l.documentId, b, ["content"]);
      } else if (what === 8) {
        const b = { ...now.get(id)!, rank: (last = rankBetween(last, null)) };
        now.set(id, b);
        me.upsertBlock(l.documentId, b, ["position"]);
      } else if (what === 9 && now.get(id)!.type === "toggle") {
        const b = { ...now.get(id)!, props: { collapsed: !(now.get(id)!.props as { collapsed: boolean }).collapsed } };
        now.set(id, b);
        me.upsertBlock(l.documentId, b, ["collapsed"]);
      } else if (what === 10) {
        me.deleteBlock(l.documentId, id);
        // Taken back with undo half of the time.
        if (r(2)) me.restoreBlock(l.documentId, id);
        else now.delete(id);
      } else me.updateDocument(l.documentId, { title: (title = `${title}${r(10)}`.slice(-40)) }, null);
      if (r(3) === 0) sends.push(me.flush());
      if (r(7) === 0) await l.hear(beside);
      if (r(9) === 0) await l.hear(me);
      if (r(5) === 0) await Promise.resolve();
      for (const e of [me, beside]) expect(e.state.conflicts, `after change ${i}`).toEqual([]);
    }
    await Promise.all(sends);
    await settle(me);
    await l.hear(beside);
    expect(me.state.conflicts).toEqual([]);
    expect(me.state.errors).toEqual([]);
    expect(beside.state.conflicts).toEqual([]);
    expect(beside.pendingCount()).toBe(0);
    // The library holds what was written, and so does the window beside.
    const want = [...now.values()].map((b) => `${b.id}:${words(b)}`).sort();
    expect((await l.stored()).map((b) => `${b.id}:${words(b)}`).sort()).toEqual(want);
    expect(beside.documentBlocks(l.documentId).map((b) => `${b.id}:${words(b)}`).sort()).toEqual(want);
    // And the other window can write on at once from what it was shown.
    const next = beside.documentBlocks(l.documentId)[0]!;
    beside.upsertBlock(l.documentId, { ...next, text: [{ type: "text", text: "typed in the other window" }] }, ["content"]);
    await settle(beside);
    expect(beside.state.conflicts).toEqual([]);
    for (const e of [me, beside]) e.dispose();
  }
  for (const seed of [1, 7, 42, 2026]) test(`one window written in fast, another showing it (${seed})`, { timeout: 120_000 }, () => writeAway("memory", seed));
  test("the same in a library folder", { timeout: 120_000 }, () => writeAway("folder", 99));

  test("a note's title typed key by key, each with the save before it still on its way", async () => {
    const l = await library();
    const e = await l.open();
    const sends: Promise<unknown>[] = [];
    let base = 1;
    for (const title of ["T", "Tr", "Tri", "Trip", "Trip t", "Trip to", "Trip to R", "Trip to Rome"]) {
      e.updateDocument(l.documentId, { title }, base);
      sends.push(e.flush());
      await Promise.resolve();
      if (title === "Trip") base = (await l.note()).revision;
    }
    await Promise.all(sends);
    await settle(e);
    expect(e.state.errors).toEqual([]);
    expect((await l.note()).title).toBe("Trip to Rome");
    e.dispose();
  });

  test("a change sent again because its answer was lost is not a conflict", async () => {
    const l = await library();
    const e = await l.open();
    const x = ulid();
    e.upsertBlock(l.documentId, block(x, "one"), ["content", "position"]);
    await settle(e);
    const real = l.client.mutation.bind(l.client) as (...a: unknown[]) => Promise<unknown>;
    // It lands, and its answer doesn't come back.
    const spy = vi.spyOn(l.client, "mutation").mockImplementationOnce((async (...args: unknown[]) => {
      await real(...args);
      throw new Error("Failed to fetch");
    }) as never);
    e.upsertBlock(l.documentId, block(x, "one two"), ["content"]);
    await e.flush();
    e.upsertBlock(l.documentId, block(x, "one two three"), ["content"]);
    e.setOnline(true);
    await settle(e);
    expect(spy).toHaveBeenCalled();
    expect(e.state.conflicts).toEqual([]);
    expect((await l.stored()).map(words)).toEqual(["one two three"]);
    e.dispose();
  });
});
