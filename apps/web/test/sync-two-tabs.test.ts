// Two tabs of one account (lib/sync/accountTabs.ts). They share one database, and each saves the whole queue as it knows
// it. A crash lost what one of them had waiting (the text stayed on screen, marked "Saved", and never reached the
// server), and what was typed on into a change the other tab had already sent was dropped.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ConvexReactClient } from "convex/react";
import type { SyncOp, WireBlock, WireScope } from "@folevi/editor-schema";
import { clearAllLocalData } from "@/lib/sync/db";
import { serverGot } from "./e2ee/nothingUnsealed";

const PERSONAL: WireScope = { kind: "personal" };
const block = (id: string, text: string, rank = "V"): WireBlock => ({ id, type: "paragraph", parentId: null, rank, schemaVersion: 1, text: text ? [{ type: "text", text }] : [], props: {} });
const words = (b: { text: unknown } | undefined) => (b?.text as { text: string }[] | undefined)?.map((t) => t.text).join("");

/** The browser's Web Locks: held until let go, or until `crash`. */
const held = new Set<string>();
const locks = {
  request: async (name: string, a: unknown, b?: unknown) => {
    const run = (b ?? a) as (lock: unknown) => Promise<void> | undefined;
    if (held.has(name)) return await run(null);
    held.add(name);
    await run({ name });
    held.delete(name);
  },
  query: async () => ({ held: [...held].map((name) => ({ name })) }),
};
const crash = () => held.clear();

/** A server as the real one answers: one answer per op id, and a title or line is refused when it's based on an older one. */
function server() {
  const ops = new Map<string, true>();
  const blocks = new Map<string, WireBlock & { revision: number }>();
  const note = { title: "Old", revision: 1 };
  const answer = (op: SyncOp) => {
    const again = ops.has(op.opId);
    ops.set(op.opId, true);
    if (op.kind === "document.update") {
      if (!again && op.baseRevision !== null && op.baseRevision < note.revision) return { opId: op.opId, status: "conflict", revision: note.revision, document: { id: op.documentId, title: note.title } };
      if (!again) Object.assign(note, { title: op.patch.title, revision: note.revision + 1 });
      return { opId: op.opId, status: again ? "duplicate" : "applied", revision: note.revision, document: { id: op.documentId, title: note.title } };
    }
    if (op.kind !== "block.upsert") return { opId: op.opId, status: "applied" };
    const now = blocks.get(op.block.id);
    if (again) return { opId: op.opId, status: "duplicate", revision: now!.revision, block: now, deleted: false };
    if (now && (op.baseRevision ?? 0) < now.revision) return { opId: op.opId, status: "conflict", revision: now.revision, block: now, conflict: { reason: "content", server: now, client: op.block } };
    const next = { ...op.block, revision: (now?.revision ?? 0) + 1 };
    blocks.set(op.block.id, next);
    return { opId: op.opId, status: "applied", revision: next.revision, block: next, deleted: false };
  };
  const client = { mutation: vi.fn(async (_fn: unknown, args: { ops: SyncOp[] }) => (serverGot("sync:push", args), args.ops.map(answer))) } as unknown as ConvexReactClient;
  return { client, blocks, note };
}

let tabs = 0;
/** A tab of its own: its own copy of the engine's module, and its own id. */
async function tab(account: string, client: ConvexReactClient, id = `tab-${++tabs}`) {
  vi.resetModules();
  sessionStorage.setItem("folevi:tab-id", id);
  const { SyncEngine } = await import("@/lib/sync/engine");
  const engine = await SyncEngine.open(client, account, PERSONAL, `device-${tabs}`);
  engine.setOnline(false);
  return engine;
}

beforeEach(() => Object.defineProperty(navigator, "locks", { configurable: true, value: locks }));
afterEach(async () => {
  held.clear();
  Reflect.deleteProperty(navigator, "locks");
  localStorage.clear();
  await clearAllLocalData();
});

describe("two tabs of one account", () => {
  test("a crash: what waited in the tab whose save was replaced is still there, and goes", async () => {
    const s = server();
    const a = await tab("two-crash", s.client);
    const b = await tab("two-crash", s.client);
    a.upsertBlock("doc", block("x", "written in the first tab"), ["content", "position"]);
    await a.persisted();
    b.upsertBlock("other", block("y", "written in the second"), ["content", "position"]);
    await b.persisted();
    crash();
    const next = await tab("two-crash", s.client);
    expect(next.state.pending.map((op) => op.kind === "block.upsert" && op.block.id).sort()).toEqual(["x", "y"]);
    next.setOnline(true);
    await next.flush();
    expect([words(s.blocks.get("x")), words(s.blocks.get("y"))]).toEqual(["written in the first tab", "written in the second"]);
    expect(next.status()).toBe("saved");
    for (const e of [a, b, next]) e.dispose();
  });

  test("a question still open in the tab whose save was replaced is still asked after a crash", async () => {
    const s = server();
    const a = await tab("two-ask", s.client);
    const b = await tab("two-ask", s.client);
    a.upsertBlock("doc", block("x", "mine"), ["content", "position"]);
    s.blocks.set("x", { ...block("x", "theirs"), revision: 3 });
    a.setOnline(true);
    await a.flush();
    expect(a.state.conflicts).toHaveLength(1);
    await a.persisted();
    b.upsertBlock("other", block("y", "z"), ["content", "position"]);
    await b.persisted();
    crash();
    const next = await tab("two-ask", s.client);
    expect(next.state.conflicts.map((c) => words(c.client))).toEqual(["mine"]);
    for (const e of [a, b, next]) e.dispose();
  });

  test("typing on after another tab opened and sent the first words: nothing is dropped, and there's no conflict with ourselves", async () => {
    const s = server();
    const a = await tab("two-type", s.client);
    a.updateDocument("doc", { title: "Trip" }, 1);
    a.upsertBlock("doc", block("x", "one"), ["content", "position"]);
    // (Not even saved yet when the other opens.)
    const b = await tab("two-type", s.client);
    a.updateDocument("doc", { title: "Trip to Rome" }, 1);
    a.upsertBlock("doc", block("x", "one two three"), ["content"]);
    b.setOnline(true);
    await b.flush();
    expect(s.note.title).toBe("Trip");
    a.setOnline(true);
    await a.flush();
    expect(s.note.title).toBe("Trip to Rome");
    expect(words(s.blocks.get("x"))).toBe("one two three");
    expect(a.state.conflicts).toEqual([]);
    expect(a.status()).toBe("saved");
    for (const e of [a, b]) e.dispose();
  });

  test("the tab that opened types on from what it loaded in changes of its own too", async () => {
    const s = server();
    const a = await tab("two-both", s.client);
    a.upsertBlock("doc", block("x", "one"), ["content", "position"]);
    await a.persisted();
    const b = await tab("two-both", s.client);
    b.upsertBlock("doc", block("x", "one, more from b"), ["content"]);
    a.setOnline(true);
    await a.flush();
    b.setOnline(true);
    await b.flush();
    expect(words(s.blocks.get("x"))).toBe("one, more from b");
    expect(b.state.conflicts).toEqual([]);
    for (const e of [a, b]) e.dispose();
  });

  test("two that open at once keep what was saved", async () => {
    const s = server();
    const first = await tab("two-at-once", s.client);
    first.upsertBlock("doc", block("x", "kept"), ["content", "position"]);
    await first.persisted();
    first.dispose();
    const [a, b] = await Promise.all([tab("two-at-once", s.client), tab("two-at-once", s.client)]);
    await a.persisted();
    await b.persisted();
    expect(a.state.pending).toHaveLength(1);
    expect(b.state.pending).toHaveLength(1);
    crash();
    const next = await tab("two-at-once", s.client);
    expect(next.state.pending).toHaveLength(1);
    for (const e of [a, b, next]) e.dispose();
  });

  test("a file waiting to upload stays with the tab that has it", async () => {
    const s = server();
    const a = await tab("two-file", s.client);
    a.queueUpload("doc", "img", "up-1");
    a.upsertBlock("doc", { ...block("img", ""), type: "image" }, ["content", "position"]);
    const b = await tab("two-file", s.client);
    expect(b.state.uploads).toEqual([]);
    expect(b.state.pending).toEqual([]);
    expect(b.hadUpload("up-1")).toBe(false);
    expect(a.state.uploads).toHaveLength(1);
    await b.persisted();
    crash();
    const next = await tab("two-file", s.client);
    expect(next.state.uploads.map((u) => u.uploadId)).toEqual(["up-1"]);
    expect(next.state.pending).toHaveLength(1);
    for (const e of [a, b, next]) e.dispose();
  });

  test("one tab alone keeps no journal once its changes are saved", async () => {
    const a = await tab("one-alone", server().client);
    a.upsertBlock("doc", block("x", "one"), ["content", "position"]);
    await a.persisted();
    expect(Object.keys(localStorage).filter((k) => k.includes("sync-journal"))).toEqual([]);
    a.dispose();
  });

  test("both edited one line and its title offline, then a crash: one is saved, the other is asked about, neither is lost", async () => {
    const s = server();
    s.blocks.set("x", { ...block("x", "base"), revision: 1 });
    const a = await tab("two-line", s.client);
    const b = await tab("two-line", s.client);
    for (const e of [a, b]) e.reconcileDocument("doc", [{ ...block("x", "base"), revision: 1 }]);
    a.upsertBlock("doc", block("x", "from the first tab"), ["content"]);
    a.updateDocument("doc", { title: "First" }, 1);
    await a.persisted();
    b.upsertBlock("doc", block("x", "from the second tab"), ["content"]);
    b.updateDocument("doc", { title: "Second" }, 1);
    await b.persisted();
    crash();
    const next = await tab("two-line", s.client);
    next.setOnline(true);
    await next.flush();
    expect(next.state.conflicts).toHaveLength(1);
    expect([words(s.blocks.get("x")), words(next.state.conflicts[0]!.client)].sort()).toEqual(["from the first tab", "from the second tab"]);
    const refused = next.state.errors.find((e) => e.code === "title_conflict");
    expect([s.note.title, refused?.patch?.title].sort()).toEqual(["First", "Second"]);
    expect(next.status()).not.toBe("saved");
    for (const e of [a, b, next]) e.dispose();
  });

  test("a tab that reloads beside another keeps its journal: the other's next save and a crash lose nothing", async () => {
    const s = server();
    const b = await tab("two-reload", s.client);
    const a = await tab("two-reload", s.client);
    a.upsertBlock("doc", block("x", "typed before the reload"), ["content", "position"]);
    await a.persisted();
    // The reload: the same tab, a new page.
    const id = sessionStorage.getItem("folevi:tab-id")!;
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false }));
    held.delete(`folevi:tab:${id}`);
    a.dispose();
    window.dispatchEvent(new PageTransitionEvent("pageshow"));
    const again = await tab("two-reload", s.client, id);
    await again.persisted();
    await new Promise((r) => setTimeout(r, 20));
    b.upsertBlock("other", block("y", "z"), ["content", "position"]);
    await b.persisted();
    crash();
    const next = await tab("two-reload", s.client);
    expect(next.state.pending.map((op) => op.kind === "block.upsert" && op.block.id)).toContain("x");
    for (const e of [b, again, next]) e.dispose();
  });

  test("two that open at once don't both leave a waiting file to the other", async () => {
    const s = server();
    const first = await tab("two-files", s.client);
    first.queueUpload("doc", "img", "up-1");
    first.upsertBlock("doc", { ...block("img", ""), type: "image" }, ["content", "position"]);
    await first.persisted();
    first.dispose();
    localStorage.clear();
    const [a, b] = await Promise.all([tab("two-files", s.client), tab("two-files", s.client)]);
    expect(Math.max(a.state.uploads.length, b.state.uploads.length)).toBe(1);
    for (const e of [a, b]) e.dispose();
  });

  test("a question answered in one tab isn't asked again after a crash because the other still had it", async () => {
    const s = server();
    const a = await tab("two-answer", s.client);
    s.blocks.set("x", { ...block("x", "theirs"), revision: 3 });
    a.upsertBlock("doc", block("x", "mine"), ["content", "position"]);
    a.setOnline(true);
    await a.flush();
    await a.persisted();
    const b = await tab("two-answer", s.client);
    expect(b.state.conflicts).toHaveLength(1);
    a.resolveConflict(a.state.conflicts[0]!.id, "theirs");
    await a.persisted();
    b.upsertBlock("other", block("y", "z"), ["content", "position"]);
    await b.persisted();
    crash();
    const next = await tab("two-answer", s.client);
    expect(next.state.conflicts).toEqual([]);
    for (const e of [a, b, next]) e.dispose();
  });

  test("a journal taken in is gone once a later save succeeds, and stays when its tab wrote to it meanwhile", async () => {
    const s = server();
    const journal = (id: string) => JSON.stringify({ ops: [{ opId: `op-${id}`, kind: "block.upsert", documentId: "doc", block: block(id, id), baseRevision: null, fields: ["content", "position"] }], closed: true });
    localStorage.setItem("folevi:sync-journal:one-merge:gone", journal("p"));
    localStorage.setItem("folevi:sync-journal:one-merge:busy", journal("q"));
    let failures = 1;
    const real = IDBObjectStore.prototype.put;
    const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === "syncState" && failures-- > 0) throw new DOMException("full", "QuotaExceededError");
      return real.apply(this, args);
    });
    const a = await tab("one-merge", s.client);
    localStorage.setItem("folevi:sync-journal:one-merge:busy", journal("r"));
    expect(a.state.pending).toHaveLength(2);
    await vi.waitFor(() => expect(localStorage.getItem("folevi:sync-journal:one-merge:gone")).toBeNull(), { timeout: 5000 });
    expect(localStorage.getItem("folevi:sync-journal:one-merge:busy")).toContain("op-r");
    put.mockRestore();
    a.dispose();
  });

  test("an encrypted note's words that both tabs hold are refused in both, and moving the line sends them from neither", async () => {
    const s = server();
    s.blocks.set("x", { ...block("x", "as the server has it"), revision: 1 });
    /** (Each tab has its own modules, as a page has.) */
    const active = () => import("@/lib/e2ee/router/active");
    const a = await tab("two-sealed", s.client);
    const ofA = await active();
    ofA.setActiveRouter({ spaces: { isSealed: () => true, document: () => ({ scope: "personal", sealed: true }) }, sealing: () => "wait" } as never);
    a.reconcileDocument("doc", [s.blocks.get("x")!]);
    a.upsertBlock("doc", block("x", "SECRET words"), ["content"]);
    await a.persisted();
    const b = await tab("two-sealed", s.client);
    const ofB = await active();
    expect(b.isSealedNote("doc")).toBe(true);
    ofA.setActiveRouter(null);
    for (const [engine, m] of [[a, ofA], [b, ofB]] as const) {
      engine.setOnline(true);
      await engine.flush();
      m.setAccountUnencrypted(true);
      await engine.flush();
      expect(engine.state.errors).toMatchObject([{ code: "unsealed" }]);
      engine.reconcileDocument("doc", [s.blocks.get("x")!]);
      const line = engine.documentBlocks("doc")[0]!;
      expect(words(line)).toBe("as the server has it");
      engine.upsertBlock("doc", { ...line, rank: engine === a ? "X" : "Z" }, ["position"]);
      await engine.flush();
      engine.retryRejected();
      await engine.flush();
    }
    expect(s.blocks.get("x")!.rank).toBe("Z");
    for (const e of [a, b]) e.dispose();
  });
});
