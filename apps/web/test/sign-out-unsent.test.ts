// Signing out and what this device holds that the server doesn't: kept when the person didn't ask to leave (or signs
// in again right away), counted before they choose, and gone for good once they chose to delete it.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ConvexReactClient } from "convex/react";
import type { WireBlock, WireScope } from "@folevi/editor-schema";

vi.mock("@/lib/auth/client", () => ({ authClient: { getSession: async () => ({ data: null }), signOut: async () => undefined } }));
vi.mock("@/lib/nativeDevice", () => ({ forgetThisDevice: async () => undefined }));

const { SyncEngine } = await import("@/lib/sync/engine");
const { clearAllLocalData, localDb } = await import("@/lib/sync/db");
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
    (await localDb("acctJournal")).close();
    expect(await unsyncedChangeCount("acctJournal")).toBeNull();
    engine.dispose();
  });
});
