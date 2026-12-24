import { describe, expect, test, vi } from "vitest";
import { SyncEngine } from "@/lib/sync/engine";
import type { WireScope } from "@folevi/editor-schema";

const PERSONAL: WireScope = { kind: "personal" };
import type { ConvexReactClient } from "convex/react";
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";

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

  test("which notes are encrypted is kept with their changes, for a device that has forgotten", async () => {
    const { setActiveRouter } = await import("@/lib/e2ee/router/active");
    setActiveRouter({ spaces: { isSealed: (id: string) => id === "locked" }, sealsCreate: (op: { document: { folderId: string | null } }) => op.document.folderId === "locked-folder" } as never);
    const { client, calls } = fakeClient((ops) => ops.map((o) => ({ opId: o.opId, status: "applied", revision: 1 })));
    const engine = await SyncEngine.open(client, "acct-sealed", PERSONAL, "web-dev-1");
    engine.setOnline(false);
    engine.batch(() => engine.upsertBlock("locked", block("b1", "secret"), ["content", "position"]));
    engine.upsertBlock("plain", block("b2", "plain"), ["content", "position"]);
    engine.createDocument({ id: "new", parentDocumentId: null, folderId: "locked-folder", kind: "document", title: "T", icon: "x" });
    await engine.persisted();
    engine.dispose();
    setActiveRouter(null);
    const next = await SyncEngine.open(client, "acct-sealed", PERSONAL, "web-dev-1");
    expect(["locked", "plain", "new"].map((id) => next.isSealedNote(id))).toEqual([true, false, true]);
    // With nothing here to seal them, they wait; the plain note's change goes.
    next.setOnline(true);
    await next.flush();
    expect(JSON.stringify(calls)).toContain("plain");
    expect(JSON.stringify(calls)).not.toContain("secret");
    expect(next.state.pending).toHaveLength(2);
    next.dispose();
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

describe("changes to notes known to be encrypted, with nothing here to seal them", () => {
  /** An engine with one such change waiting (and a plain one), and a server that says what `ask` does about the note. */
  async function waiting(account: string, ask: (name: string, args: Record<string, unknown>) => unknown, create?: Record<string, unknown>, down: () => boolean = () => false) {
    const { setActiveRouter } = await import("@/lib/e2ee/router/active");
    const { client, calls } = fakeClient((ops) => {
      if (down()) throw new Error("network");
      return ops.map((o) => ({ opId: o.opId, status: "applied", revision: 1 }));
    });
    const asked: string[] = [];
    Object.assign(client, {
      query: vi.fn(async (ref: never, args: Record<string, unknown>) => {
        asked.push(getFunctionName(ref));
        return ask(getFunctionName(ref), args);
      }),
    });
    setActiveRouter({ spaces: { isSealed: () => true }, sealsCreate: () => true, holdsOp: () => true, inner: client } as never);
    const engine = await SyncEngine.open(client, account, PERSONAL, "web-dev-1");
    engine.setOnline(false);
    if (create) engine.createDocument({ id: "note", parentDocumentId: null, folderId: null, kind: "document", title: "secret title", icon: "x", ...create } as never);
    engine.upsertBlock("note", block("b1", "secret"), ["content", "position"]);
    await engine.persisted();
    setActiveRouter(null);
    engine.setOnline(true);
    const sent = () => JSON.stringify(calls);
    const settle = async () => {
      await engine.flush();
      await new Promise((r) => setTimeout(r, 30));
      await engine.flush();
    };
    return { engine, sent, settle, asked, client, calls };
  }
  const gone = () => {
    throw new ConvexError({ code: "not_found", message: "Document not found." });
  };

  test("the server says it isn't encrypted any more: it goes", async () => {
    const w = await waiting("acct-unsealed", () => null);
    await w.settle();
    expect(w.asked).toEqual(["e2ee/pull:document"]);
    expect(w.sent()).toContain("secret");
    expect(w.engine.status()).toBe("saved");
    w.engine.dispose();
  });

  test("still encrypted, or no answer: it's never sent, and the wait has a reason", async () => {
    for (const [i, ask] of [() => ({ document: { id: "note" } }), () => Promise.reject(new Error("network")), () => undefined, () => Promise.reject(new ConvexError({ code: "unauthenticated", message: "Sign in." }))].entries()) {
      const w = await waiting(`acct-still-${i}`, ask);
      await w.settle();
      expect(w.sent()).not.toContain("secret");
      expect(w.engine.state.pending).toHaveLength(1);
      expect(w.engine.refusedBecause()).toBe("Waiting to unlock your encrypted notes.");
      await expect(w.engine.whenSent(["note"])).rejects.toMatchObject({ data: { code: "encrypted" } });
      await w.engine.whenSent(null, { timeoutMs: 1000 });
      w.engine.dispose();
    }
  });

  test("gone from the server: refused here with its words, and Retry asks again", async () => {
    let answer: () => unknown = gone;
    const w = await waiting("acct-gone", () => answer());
    await w.settle();
    expect(w.sent()).not.toContain("secret");
    expect(w.engine.state.errors).toMatchObject([{ code: "not_found", block: { id: "b1" } }]);
    answer = () => null;
    w.engine.retryRejected();
    await w.settle();
    expect(w.sent()).toContain("secret");
    expect(w.engine.state.errors).toEqual([]);
    w.engine.dispose();
  });

  test("a new note: only where its place surely has no encryption, with its folder there and open", async () => {
    const place = (active: boolean, folders: object[]) => (name: string) => (name === "e2ee/spaces:get" ? { active, level: "standard", lockedCount: active ? 1 : 0 } : name === "organization:index" ? { folders, tags: [] } : gone());
    const folder = { id: "f", parentFolderId: "top" };
    const cases: [string, (name: string) => unknown, Record<string, unknown>, "sent" | "waits" | "refused"][] = [
      ["off", place(false, []), {}, "sent"],
      ["open-folder", place(true, [folder, { id: "top", parentFolderId: null }]), { folderId: "f" }, "sent"],
      ["locked-above", place(true, [folder, { id: "top", parentFolderId: null, locked: true }]), { folderId: "f" }, "waits"],
      ["lost-folder", place(false, []), { folderId: "f" }, "refused"],
      ["full", (name) => (name === "e2ee/spaces:get" ? { active: true, level: "full", lockedCount: 0 } : gone()), {}, "waits"],
      ["left", gone, { scope: { kind: "workspace", workspaceId: "w" } }, "refused"],
      ["lost-parent", gone, { parentDocumentId: "parent" }, "refused"],
    ];
    for (const [name, ask, over, what] of cases) {
      const w = await waiting(`acct-place-${name}`, ask, over);
      await w.settle();
      expect([name, w.sent().includes("secret"), w.engine.state.errors.length > 0, w.engine.state.pending.length > 0]).toEqual([name, what === "sent", what === "refused", what === "waits"]);
      w.engine.dispose();
    }
  });

  describe("an answer that it isn't encrypted", () => {
    /** Asked and answered "open", with the send that follows still to come (and every later one driven by hand). */
    async function answered(account: string, down: () => boolean = () => false) {
      let answer: unknown = null;
      const w = await waiting(account, () => answer, undefined, down);
      vi.spyOn(w.engine, "scheduleFlush").mockImplementation(() => undefined);
      clearTimeout((w.engine as unknown as { retryTimer: ReturnType<typeof setTimeout> }).retryTimer);
      await w.engine.flush();
      await vi.waitFor(() => expect(w.engine.knownOpen("note")).toBe(true));
      answer = { document: { id: "note" } }; // Encrypted again, elsewhere.
      const again = async () => {
        for (let i = 0; i < 3; i++) {
          await w.engine.flush();
          await new Promise((r) => setTimeout(r, 10));
        }
      };
      return { ...w, again };
    }

    test("covers one send: when that fails, it's asked about again before the next", async () => {
      let down = true;
      const w = await answered("acct-once", () => down);
      await w.engine.flush();
      expect(w.calls).toHaveLength(1);
      expect(w.engine.isSealedNote("note")).toBe(true);
      down = false;
      w.engine.setOnline(false);
      w.engine.setOnline(true);
      await w.again();
      expect(w.calls).toHaveLength(1);
      expect(w.asked).toHaveLength(2);
      w.engine.dispose();
    });

    test("is dropped on going offline", async () => {
      const w = await answered("acct-off");
      w.engine.setOnline(false);
      w.engine.setOnline(true);
      await w.again();
      expect(w.calls).toEqual([]);
      w.engine.dispose();
    });

    test("is dropped when the list of encrypted places changes, also while the send is being got ready", async () => {
      const { setActiveRouter } = await import("@/lib/e2ee/router/active");
      for (const late of [false, true]) {
        const w = await answered(`acct-list-${late}`);
        let changed: () => void = () => undefined;
        setActiveRouter({ spaces: { isSealed: () => false, subscribe: (cb: () => void) => ((changed = cb), () => undefined) }, holdsOp: () => !w.engine.knownOpen("note"), inner: w.client } as never);
        if (late) {
          // (The router coming up is a change itself: answered once more.)
          (w.client as unknown as { query: unknown }).query = async () => null;
          await w.engine.flush();
          await vi.waitFor(() => expect(w.engine.knownOpen("note")).toBe(true));
          const saving = w.engine.flush();
          changed();
          (w.client as unknown as { query: unknown }).query = async () => ({ document: { id: "note" } });
          await saving;
        } else changed();
        expect(w.engine.knownOpen("note")).toBe(false);
        await w.again();
        expect(w.calls).toEqual([]);
        w.engine.dispose();
        setActiveRouter(null);
      }
    });

    test("doesn't outlive a restart", async () => {
      const w = await answered("acct-restart", () => true);
      await w.engine.flush();
      await w.engine.persisted();
      w.engine.dispose();
      const { client, calls } = fakeClient((ops) => ops.map((o) => ({ opId: o.opId, status: "applied", revision: 1 })));
      const next = await SyncEngine.open(client, "acct-restart", PERSONAL, "web-dev-1");
      expect(next.isSealedNote("note")).toBe(true);
      next.setOnline(true);
      await next.flush();
      expect(calls).toEqual([]);
      next.dispose();
    });
  });

  test("a page under one still queued, or in a folder the outbox still holds, isn't asked about yet", async () => {
    const w = await waiting("acct-order", (name) => (name === "e2ee/spaces:get" ? { active: true, level: "full" } : gone()), { id: "parent" });
    const { setActiveRouter } = await import("@/lib/e2ee/router/active");
    w.engine.setOnline(false);
    setActiveRouter({ spaces: { isSealed: () => true }, sealsCreate: () => true, holdsOp: () => true, inner: w.client } as never);
    w.engine.createDocument({ id: "child", parentDocumentId: "parent", folderId: null, kind: "document", title: "child", icon: "x" });
    w.engine.createDocument({ id: "filed", parentDocumentId: null, folderId: "offline-folder", kind: "document", title: "filed", icon: "x" });
    setActiveRouter(null);
    w.engine.setHold((op) => op.kind === "document.create" && op.document.folderId === "offline-folder");
    w.engine.setOnline(true);
    await w.settle();
    expect(w.engine.state.errors.filter((e) => e.document)).toEqual([]);
    expect(w.engine.state.pending.flatMap((op) => (op.kind === "document.create" ? [op.document.id] : []))).toEqual(["parent", "child", "filed"]);
    w.engine.dispose();
  });

  test("it's asked less and less often, and at once when the network returns or on Retry", async () => {
    const w = await waiting("acct-often", () => ({ document: { id: "note" } }));
    vi.spyOn(w.engine, "scheduleFlush").mockImplementation(() => undefined);
    let now = Date.now();
    const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
    const tick = async () => {
      await w.engine.flush();
      await new Promise((r) => setTimeout(r, 0));
    };
    await tick();
    for (let minute = 0; minute < 24 * 60; minute++) {
      now += 60_000;
      await tick();
    }
    expect(w.asked.length).toBeLessThan(110);
    expect(w.asked.length).toBeGreaterThan(85);
    const before = w.asked.length;
    w.engine.setOnline(false);
    w.engine.setOnline(true);
    await tick();
    expect(w.asked).toHaveLength(before + 1);
    w.engine.retryRejected();
    await tick();
    expect(w.asked).toHaveLength(before + 2);
    clock.mockRestore();
    w.engine.dispose();
  });

  test("a question that's never answered is given up, and asked again", async () => {
    const w = await waiting("acct-silent", () => new Promise(() => undefined));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      void w.engine.flush();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(w.asked).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(40_000);
      expect(w.asked.length).toBeGreaterThan(1);
      expect(w.sent()).not.toContain("secret");
    } finally {
      vi.useRealTimers();
      w.engine.dispose();
    }
  });
});
