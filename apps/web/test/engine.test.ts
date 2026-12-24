import { describe, expect, test, vi } from "vitest";
import { SyncEngine } from "@/lib/sync/engine";
import type { WireScope } from "@folevi/editor-schema";

const PERSONAL: WireScope = { kind: "personal" };
import type { ConvexReactClient } from "convex/react";

function fakeClient(respond: (ops: { opId: string; kind: string; block?: { id: string } }[]) => unknown[]) {
  const calls: unknown[] = [];
  return {
    calls,
    client: {
      mutation: vi.fn(async (_fn: unknown, args: { ops: { opId: string; kind: string }[] }) => {
        calls.push(args);
        return respond(args.ops as never);
      }),
    } as unknown as ConvexReactClient,
  };
}

const block = (id: string, text: string) => ({ id, type: "paragraph", parentId: null, rank: "V", schemaVersion: 1, text: [{ type: "text" as const, text }], props: {} });

describe("web sync engine", () => {
  test("persists the op log to IndexedDB before sending, and survives a restart", async () => {
    const { client } = fakeClient(() => {
      throw new Error("offline");
    });
    const engine = await SyncEngine.open(client, "acct-1", PERSONAL, "web-dev-1");
    engine.setOnline(false);
    engine.upsertBlock("doc-1", block("b1", "offline words"), ["content", "position"]);
    await engine.persisted();
    const reopened = await SyncEngine.open(client, "acct-1", PERSONAL, "web-dev-1");
    expect(reopened.state.pending).toHaveLength(1);
    expect(reopened.documentBlocks("doc-1")[0]!.text[0]).toEqual({ type: "text", text: "offline words" });
  });

  test("flush sends ops in order, applies acknowledgements and reports Saved", async () => {
    const { client, calls } = fakeClient((ops) => ops.map((o) => ({ opId: o.opId, status: "applied", revision: 1, block: { ...block(o.block!.id, "x"), revision: 1 } })));
    const engine = await SyncEngine.open(client, "acct-2", PERSONAL, "web-dev-2");
    engine.setOnline(true);
    engine.upsertBlock("doc-1", block("b1", "x"), ["content", "position"]);
    engine.upsertBlock("doc-1", block("b2", "x"), ["content", "position"]);
    await engine.flush();
    expect(calls).toHaveLength(1);
    expect(engine.status()).toBe("saved");
    expect(engine.serverRevision("b1")).toBe(1);
  });

  test("block edits wait 2.5 s alone, but go out within half a second when someone else is in the note", async () => {
    const { client, calls } = fakeClient((ops) => ops.map((o) => ({ opId: o.opId, status: "applied", revision: 1, block: { ...block(o.block!.id, "x"), revision: 1 } })));
    const engine = await SyncEngine.open(client, "acct-shared", PERSONAL, "web-dev-shared");
    engine.setOnline(true);
    await new Promise((r) => setTimeout(r, 50)); // let opening's own flush settle
    vi.useFakeTimers();
    try {
      engine.upsertBlock("doc-1", block("b1", "alone"), ["content", "position"]);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(calls).toHaveLength(0);
      // Someone opens the note: what's waiting goes now, on the short delay.
      engine.setShared("doc-1", true);
      await vi.advanceTimersByTimeAsync(500);
      expect(calls).toHaveLength(1);
      engine.upsertBlock("doc-1", block("b1", "together"), ["content"]);
      await vi.advanceTimersByTimeAsync(500);
      expect(calls).toHaveLength(2);
      // Alone again: back to batching.
      engine.setShared("doc-1", false);
      engine.upsertBlock("doc-1", block("b1", "alone again"), ["content"]);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(calls).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(calls).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  test("an unauthenticated batch keeps every op and waits for re-auth", async () => {
    const { ConvexError } = await import("convex/values");
    const { client } = fakeClient(() => {
      throw new ConvexError({ code: "unauthenticated" });
    });
    const engine = await SyncEngine.open(client, "acct-3", PERSONAL, "web-dev-3");
    engine.setOnline(true);
    engine.upsertBlock("doc-1", block("b1", "x"), ["content", "position"]);
    await engine.flush();
    expect(engine.state.pending).toHaveLength(1);
    expect(engine.status()).toBe("error");
  });

  test("whenSent waits for these notes' last changes, not for a file still uploading elsewhere, and refuses offline", async () => {
    const { client, calls } = fakeClient((ops) => ops.map((o) => ({ opId: o.opId, status: "applied", revision: 1 })));
    const engine = await SyncEngine.open(client, "acct-when-sent", PERSONAL, "web-dev-1");
    engine.setOnline(true);
    await engine.whenSent(["doc-1"]);
    engine.queueUpload("doc-2", "img", "up-1");
    engine.upsertBlock("doc-2", { ...block("img", ""), type: "image" }, ["content", "position"]);
    engine.upsertBlock("doc-1", block("b1", "the last words"), ["content", "position"]);
    await engine.whenSent(["doc-1"]);
    expect(calls.flatMap((c) => (c as { ops: { block: { id: string } }[] }).ops.map((o) => o.block.id))).toEqual(["b1"]);
    expect(engine.hasLocalWork("doc-1")).toBe(false);
    engine.setOnline(false);
    engine.upsertBlock("doc-1", block("b1", "offline"), ["content"]);
    await expect(engine.whenSent(["doc-1"])).rejects.toThrow("offline");
    engine.dispose();
  });
});
