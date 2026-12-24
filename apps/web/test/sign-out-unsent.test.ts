// Signing out and what this device holds that the server doesn't: kept when the person didn't ask to leave (or signs
// in again right away), counted before they choose, and gone for good once they chose to delete it.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ConvexReactClient } from "convex/react";
import type { WireBlock, WireScope } from "@folevi/editor-schema";

vi.mock("@/lib/auth/client", () => ({ authClient: { getSession: async () => ({ data: null }), signOut: async () => undefined } }));
vi.mock("@/lib/nativeDevice", () => ({ forgetThisDevice: async () => undefined }));

const { SyncEngine } = await import("@/lib/sync/engine");
const { clearAllLocalData, localDb, outboxKeys } = await import("@/lib/sync/db");
const { signOutNow, unsyncedChangeCount } = await import("@/components/auth/SignOut");

const PERSONAL: WireScope = { kind: "personal" };
const offline = { mutation: vi.fn(async () => Promise.reject(new Error("offline"))) } as unknown as ConvexReactClient;
const block = (id: string, text: string): WireBlock => ({ id, type: "paragraph", parentId: null, rank: "V", schemaVersion: 1, text: [{ type: "text", text }], props: {} });
async function open(account: string) {
  const engine = await SyncEngine.open(offline, account, PERSONAL, "web-dev");
  engine.setOnline(false);
  return engine;
}
async function written(account: string, text = "written offline") {
  const engine = await open(account);
  engine.batch(() => engine.upsertBlock("doc", block("a", text), ["content", "position"]));
  await engine.persisted();
  return engine;
}

const assign = vi.fn();
const real = window.location;
beforeEach(() => {
  assign.mockClear();
  Object.defineProperty(window, "location", { configurable: true, value: { ...real, pathname: "/", search: "", assign, reload: vi.fn() } });
});
afterEach(async () => {
  Object.defineProperty(window, "location", { configurable: true, value: real });
  vi.restoreAllMocks();
  await clearAllLocalData();
});

describe("signed out without asking for it", () => {
  test("what waited is still there after signing in again, and an account with nothing waiting is cleared", async () => {
    (await written("acctUnsent")).dispose();
    const settled = await open("acctSettled");
    await settled.persisted();
    settled.dispose();
    await signOutNow("/signin?notice=session_ended", { keepUnsent: true });
    expect(assign).toHaveBeenCalledWith("/signin?notice=session_ended");
    const names = (await indexedDB.databases()).map((d) => d.name);
    expect(names).toContain("folevi-acctUnsent");
    expect(names).not.toContain("folevi-acctSettled");
    const back = await open("acctUnsent");
    expect(back.state.pending).toHaveLength(1);
    back.dispose();
  });

  test("only what's unsent stays: cached notes go, a waiting change is sent by the same person, and no one else sees it", async () => {
    const engine = await open("acctLost");
    // Two notes held from the server, one of them with a line changed here; and what's cached of them.
    engine.reconcileDocument("cached", [{ ...block("c1", "CACHED, nothing waiting"), revision: 4 }]);
    engine.reconcileDocument("doc", [{ ...block("a", "as the server has it"), revision: 2 }, { ...block("d2", "CACHED, the line below"), revision: 1 }]);
    engine.batch(() => engine.upsertBlock("doc", block("a", "changed offline"), ["content"]));
    await engine.persisted();
    const db = await localDb("acctLost");
    await db.put("documents", { id: "cached", title: "CACHED title" } as never);
    await db.put("blocks", { documentId: "cached", blocks: [block("c1", "CACHED")], cachedAt: 1 });
    await db.put("meta", { value: "CACHED list" }, "query:documents:list:{}");
    await db.put("meta", { profile: "CACHED" }, "accountSnapshot");
    await db.put("meta", { id: "o1", name: "comments.create" }, "outbox:o1");
    await db.put("uploads", { uploadId: "u1", documentId: "doc", blockId: "img", kind: "image", filename: "a.png", mimeType: "image/png", size: 1, blob: new Blob(["x"]), attempts: 0, nextAttemptAt: 0 });
    localStorage.setItem("folevi:tabs:acctLost", "CACHED tabs");

    await signOutNow("/signin?notice=session_ended", { keepUnsent: true });
    // The page's own engine is still there as it goes, and must not write the rest back.
    window.dispatchEvent(new Event("pagehide"));
    engine.dispose();
    await engine.persisted();

    const left = await localDb("acctLost");
    const all = JSON.stringify([await left.getAll("meta"), await left.getAll("syncState"), await left.getAll("documents"), await left.getAll("blocks"), { ...localStorage }]);
    expect(all).not.toContain("CACHED");
    expect(all).toContain("changed offline");
    expect(await left.getAllKeys("meta", outboxKeys())).toEqual(["outbox:o1"]);
    expect(await left.count("uploads")).toBe(1);

    // Someone else signs in here: they neither see it nor send it.
    const sent: { who: string; text: unknown; base: unknown }[] = [];
    const as = (who: string) =>
      ({
        mutation: vi.fn(async (_fn: unknown, a: { ops: { opId: string; block: WireBlock; baseRevision: number }[] }) =>
          a.ops.map((o) => (sent.push({ who, text: o.block.text, base: o.baseRevision }), { opId: o.opId, status: "applied", revision: 3 })),
        ),
      }) as unknown as ConvexReactClient;
    const other = await SyncEngine.open(as("other"), "acctOther", PERSONAL, "web-dev");
    other.setOnline(true);
    await other.flush();
    expect(other.state.pending).toEqual([]);
    expect(other.documentBlocks("doc")).toEqual([]);
    expect(sent).toEqual([]);
    other.dispose();

    const back = await SyncEngine.open(as("me"), "acctLost", PERSONAL, "web-dev");
    back.setOnline(true);
    await back.flush();
    expect(sent).toEqual([{ who: "me", text: [{ type: "text", text: "changed offline" }], base: 2 }]);
    expect(back.status()).toBe("saved");
    back.dispose();
  });

  test("a conflict and a refused change keep their words, in the database and in a journal", async () => {
    const engine = await open("acctAsked");
    engine.reconcileDocument("doc", [{ ...block("a", "theirs"), revision: 2 }, { ...block("b", "short"), revision: 2 }, { ...block("c", "CACHED"), revision: 1 }]);
    engine.state = {
      ...engine.state,
      conflicts: [{ id: "k", documentId: "doc", blockId: "a", reason: "content", server: block("a", "theirs"), client: block("a", "mine") }],
      errors: [{ opId: "x", code: "invalid_block", documentId: "doc", block: block("b", "much longer"), revertedTo: 2 }],
    };
    engine.clearErrors([]);
    await engine.persisted();
    localStorage.setItem("folevi:sync-journal:acctAsked:gone", JSON.stringify({ ops: [{ opId: "j", kind: "block.upsert", documentId: "doc", block: block("j", "in a journal"), baseRevision: null, fields: ["content", "position"] }], closed: true }));
    await signOutNow("/signin?notice=session_ended", { keepUnsent: true });
    engine.dispose();
    const back = await open("acctAsked");
    expect(back.state.conflicts[0]!.client.text).toEqual([{ type: "text", text: "mine" }]);
    expect(back.state.errors[0]!.block!.text).toEqual([{ type: "text", text: "much longer" }]);
    expect(Object.keys(back.state.blocks).sort()).toEqual(["a", "b", "j"]);
    expect(back.state.pending.map((op) => op.opId)).toEqual(["j"]);
    back.dispose();
  });

  test("a chosen sign-out deletes it, and the closing page writes none of it back", async () => {
    const engine = await written("acctLeaving", "PRIVATE");
    await signOutNow("/signin?notice=signed_out", { profileId: "acctLeaving" });
    // The page goes with the account's engine still there.
    window.dispatchEvent(new Event("pagehide"));
    engine.upsertBlock("doc", block("b", "PRIVATE too"), ["content", "position"]);
    await engine.persisted();
    engine.dispose();
    await engine.persisted();
    expect(JSON.stringify({ ...localStorage })).not.toContain("PRIVATE");
    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain("folevi-acctLeaving");
  });
});

/** A database that isn't an account's, as its owner made it. */
const foreign = (name: string, store: string) =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store).put("theirs", "key");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

describe("other databases in this browser", () => {
  test("are never opened as an account's: not upgraded, not counted, and one held open doesn't hold up signing out", async () => {
    let worker: IDBDatabase | null = null;
    for (const name of ["folevi-own-ai-key", "folevi-predict", "folevi-nothing"]) {
      const db = await foreign(name, "keys");
      if (name === "folevi-predict") worker = db;
      else db.close();
    }
    (await written("acctWaiting")).dispose();
    await signOutNow("/signin?notice=session_ended", { keepUnsent: true });
    const versions = new Map((await indexedDB.databases()).map((d) => [d.name, d.version]));
    expect(versions.get("folevi-acctWaiting")).toBe(3);
    for (const name of ["folevi-own-ai-key", "folevi-predict", "folevi-nothing"]) expect(versions.get(name) ?? 1).toBe(1);
    const { unsentOnDevice } = await import("@/components/auth/SignOut");
    expect(await unsentOnDevice()).toBe(1);
    expect(await unsyncedChangeCount("neverHere")).toBe(0);
    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain("folevi-neverHere");
    worker!.close();
  });
});

describe("someone else signs in and out afterwards", () => {
  test("what the first person has waiting is still there", async () => {
    (await written("acctFirst", "the first person's")).dispose();
    await signOutNow("/signin?notice=session_ended", { keepUnsent: true });
    (await written("acctSecond", "the second person's")).dispose();
    await signOutNow("/", { profileId: "acctSecond" });
    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain("folevi-acctSecond");
    const back = await open("acctFirst");
    expect(back.state.pending).toHaveLength(1);
    back.dispose();
  });
});

describe("what's counted before signing out", () => {
  test("changes the server refused, which are only here", async () => {
    const engine = await written("acctRefused");
    engine.state = { ...engine.state, pending: [], errors: [{ opId: "x", code: "invalid_block", documentId: "doc", block: block("a", "too long") }] };
    engine.clearErrors([]);
    await engine.persisted();
    expect(await unsyncedChangeCount("acctRefused")).toBe(1);
    engine.dispose();
  });

  test("changes only a journal holds, once each; and unknown when the device can't be read", async () => {
    const engine = await written("acctJournal");
    const op = engine.state.pending[0]!;
    localStorage.setItem("folevi:sync-journal:acctJournal:tab", JSON.stringify({ ops: [op, { ...op, opId: "another" }], closed: true }));
    expect(await unsyncedChangeCount("acctJournal")).toBe(2);
    localStorage.clear();
    // (Its connection closed by the browser, and no new one to be had.)
    vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new DOMException("broken", "UnknownError");
    });
    expect(await unsyncedChangeCount("acctJournal")).toBeNull();
    engine.dispose();
  });

  test("a refused change or a conflict only a journal holds", async () => {
    localStorage.setItem("folevi:sync-journal:acctOnlyJournal:tab", JSON.stringify({ ops: [], closed: true, conflicts: [{ id: "k", documentId: "d", blockId: "a", reason: "content", server: null, client: block("a", "mine") }], errors: [{ opId: "x", code: "invalid_block", documentId: "d", block: block("b", "b") }] }));
    expect(await unsyncedChangeCount("acctOnlyJournal")).toBe(2);
  });
});
