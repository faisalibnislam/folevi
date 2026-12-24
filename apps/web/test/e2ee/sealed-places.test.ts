// Which notes, folders and tables are encrypted, as this device comes to know it: after encryption is turned off, after a
// restart while locked, after an update, and with one place locked beside ordinary ones. The engine, the router and the
// outbox are the real ones; the fake server fails any test where readable words for something encrypted reach it.
import { afterEach, describe, expect, test } from "vitest";
import { ulid, type SyncOp, type SyncState, type WireBlock, type WireScope } from "@folevi/editor-schema";
import { setAccountUnencrypted, setActiveRouter } from "@/lib/e2ee/router/active";
import { E2eeRouterClient } from "@/lib/e2ee/router/client";
import { localDb } from "@/lib/sync/db";
import { SyncEngine } from "@/lib/sync/engine";
import { Outbox, type OutboxArgs, type OutboxName } from "@/lib/sync/outbox";
import { outboxSealing } from "@/lib/sync/outboxSealing";
import { api } from "@/lib/convex/api";
import { FakeConvex, FakeKeyRing, FakeSession, testProfile, until } from "./routerFakes";

const PERSONAL: WireScope = { kind: "personal" };
const WORK: WireScope = { kind: "workspace", workspaceId: "W" };
const para = (id: string, t: string, rank = "V"): WireBlock => ({ id, type: "paragraph", parentId: null, rank, schemaVersion: 1, text: [{ type: "text", text: t }], props: {} });
const said = (b: WireBlock | undefined) => (b?.text as { text: string }[] | undefined)?.map((t) => t.text).join("");
let opened: { dispose(): unknown }[] = [];

async function world(account: string, scope: WireScope, level: "standard" | "full", lockedCount = 0) {
  const profile = await testProfile();
  const fake = new FakeConvex(profile);
  const scopeId = scope.kind === "personal" ? `personal:${profile.id}` : "workspace:W";
  fake.encrypt(scope, scopeId, level, lockedCount);
  const keyring = new FakeKeyRing([{ scope, scopeId }]);
  /** The app starting: a new router, locked or not, and the engine and outbox as they were stored. */
  const start = async (lock: "locked" | "unlocked") => {
    const session = new FakeSession(lock);
    const router = new E2eeRouterClient(fake.client as never, { session, keyring, persist: () => false, locks: null });
    const engine = await SyncEngine.open(router as never, account, PERSONAL, "web-test-device-01", []);
    engine.setWorkspaces(["W"]);
    router.setEngine(engine);
    router.setScope(PERSONAL);
    await router.ready();
    setActiveRouter(router);
    const outbox = await Outbox.open(router as never, account);
    outbox.setSealing(outboxSealing(router as never, () => new Set(["W"])));
    const offs = [router.onRoutesChanged(() => engine.scheduleFlush(0)), router.replicas.subscribe(() => engine.scheduleFlush(0))];
    let closed = false;
    const close = async () => {
      if (closed) return;
      closed = true;
      for (const off of offs) off();
      await engine.persisted();
      await outbox.persisted();
      engine.dispose();
      outbox.dispose();
      setActiveRouter(null);
      await router.dispose();
    };
    opened.push({ dispose: close });
    engine.setOnline(true);
    outbox.setOnline(true);
    /** The note's view: its lines as the server has them, opened when this device can. */
    const show = async (id: string) => engine.reconcileDocument(id, ((await router.query(api.blocks.list, { documentId: id })) as { blocks: WireBlock[] }).blocks);
    const settle = async () => {
      for (let i = 0; i < 4; i++) {
        await engine.flush();
        await outbox.flush();
        await new Promise((r) => setTimeout(r, 5));
      }
    };
    return { router, session, engine, outbox, show, settle, close };
  };
  const pushed = () => fake.log.filter((l) => l.name === "sync:push").flatMap((l) => l.args.ops as SyncOp[]);
  return { fake, start, pushed };
}

/** A note on the server, encrypted, with one line. */
async function encryptedNote(w: Awaited<ReturnType<typeof world>>, id: string, scope: WireScope) {
  const s = await w.start("unlocked");
  await until(() => s.router.status(scope).state === "ready");
  s.engine.createDocument({ id, parentDocumentId: null, folderId: null, kind: "document", title: "a title", icon: "x", scope } as never);
  s.engine.upsertBlock(id, para(`${id}-1`, "written encrypted"), ["content", "position"]);
  await until(() => s.engine.pendingCount() === 0);
  await s.show(id);
  expect(said(s.engine.documentBlocks(id)[0])).toBe("written encrypted");
  return s;
}

/** The server has the note readable now (encryption was turned off, elsewhere). */
function turnOff(fake: FakeConvex, id: string) {
  const d = fake.docs.get(id)!;
  delete d.sealed;
  d.plain = { title: "a title", icon: "x" } as never;
  for (const row of fake.blocks.values()) if (row.documentId === id) Object.assign(row, { block: para(`${id}-1`, "written encrypted"), revision: row.revision + 1 });
  fake.setSpaces([]);
}

/** Personal is a Standard place with a locked note in it. */
function onlyLocked(fake: FakeConvex) {
  fake.setSpaces([{ ...fake.spaces[0]!, level: "standard", state: "off", lockedCount: 1 }]);
}

/** The state as an earlier build stored it: nothing in it says which notes were encrypted. */
async function asEarlierBuild(account: string, change?: (s: SyncState) => void) {
  const db = await localDb(account);
  const [key] = await db.getAllKeys("syncState");
  const s = (await db.get("syncState", key!)) as SyncState & Record<string, unknown>;
  for (const k of ["sealedNotes", "sealedKept", "marked", "unsure", "placed"]) delete s[k];
  change?.(s);
  await db.put("syncState", s, key!);
}

afterEach(async () => {
  for (const o of opened) await o.dispose();
  opened = [];
  setActiveRouter(null);
  setAccountUnencrypted(false);
});

describe("encryption was turned off", () => {
  test("the note is an ordinary one once its lines come readable: the first edit is sent, not refused", async () => {
    const w = await world("sp-off", PERSONAL, "full");
    await (await encryptedNote(w, "NOTE", PERSONAL)).close();
    turnOff(w.fake, "NOTE");
    const s = await w.start("unlocked");
    expect(s.engine.sealedHere("NOTE")).toBe("personal");
    await s.show("NOTE");
    s.engine.upsertBlock("NOTE", para("NOTE-1", "the first edit"), ["content"]);
    await s.settle();
    expect(s.engine.state.errors).toEqual([]);
    expect(JSON.stringify(w.pushed())).toContain("the first edit");
    expect(s.engine.sealedHere("NOTE")).toBeUndefined();
  });

  test("the same without a router; lines this device had saved don't say so", async () => {
    const w = await world("sp-off-raw", PERSONAL, "full");
    await (await encryptedNote(w, "NOTE", PERSONAL)).close();
    turnOff(w.fake, "NOTE");
    setAccountUnencrypted(true);
    const engine = await SyncEngine.open(w.fake.client as never, "sp-off-raw", PERSONAL, "web-test-device-01");
    opened.push(engine);
    const rows = [{ ...para("NOTE-1", "written encrypted"), revision: 2 }];
    engine.reconcileDocument("NOTE", rows, { saved: true });
    expect(engine.sealedHere("NOTE")).toBe("personal");
    engine.reconcileDocument("NOTE", rows);
    engine.upsertBlock("NOTE", para("NOTE-1", "the first edit"), ["content"]);
    engine.setOnline(true);
    await engine.flush();
    expect(engine.state.errors).toEqual([]);
    expect(JSON.stringify(w.pushed())).toContain("the first edit");
  });

  test("only what was written while it was encrypted is refused, also when the note opens before that", async () => {
    const w = await world("sp-off-waiting", PERSONAL, "full");
    await (await encryptedNote(w, "NOTE", PERSONAL)).close();
    const locked = await w.start("locked");
    locked.engine.upsertBlock("NOTE", para("NOTE-2", "SECRET while encrypted", "X"), ["content", "position"]);
    await locked.settle();
    expect(locked.engine.state.pending).toHaveLength(1);
    await locked.close();
    turnOff(w.fake, "NOTE");
    const s = await w.start("unlocked");
    await s.show("NOTE");
    await s.settle();
    expect(s.engine.state.errors).toMatchObject([{ code: "unsealed", block: { id: "NOTE-2" } }]);
    s.engine.upsertBlock("NOTE", para("NOTE-1", "written since"), ["content"]);
    await s.settle();
    expect(s.engine.state.errors).toHaveLength(1);
    expect(JSON.stringify(w.pushed())).toContain("written since");
  });
});

describe("a locked note in a Standard place, after a restart while locked", () => {
  test("its lines come sealed: the readable ones go, an edit waits, and unlocked it goes sealed", async () => {
    const w = await world("sp-locked", PERSONAL, "full");
    await (await encryptedNote(w, "NOTE", PERSONAL)).close();
    onlyLocked(w.fake);
    // (Saved by this build, which saw nothing that said it's encrypted: locked on another device since, say.)
    await asEarlierBuild("sp-locked", (s) => Object.assign(s, { marked: true }));
    const s = await w.start("locked");
    expect(said(s.engine.documentBlocks("NOTE")[0])).toBe("written encrypted");
    await s.show("NOTE");
    expect(JSON.stringify(s.engine.documentBlocks("NOTE"))).not.toContain("written encrypted");
    s.engine.upsertBlock("NOTE", para("NOTE-2", "an edit", "X"), ["content", "position"]);
    await s.settle();
    expect(s.engine.state.pending).toHaveLength(1);
    s.session.set("unlocked");
    await until(() => s.router.status(PERSONAL).state === "ready");
    await until(() => s.engine.pendingCount() === 0);
    await s.show("NOTE");
    expect(s.engine.documentBlocks("NOTE").map(said).sort()).toEqual(["an edit", "written encrypted"]);
  });

  test("a line with something waiting is kept, and that waits", async () => {
    const w = await world("sp-keeps", PERSONAL, "full");
    await (await encryptedNote(w, "NOTE", PERSONAL)).close();
    onlyLocked(w.fake);
    await asEarlierBuild("sp-keeps", (s) => Object.assign(s, { marked: true }));
    const s = await w.start("locked");
    s.engine.upsertBlock("NOTE", para("NOTE-1", "typed over it"), ["content"]);
    await s.show("NOTE");
    await s.settle();
    expect(said(s.engine.documentBlocks("NOTE")[0])).toBe("typed over it");
    expect(s.engine.state.pending).toHaveLength(1);
  });
});

describe("the first start after the update, of an account with encryption", () => {
  const waiting = (documentId: string, b: WireBlock): SyncOp => ({ opId: ulid(), kind: "block.upsert", documentId, block: b, baseRevision: null, fields: ["content", "position"] }) as never;
  const here = (documentId: string, b: WireBlock) => ({ documentId, block: b, serverRevision: null, deleted: false });

  test("saved lines that nothing says are ordinary go; what waits is kept, and held until its note is known", async () => {
    const w = await world("sp-update", PERSONAL, "full");
    await (await encryptedNote(w, "NOTE", PERSONAL)).close();
    onlyLocked(w.fake);
    w.fake.docs.set("PLAIN", { ...w.fake.docs.get("NOTE")!, id: "PLAIN", sealed: undefined, plain: { title: "p", icon: "x" } } as never);
    w.fake.blocks.set("PLAIN/P-0", { documentId: "PLAIN", block: para("P-0", "already there"), revision: 1, seq: 1, deleted: false } as never);
    const [a, b] = [para("NOTE-2", "waiting in the locked one", "X"), para("P-1", "waiting in the plain one", "X")];
    await asEarlierBuild("sp-update", (s) => {
      s.pending = [waiting("NOTE", a), waiting("PLAIN", b)];
      s.blocks = { ...s.blocks, "NOTE-2": here("NOTE", a), "P-1": here("PLAIN", b) };
    });
    // (Neither note is open yet: no answer about them on this device.)
    w.fake.extra.set("documents:get", () => undefined);
    const s = await w.start("locked");
    await s.settle();
    expect(s.engine.documentBlocks("NOTE").map(said)).toEqual(["waiting in the locked one"]);
    expect(s.engine.state.pending).toHaveLength(2);
    await s.show("PLAIN");
    await s.settle();
    expect(JSON.stringify(w.pushed())).toContain("waiting in the plain one");
    await s.show("NOTE");
    await s.settle();
    expect(s.engine.state.pending).toHaveLength(1);
    expect(s.engine.state.errors).toEqual([]);
  });

  test("a comment on such a note, its refused change sent again, and its file wait as well", async () => {
    const w = await world("sp-update-more", PERSONAL, "full");
    await (await encryptedNote(w, "NOTE", PERSONAL)).close();
    onlyLocked(w.fake);
    await asEarlierBuild("sp-update-more", (s) => {
      s.blocks = {};
      s.errors = [{ opId: "e", code: "forbidden", documentId: "NOTE", block: para("NOTE-2", "refused before", "X"), revertedTo: null }];
    });
    w.fake.extra.set("documents:get", () => undefined);
    const s = await w.start("locked");
    void s.outbox.enqueue("comments.create", { documentId: "NOTE", body: [{ type: "text", text: "a comment" }], threadId: "T", commentId: "C" } as never, { keys: ["thread:T"], label: "c" }).result.catch(() => undefined);
    s.engine.retryRejected();
    await s.settle();
    expect(s.engine.state.pending).toHaveLength(1);
    expect(s.outbox.entries).toHaveLength(1);
    expect(s.engine.isUndecided("NOTE")).toBe(true);
    // The note opens: it is encrypted, and all of it still waits.
    await s.show("NOTE");
    await s.settle();
    expect([s.engine.isUndecided("NOTE"), s.engine.isSealedNote("NOTE")]).toEqual([false, true]);
    expect(s.outbox.entries).toHaveLength(1);
  });

  test("an account with no encryption keeps its lines, and sends what waits", async () => {
    const w = await world("sp-update-plain", PERSONAL, "full");
    await (await encryptedNote(w, "NOTE", PERSONAL)).close();
    turnOff(w.fake, "NOTE");
    await asEarlierBuild("sp-update-plain", (s) => {
      s.pending = [waiting("NOTE", para("NOTE-2", "an ordinary change", "X"))];
    });
    const engine = await SyncEngine.open(w.fake.client as never, "sp-update-plain", PERSONAL, "web-test-device-01");
    opened.push(engine);
    engine.setOnline(true);
    await engine.flush();
    expect(engine.state.pending).toHaveLength(1);
    expect(engine.refusedBecause()).toBeNull();
    setAccountUnencrypted(true);
    await engine.flush();
    expect(engine.documentBlocks("NOTE").map(said)).toContain("written encrypted");
    expect(JSON.stringify(w.pushed())).toContain("an ordinary change");
  });
});

describe("one place locked, beside an ordinary one", () => {
  const queue = <N extends OutboxName>(o: Outbox, name: N, args: OutboxArgs<N>, key: string) => void o.enqueue(name, args, { keys: [key], label: name }).result.catch(() => undefined);
  const note = (id: string, title: string, scope: WireScope) => ({ id, parentDocumentId: null, folderId: null, kind: "document", title, icon: "x", scope }) as never;

  test("a new note, folder, folder name and table value in the ordinary place go; those of the locked one wait", async () => {
    const w = await world("sp-beside", WORK, "full");
    w.fake.extra.set("organization:sidebar", (a) => ({ folders: (a.scope as WireScope).kind === "personal" ? [{ id: "F1", name: "Trips" }] : [{ id: "F9", name: "", sealedName: { c: "x", k: 1 } }], tags: [] }));
    w.fake.extra.set("collections:get", (a) => (a.collectionId === "COL" ? { id: "COL", workspaceId: null, isMember: true, hostDocumentId: "HOST" } : null));
    for (const name of ["organization:renameFolder", "collections:setValue"]) w.fake.extra.set(name, () => null);
    const s = await w.start("locked");
    s.engine.createDocument(note("NEW", "ordinary note", PERSONAL));
    s.engine.upsertBlock("NEW", para("N-1", "ordinary words"), ["content", "position"]);
    s.engine.createDocument(note("SEALED", "locked note", WORK));
    s.engine.upsertBlock("SEALED", para("S-1", "locked words"), ["content", "position"]);
    queue(s.outbox, "organization.createFolder", { scope: PERSONAL, id: "F2", name: "New one" } as never, "folder:F2");
    queue(s.outbox, "organization.renameFolder", { folderId: "F1", name: "Travels" } as never, "folder:F1");
    queue(s.outbox, "collections.setValue", { collectionId: "COL", rowDocumentId: "R", propertyId: "P", value: "a value" } as never, "collection:COL");
    queue(s.outbox, "organization.createFolder", { scope: WORK, id: "F8", name: "locked" } as never, "folder:F8");
    queue(s.outbox, "organization.renameFolder", { folderId: "F9", name: "locked too" } as never, "folder:F9");
    await s.settle();
    const got = JSON.stringify(w.fake.log);
    for (const words of ["ordinary note", "ordinary words", "New one", "Travels", "a value"]) expect(got).toContain(words);
    expect(s.engine.state.pending.map((op) => (op.kind === "document.create" ? op.document.id : op.documentId))).toEqual(["SEALED", "SEALED"]);
    expect(s.outbox.entries.map((e) => (e.args as { folderId?: string }).folderId ?? (e.args as { id?: string }).id)).toEqual(["F8", "F9"]);
    // Going on in the ordinary note, whose first changes have landed.
    s.engine.upsertBlock("NEW", para("N-1", "and more of them"), ["content"]);
    await s.settle();
    expect(JSON.stringify(w.fake.log)).toContain("and more of them");
  });

  test("after a restart too, and a change to a note nothing is known of holds only itself", async () => {
    const w = await world("sp-beside-restart", WORK, "full");
    const s = await w.start("locked");
    s.engine.setOnline(false);
    s.engine.createDocument(note("NEW", "ordinary note", PERSONAL));
    s.engine.upsertBlock("NEW", para("N-1", "ordinary words"), ["content", "position"]);
    s.engine.upsertBlock("UNKNOWN", para("U-1", "whose is this"), ["content", "position"]);
    await s.close();
    const next = await w.start("locked");
    await next.settle();
    expect(JSON.stringify(w.pushed())).toContain("ordinary words");
    expect(next.engine.state.pending).toMatchObject([{ documentId: "UNKNOWN" }]);
    expect(next.engine.refusedBecause()).toBe("Waiting to unlock your encrypted notes.");
  });

  test("a page made under an encrypted note that's only remembered is an encrypted note's", async () => {
    const w = await world("sp-under", PERSONAL, "full");
    await (await encryptedNote(w, "NOTE", PERSONAL)).close();
    onlyLocked(w.fake);
    const s = await w.start("locked");
    s.engine.createDocument({ id: "SUB", parentDocumentId: "NOTE", folderId: null, kind: "document", title: "a page in it", icon: "x" } as never);
    await s.settle();
    expect(s.engine.state.pending).toHaveLength(1);
    expect(s.engine.isSealedNote("SUB")).toBe(true);
  });
});
