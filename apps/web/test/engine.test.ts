import { afterEach, describe, expect, test, vi } from "vitest";
import { SyncEngine } from "@/lib/sync/engine";
import { activeRouter } from "@/lib/e2ee/router/active";
import { serverGot } from "./e2ee/nothingUnsealed";
import type { SyncOp, WireScope } from "@folevi/editor-schema";

const PERSONAL: WireScope = { kind: "personal" };
import type { ConvexReactClient } from "convex/react";

function fakeClient(respond: (ops: { opId: string; kind: string; block?: { id: string } }[]) => unknown[]) {
  const calls: unknown[] = [];
  const client = {
      mutation: vi.fn(async (_fn: unknown, args: { ops: { opId: string; kind: string }[] }) => {
        calls.push(args);
        // (Standing in for the encryption router, it isn't the server yet.)
        if ((activeRouter() as unknown) !== client) serverGot("sync:push", args);
        return respond(args.ops as never);
      }),
    } as unknown as ConvexReactClient;
  return { calls, client };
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

  test("whenSent(null) doesn't wait for a file stuck anywhere; for a note named, it says it's the file", async () => {
    const { client } = fakeClient((ops) => ops.map((o) => ({ opId: o.opId, status: "applied", revision: 1 })));
    const engine = await SyncEngine.open(client, "acct-sent-file", PERSONAL, "web-dev-1");
    engine.setOnline(true);
    engine.queueUpload("doc-1", "img", "up-1");
    engine.upsertBlock("doc-1", { ...block("img", ""), type: "image" }, ["content", "position"]);
    engine.uploadFailed("up-1", { storageFull: true });
    await engine.whenSent(null, { timeoutMs: 1000 });
    await expect(engine.whenSent(["doc-1"], { timeoutMs: 1000 })).rejects.toMatchObject({ data: { message: expect.stringContaining("storage is full") } });
    expect(engine.storageFull()).toBe(1);
    expect(engine.status()).toBe("error");
    engine.uploadFailed("up-1");
    await expect(engine.whenSent(["doc-1"], { timeoutMs: 300 })).rejects.toMatchObject({ data: { message: expect.stringContaining("still uploading") } });
    expect(engine.storageFull()).toBe(0);
    engine.dispose();
  });

  test("whenSent says so when the last words were refused, or are in question", async () => {
    let answer: (o: { opId: string }) => unknown = (o) => ({ opId: o.opId, status: "rejected", error: { code: "invalid_block", message: "x" } });
    const { client } = fakeClient((ops) => ops.map((o) => answer(o)));
    const engine = await SyncEngine.open(client, "acct-sent-refused", PERSONAL, "web-dev-1");
    engine.setOnline(true);
    engine.upsertBlock("doc-1", block("b1", "refused"), ["content", "position"]);
    await expect(engine.whenSent(["doc-1"])).rejects.toMatchObject({ data: { code: "refused" } });
    // Settled already before asking: the copy would still miss them.
    await expect(engine.whenSent(["doc-1"])).rejects.toMatchObject({ data: { code: "refused" } });
    await engine.whenSent(["doc-1"], { copy: false });
    engine.clearErrors();
    answer = (o) => ({ opId: o.opId, status: "conflict", conflict: { reason: "content", server: { ...block("b1", "theirs"), revision: 2 }, client: null } });
    engine.upsertBlock("doc-1", block("b1", "mine"), ["content"]);
    await expect(engine.whenSent(["doc-1"])).rejects.toMatchObject({ data: { code: "conflict" } });
    engine.dispose();
  });

  test("a move doesn't wait for a file, whatever keeps it here", async () => {
    const { client } = fakeClient((ops) => ops.map((o) => ({ opId: o.opId, status: "applied", revision: 1 })));
    const engine = await SyncEngine.open(client, "acct-move-file", PERSONAL, "web-dev-1");
    engine.setOnline(true);
    engine.queueUpload("doc-1", "img", "up-1");
    engine.upsertBlock("doc-1", { ...block("img", ""), type: "image" }, ["content", "position"]);
    engine.uploadFailed("up-1", { storageFull: true });
    await engine.whenSent(["doc-1"], { timeoutMs: 1000, copy: false });
    engine.dispose();
  });
});

describe("changes to notes that were encrypted when they were written", () => {
  type Say = "seal" | "wait" | "never" | "gone";
  /** What the router says of each op, by note id (null: no router at all). */
  async function setRouter(say: ((op: SyncOp) => Say) | null, client?: unknown) {
    const { setActiveRouter } = await import("@/lib/e2ee/router/active");
    const spaces = { isSealed: (id: string) => id.startsWith("note"), document: (id: string) => (id.startsWith("note") ? { scope: "personal", sealed: true } : null) };
    setActiveRouter(say ? (Object.assign(client as object, { spaces, sealsCreate: () => "personal", sealing: say, placing: () => ({ sealed: false }), placeSeen: () => undefined, placesKnown: () => true, isPlain: () => true }) as never) : null);
  }
  /** An engine with a change to an encrypted note waiting, and a plain one's. `down`: the server can't be reached. */
  async function waiting(account: string, say: ((op: SyncOp) => Say) | null, before?: (engine: SyncEngine) => void) {
    let down = false;
    const { client, calls } = fakeClient((ops) => {
      if (down) throw new Error("network");
      return ops.map((o) => ({ opId: o.opId, status: "applied", revision: 1 }));
    });
    const asked = vi.fn();
    Object.assign(client, { query: asked });
    await setRouter(() => "wait", client);
    const engine = await SyncEngine.open(client, account, PERSONAL, "web-dev-1");
    engine.setOnline(false);
    before?.(engine);
    engine.upsertBlock("note", block("b1", "SECRET"), ["content", "position"]);
    engine.upsertBlock("plain", block("b2", "open words"), ["content", "position"]);
    await engine.persisted();
    await setRouter(say, client);
    const settle = async () => {
      engine.setOnline(true);
      for (let i = 0; i < 3; i++) await engine.flush();
    };
    return { engine, client, calls, asked, settle, sent: () => JSON.stringify(calls), setDown: (v: boolean) => (down = v) };
  }
  const WAITING = "Waiting to unlock your encrypted notes.";
  afterEach(async () => {
    const { setAccountUnencrypted } = await import("@/lib/e2ee/router/active");
    setAccountUnencrypted(false);
    await setRouter(null);
  });

  test("while nothing is certain they wait, with the reason; other notes' go, and nothing is asked", async () => {
    for (const [i, say] of [() => "wait" as const, null].entries()) {
      const w = await waiting(`acct-wait-${i}`, say);
      await w.settle();
      expect(w.sent()).toContain("open words");
      expect(w.sent()).not.toContain("SECRET");
      expect(w.engine.refusedBecause()).toBe(WAITING);
      expect(w.asked).not.toHaveBeenCalled();
      await expect(w.engine.whenSent(["note"])).rejects.toMatchObject({ data: { code: "encrypted" } });
      await w.engine.whenSent(null, { timeoutMs: 1000 });
      w.engine.dispose();
    }
  });

  test("certainly not encrypted any more: refused here with its words, and Retry leaves it and sends the others", async () => {
    const w = await waiting("acct-never", () => "never");
    await w.settle();
    const message = "This note isn't encrypted anymore, so this change wasn't sent. Copy the text to add it again.";
    expect(w.engine.state.errors).toMatchObject([{ code: "unsealed", message, block: { text: [{ text: "SECRET" }] } }]);
    expect(w.engine.state.pending).toEqual([]);
    expect(w.engine.refusedBecause()).toBeNull();
    // The person goes on in the note, which is an ordinary one now.
    await setRouter(null);
    w.engine.upsertBlock("note", block("b3", "written since"), ["content", "position"]);
    w.engine.state = { ...w.engine.state, errors: [...w.engine.state.errors, { opId: "other", code: "forbidden", documentId: "plain", block: block("b4", "to retry") }] };
    expect(w.engine.retryRejected()).toBe(1);
    await w.settle();
    expect(w.sent()).toContain("written since");
    expect(w.sent()).toContain("to retry");
    expect(w.sent()).not.toContain("SECRET");
    expect(w.engine.state.errors.map((e) => e.code)).toEqual(["unsealed"]);
    await w.engine.whenSent(null, { timeoutMs: 1000 });
    w.engine.clearErrors();
    expect(w.engine.status()).toBe("saved");
    w.engine.dispose();
  });

  test("the account has no encryption any more: the same, once the server said so", async () => {
    const { setAccountUnencrypted } = await import("@/lib/e2ee/router/active");
    const w = await waiting("acct-none", null);
    await w.settle();
    expect(w.engine.state.errors).toEqual([]);
    setAccountUnencrypted(true);
    await w.settle();
    expect(w.engine.state.errors).toMatchObject([{ code: "unsealed" }]);
    expect(w.sent()).not.toContain("SECRET");
    w.engine.dispose();
  });

  test("a failed send, a restart and encryption back on: it's as encrypted as before", async () => {
    const w = await waiting("acct-again", () => "seal");
    w.setDown(true);
    w.engine.setOnline(true);
    await w.engine.flush();
    const tries = w.calls.length;
    await w.engine.persisted();
    w.engine.dispose();
    await setRouter(null);
    const { client, calls } = fakeClient((ops) => ops.map((o) => ({ opId: o.opId, status: "applied", revision: 1 })));
    const next = await SyncEngine.open(client, "acct-again", PERSONAL, "web-dev-1");
    expect([next.isSealedNote("note"), next.sealedScope("note"), next.isSealedNote("plain")]).toEqual([true, "personal", false]);
    next.setOnline(true);
    await next.flush();
    await next.flush();
    expect(JSON.stringify(calls)).not.toContain("SECRET");
    expect(tries).toBeGreaterThan(0);
    next.dispose();
  });

  test("the encryption goes away while the send is being got ready: a plain connection never gets the words", async () => {
    const w = await waiting("acct-late", () => "seal");
    w.engine.setOnline(true);
    const sending = w.engine.flush();
    await setRouter(null);
    await sending;
    expect(w.sent()).not.toContain("SECRET");
    w.engine.dispose();
  });

  test("a new note in an unlocked place: sent once, and never said to be waiting", async () => {
    const said: (string | null)[] = [];
    // (Its lines aren't known to the router before it's made.)
    const w = await waiting("acct-new", null, (engine) => {
      engine.subscribe(() => said.push(engine.refusedBecause()));
    });
    said.length = 0;
    await setRouter((op) => (op.kind === "document.create" || op.documentId !== "note-new" ? "seal" : "wait"), w.client);
    w.engine.createDocument({ id: "note-new", parentDocumentId: null, folderId: null, kind: "document", title: "New", icon: "x" });
    w.engine.upsertBlock("note-new", block("n1", "line"), ["content", "position"]);
    await w.settle();
    expect(said.filter(Boolean)).toEqual([]);
    expect(w.calls.flatMap((c) => (c as { ops: { kind: string }[] }).ops).filter((o) => o.kind === "document.create")).toHaveLength(1);
    w.engine.dispose();
  });

  test("a page under one still queued follows it, and one in a folder the outbox holds waits", async () => {
    const w = await waiting("acct-order", null);
    const say = (op: SyncOp): Say => (op.kind === "document.create" && op.document.id === "note-top" ? "seal" : "gone");
    await setRouter(say, w.client);
    w.engine.createDocument({ id: "note-top", parentDocumentId: null, folderId: null, kind: "document", title: "top", icon: "x" });
    w.engine.createDocument({ id: "note-under", parentDocumentId: "note-top", folderId: null, kind: "document", title: "under", icon: "x" });
    w.engine.createDocument({ id: "note-filed", parentDocumentId: null, folderId: "offline-folder", kind: "document", title: "filed", icon: "x" });
    w.engine.setHold((op) => op.kind === "document.create" && op.document.folderId === "offline-folder");
    await w.settle();
    expect(w.sent()).toContain("note-under");
    expect(w.engine.state.errors.filter((e) => e.document)).toEqual([]);
    expect(w.engine.state.pending.map((op) => op.kind === "document.create" && op.document.id)).toEqual(["note-filed"]);
    w.engine.dispose();
  });

  test("an edit to a line the server has: refused, the line is the server's again, and moving it sends none of the words", async () => {
    const w = await waiting("acct-line", () => "never", (engine) => {
      engine.reconcileDocument("note", [{ ...block("b1", "as the server has it"), revision: 4 }, { ...block("b9", "below"), rank: "X", revision: 1 }]);
    });
    await w.settle();
    expect(w.engine.state.errors).toMatchObject([{ code: "unsealed", block: { text: [{ text: "SECRET" }] } }]);
    const line = w.engine.documentBlocks("note").find((b) => b.id === "b1")!;
    expect(line.text).toEqual([{ type: "text", text: "as the server has it" }]);
    expect(w.engine.serverRevision("b1")).toBe(4);
    await setRouter(null);
    w.engine.upsertBlock("note", { ...line, rank: "Z" }, ["position"]);
    await w.settle();
    expect(w.sent()).toContain('"rank":"Z"');
    w.engine.dispose();
  });

  test("other refused changes and open questions of the note are its words too: none is left to be sent by Retry, or after Dismiss", async () => {
    const w = await waiting("acct-others", () => "never", (engine) => {
      engine.reconcileDocument("note", [{ ...block("b1", "one"), revision: 1 }, { ...block("b5", "five"), revision: 1 }, { ...block("b6", "six"), revision: 1 }]);
      engine.upsertBlock("note", block("b5", "SECRET refused before"), ["content"]);
      engine.state = {
        ...engine.state,
        pending: engine.state.pending.filter((op) => op.kind !== "block.upsert" || op.block.id !== "b5"),
        errors: [{ opId: "e", code: "forbidden", documentId: "note", block: block("b5", "SECRET refused before"), revertedTo: null }],
        conflicts: [{ id: "c", documentId: "note", blockId: "b6", reason: "content", server: block("b6", "six"), client: block("b6", "SECRET in question") }],
      };
    });
    await w.settle();
    expect(w.engine.state.errors.map((e) => [e.code, (e.block!.text[0] as { text: string }).text]).sort()).toEqual([["unsealed", "SECRET"], ["unsealed", "SECRET in question"], ["unsealed", "SECRET refused before"]]);
    expect(w.engine.state.conflicts).toEqual([]);
    await setRouter(null);
    w.engine.retryRejected();
    w.engine.clearErrors();
    for (const b of w.engine.documentBlocks("note")) w.engine.upsertBlock("note", { ...b, rank: "Y" }, ["position"]);
    await w.settle();
    expect(w.engine.status()).toBe("saved");
    w.engine.dispose();
  });

  test("Dismiss of a refused change in a note that's still encrypted takes the words with it", async () => {
    const w = await waiting("acct-dismiss", () => "wait", (engine) => {
      engine.reconcileDocument("note", [{ ...block("b5", "five"), revision: 1 }]);
      engine.upsertBlock("note", block("b5", "SECRET too long"), ["content"]);
      engine.state = { ...engine.state, pending: [], errors: [{ opId: "e", code: "forbidden", documentId: "note", block: block("b5", "SECRET too long"), revertedTo: null }] };
    });
    w.engine.state = { ...w.engine.state, pending: [] };
    w.engine.clearErrors();
    expect(w.engine.documentBlocks("note").map((b) => (b.text[0] as { text: string }).text)).toContain("five");
    expect(JSON.stringify(w.engine.documentBlocks("note").filter((b) => b.id === "b5"))).not.toContain("SECRET");
    w.engine.dispose();
  });

  test("deletes and moves have no words in them: they go, a title beside a move doesn't", async () => {
    const w = await waiting("acct-wordless", () => "never", (engine) => {
      engine.reconcileDocument("note", [{ ...block("b7", "seven"), revision: 2 }]);
      engine.deleteBlock("note", "b7");
      engine.updateDocument("note", { title: "SECRET title", folderId: "f" }, 1);
    });
    await w.settle();
    const ops = w.calls.flatMap((c) => (c as { ops: SyncOp[] }).ops).filter((op) => op.kind !== "document.create" && op.documentId === "note");
    expect(ops).toMatchObject([{ kind: "block.delete", blockId: "b7" }, { kind: "document.update", patch: { folderId: "f" } }]);
    expect(w.engine.state.errors.map((e) => e.patch?.title ?? (e.block?.text[0] as { text: string }).text).sort()).toEqual(["SECRET", "SECRET title"]);
    w.engine.dispose();
  });

  test("while the note is being composed in, nothing is taken from under it", async () => {
    const w = await waiting("acct-busy", () => "never");
    let busy = true;
    w.engine.subscribe((e) => {
      if (e.type === "settle" && busy) e.busy = true;
    });
    await w.settle();
    expect(w.engine.state.errors).toEqual([]);
    busy = false;
    await w.settle();
    expect(w.engine.state.errors).toHaveLength(1);
    w.engine.dispose();
  });

  test("a file in a refused note is handed over, and nothing says \"Saving\" after Dismiss", async () => {
    const w = await waiting("acct-file", () => "never", (engine) => {
      engine.queueUpload("note", "img", "up-1");
      engine.upsertBlock("note", { ...block("img", ""), type: "image", text: [] }, ["content", "position"]);
    });
    await w.settle();
    expect(w.engine.refusedUploads()).toMatchObject([{ uploadId: "up-1", message: expect.stringContaining("isn't encrypted anymore") }]);
    w.engine.letGoUpload("up-1");
    w.engine.clearErrors();
    expect(w.engine.status()).toBe("saved");
    w.engine.dispose();
  });

  test("taken out of an encrypted workspace: it says that, and waits until it's sure of it", async () => {
    const { setActiveRouter } = await import("@/lib/e2ee/router/active");
    const w = await waiting("acct-out", () => "never");
    w.engine.state = { ...w.engine.state, sealedNotes: { note: "workspace:W" } };
    await w.settle();
    expect(w.engine.state.errors).toEqual([]);
    w.engine.setWorkspaces(["W"]);
    w.engine.setWorkspaces([]);
    await w.settle();
    expect(w.engine.state.errors).toMatchObject([{ message: "You don't have access to this note anymore, so this change wasn't sent. Copy the text to keep it." }]);
    setActiveRouter(null);
    w.engine.dispose();
  });

  test("a note this device still shows after a restart, before anything here knows it's encrypted: an edit isn't sent as it is", async () => {
    const { setAccountUnencrypted } = await import("@/lib/e2ee/router/active");
    const w = await waiting("acct-shown", () => "seal", (engine) => engine.reconcileDocument("note-read", [{ ...block("r1", "read before"), revision: 1 }]));
    await w.settle();
    await w.engine.persisted();
    w.engine.dispose();
    await setRouter(null);
    const { client, calls } = fakeClient((ops) => ops.map((o) => ({ opId: o.opId, status: "applied", revision: 2 })));
    const next = await SyncEngine.open(client, "acct-shown", PERSONAL, "web-dev-1");
    expect(next.documentBlocks("note-read")).toHaveLength(1);
    next.upsertBlock("note-read", block("r1", "SECRET edit"), ["content"]);
    next.upsertBlock("plain", block("b2", "open words"), ["content"]);
    next.setOnline(true);
    await next.flush();
    expect(JSON.stringify(calls)).toContain("open words");
    expect(next.isSealedNote("note-read")).toBe(true);
    expect(next.state.pending).toHaveLength(1);
    // No encryption any more: that edit is refused, and what's written from then on is an ordinary note's.
    setAccountUnencrypted(true);
    await next.flush();
    expect(next.state.errors).toMatchObject([{ code: "unsealed" }]);
    next.upsertBlock("note-read", block("r2", "written since"), ["content", "position"]);
    await next.flush();
    expect(JSON.stringify(calls)).toContain("written since");
    next.dispose();
  });
});
