// The copy of what was typed on this device (lib/sync/engine.ts): when the browser drops its database (iOS can, while
// the app is away) saving starts again by itself, and until it does the journal keeps what IndexedDB hasn't got.
import { afterEach, describe, expect, test, vi } from "vitest";
import type { ConvexReactClient } from "convex/react";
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
});
