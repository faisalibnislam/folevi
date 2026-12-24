// The copy of what was typed on this device (lib/sync/engine.ts): when the browser drops its database (iOS can, while
// the app is away) saving starts again by itself, and until it does the journal keeps what IndexedDB hasn't got.
import { afterEach, describe, expect, test, vi } from "vitest";
import type { ConvexReactClient } from "convex/react";
import { ConvexError } from "convex/values";
import type { WireBlock, WireScope } from "@folevi/editor-schema";
import { SyncEngine } from "@/lib/sync/engine";
import { SYNC_BLOCK_PREFIX, localDb } from "@/lib/sync/db";

const PERSONAL: WireScope = { kind: "personal" };
const offline = { mutation: vi.fn(async () => Promise.reject(new Error("offline"))) } as unknown as ConvexReactClient;
const block = (id: string, text: string): WireBlock => ({ id, type: "paragraph", parentId: null, rank: "V", schemaVersion: 1, text: [{ type: "text", text }], props: {} });
const journals = (account: string) => Object.keys(localStorage).filter((k) => k.startsWith(`folevi:sync-journal:${account}`));
async function open(account: string) {
  const engine = await SyncEngine.open(offline, account, PERSONAL, "web-dev");
  engine.setOnline(false);
  return engine;
}
const stored = async (account: string, id: string) => ((await (await localDb(account)).get("meta", SYNC_BLOCK_PREFIX + id)) as { block: WireBlock } | undefined)?.block.text;

afterEach(() => vi.restoreAllMocks());

describe("saving on the device after the database went away", () => {
  test("a closed connection: the change is saved over a new one, by itself", async () => {
    const engine = await open("acct-dropped");
    engine.batch(() => engine.upsertBlock("doc", block("a", "one"), ["content", "position"]));
    await engine.persisted();
    (await localDb("acct-dropped")).close();
    engine.batch(() => engine.upsertBlock("doc", block("a", "one two"), ["content"]));
    await engine.persisted();
    // Not in IndexedDB yet: kept in the journal.
    expect(journals("acct-dropped")).toHaveLength(1);
    await vi.waitFor(async () => expect(await stored("acct-dropped", "a")).toEqual([{ type: "text", text: "one two" }]), { timeout: 5000, interval: 100 });
    await vi.waitFor(() => expect(journals("acct-dropped")).toHaveLength(0), { timeout: 2000 });
    engine.dispose();
  });

  test("coming back to the app doesn't drop the journal while nothing can be saved", async () => {
    const engine = await open("acct-stuck");
    engine.batch(() => engine.upsertBlock("doc", block("a", "kept"), ["content", "position"]));
    await engine.persisted();
    const failing = vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(() => {
      throw new DOMException("closing", "InvalidStateError");
    });
    window.dispatchEvent(new Event("folevi:app-inactive"));
    engine.batch(() => engine.upsertBlock("doc", block("a", "kept and more"), ["content"]));
    window.dispatchEvent(new Event("folevi:app-active"));
    await engine.persisted();
    expect(journals("acct-stuck")).toHaveLength(1);
    expect(localStorage.getItem(journals("acct-stuck")[0]!)).toContain("kept and more");
    failing.mockRestore();
    await engine.persisted();
    expect(await stored("acct-stuck", "a")).toEqual([{ type: "text", text: "kept and more" }]);
    expect(journals("acct-stuck")).toHaveLength(0);
    engine.dispose();
  });

  test("a save another tab holds up is journaled, and what's typed still goes to the server", async () => {
    const sent: string[] = [];
    const client = { mutation: vi.fn(async (_fn: unknown, a: { ops: { opId: string }[] }) => a.ops.map((o) => (sent.push(o.opId), { opId: o.opId, status: "applied", revision: 1 }))) } as unknown as ConvexReactClient;
    const engine = await SyncEngine.open(client, "acct-held-up", PERSONAL, "web-dev");
    await engine.persisted();
    // Another tab keeps a transaction open on the same stores.
    const other = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open("folevi-acct-held-up");
      request.onsuccess = () => resolve(request.result);
    });
    let hold = true;
    const store = other.transaction(["syncState", "meta"], "readwrite").objectStore("meta");
    const again = () => {
      if (hold) store.get("x").onsuccess = again;
    };
    again();
    engine.batch(() => engine.upsertBlock("doc", block("a", "typed"), ["content", "position"]));
    void engine.flush();
    await vi.waitFor(() => expect(journals("acct-held-up")).toHaveLength(1), { timeout: 5000 });
    expect(sent).toEqual([]);
    await vi.waitFor(() => expect(sent).toHaveLength(1), { timeout: 20_000, interval: 100 });
    hold = false;
    await vi.waitFor(async () => expect(await stored("acct-held-up", "a")).toEqual([{ type: "text", text: "typed" }]), { timeout: 20_000, interval: 200 });
    await vi.waitFor(() => expect(journals("acct-held-up")).toHaveLength(0), { timeout: 5000 });
    expect(engine.status()).toBe("saved");
    other.close();
    engine.dispose();
  }, 60_000);

  test("switching accounts while the last save fails: the changes are there when the account opens again", async () => {
    const engine = await open("acct-switched");
    await engine.persisted();
    (await localDb("acct-switched")).close();
    engine.batch(() => engine.upsertBlock("doc", block("a", "typed just before"), ["content", "position"]));
    engine.dispose();
    await engine.persisted();
    const back = await open("acct-switched");
    expect(back.state.pending).toHaveLength(1);
    expect(back.documentBlocks("doc").map((b) => b.text)).toEqual([[{ type: "text", text: "typed just before" }]]);
    back.dispose();
  });

  test("with no room in the database or the journal either, the status says it isn't saved", async () => {
    const engine = await open("acct-no-room");
    const full = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(full);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(full);
    engine.batch(() => engine.upsertBlock("doc", block("a", "in memory only"), ["content", "position"]));
    await engine.persisted();
    expect(engine.notKept()).toBe(true);
    expect(engine.status()).toBe("error");
    // Room again: saved by itself, and offline as before.
    vi.restoreAllMocks();
    await vi.waitFor(() => expect(engine.status()).toBe("offline"), { timeout: 5000 });
    expect(await stored("acct-no-room", "a")).toEqual([{ type: "text", text: "in memory only" }]);
    engine.dispose();
  });

  test("a database deleted meanwhile gets every block again, not only the next change", async () => {
    const engine = await open("acct-deleted");
    engine.batch(() => engine.upsertBlock("doc", block("a", "one"), ["content", "position"]));
    await engine.persisted();
    // (This tab's connection lets go when another deletes the database: nobody waits for this tab to close.)
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase("folevi-acct-deleted");
      request.onsuccess = () => resolve();
      request.onblocked = () => reject(new Error("blocked"));
    });
    engine.batch(() => engine.upsertBlock("doc", block("b", "two"), ["content", "position"]));
    await engine.persisted();
    expect(await stored("acct-deleted", "a")).toEqual([{ type: "text", text: "one" }]);
    expect(await stored("acct-deleted", "b")).toEqual([{ type: "text", text: "two" }]);
    engine.dispose();
  });
});

describe("everything sent is refused", () => {
  test("the server's reason is kept to show, and goes once it takes changes again", async () => {
    let closed = true;
    const client = {
      mutation: vi.fn(async (_fn: unknown, a: { ops: { opId: string }[] }) => {
        if (closed) throw new ConvexError({ code: "maintenance", message: "Folevi is in read-only maintenance." });
        return a.ops.map((o) => ({ opId: o.opId, status: "applied", revision: 1 }));
      }),
    } as unknown as ConvexReactClient;
    const engine = await SyncEngine.open(client, "acct-refused", PERSONAL, "web-dev");
    engine.setOnline(true);
    engine.batch(() => engine.upsertBlock("doc", block("a", "kept"), ["content", "position"]));
    await engine.flush();
    expect(engine.refusedBecause()).toBe("Folevi is in read-only maintenance.");
    expect(engine.state.pending).toHaveLength(1);
    closed = false;
    await engine.flush();
    expect(engine.refusedBecause()).toBeNull();
    expect(engine.status()).toBe("saved");
    engine.dispose();
  });
});
