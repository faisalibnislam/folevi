// Two tabs of one account (lib/sync/accountTabs.ts). They share one database, and each saves the whole queue as it knows
// it. A crash lost what one of them had waiting (the text stayed on screen, marked "Saved", and never reached the
// server), and what was typed on into a change the other tab had already sent was dropped.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ConvexReactClient } from "convex/react";
import type { SyncOp, WireBlock, WireScope } from "@folevi/editor-schema";
import { clearAllLocalData } from "@/lib/sync/db";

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
  const client = { mutation: vi.fn(async (_fn: unknown, args: { ops: SyncOp[] }) => args.ops.map(answer)) } as unknown as ConvexReactClient;
  return { client, blocks, note };
}

let tabs = 0;
/** A tab of its own: its own copy of the engine's module, and its own id. */
async function tab(account: string, client: ConvexReactClient) {
  vi.resetModules();
  sessionStorage.setItem("folevi:tab-id", `tab-${++tabs}`);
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
});
