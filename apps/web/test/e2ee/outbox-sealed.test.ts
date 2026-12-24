// What waits in the outbox and has words in it (comments, folder names, tables), written in an encrypted note or place: sealed
// when it's sent, or not sent, whatever this device has forgotten since. The fake server fails any test where it isn't.
import { afterEach, describe, expect, test, vi } from "vitest";
import { sync, ulid, type SyncOp, type WireScope } from "@folevi/editor-schema";
import { setAccountUnencrypted, setActiveRouter } from "@/lib/e2ee/router/active";
import { E2eeRouterClient } from "@/lib/e2ee/router/client";
import { localDb, OUTBOX_PREFIX } from "@/lib/sync/db";
import { Outbox, type OutboxArgs, type OutboxName } from "@/lib/sync/outbox";
import { outboxSealing } from "@/lib/sync/outboxSealing";
import { api } from "@/lib/convex/api";
import { FakeConvex, FakeKeyRing, FakeSession, testProfile, until } from "./routerFakes";

const PERSONAL: WireScope = { kind: "personal" };
const text = (t: string) => [{ type: "text", text: t }];

async function world(account: string, opts: { level?: "standard" | "full"; lockedCount?: number } = {}) {
  const profile = await testProfile();
  const fake = new FakeConvex(profile);
  const scopeId = `personal:${profile.id}`;
  fake.encrypt(PERSONAL, scopeId, opts.level ?? "full", opts.lockedCount ?? 0);
  for (const name of ["e2ee/content:createComment", "e2ee/content:replyComment", "e2ee/content:editComment", "e2ee/content:createFolder", "e2ee/content:renameFolder", "comments:create", "comments:reply", "organization:renameFolder"]) fake.extra.set(name, () => null);
  const keyring = new FakeKeyRing([{ scope: PERSONAL, scopeId }]);
  /** The app starting: a new router (its index empty), locked or not, and the outbox as it was stored. */
  const start = async (lock: "locked" | "unlocked", shown: Record<string, string> = {}) => {
    const session = new FakeSession(lock);
    const router = new E2eeRouterClient(fake.client as never, { session, keyring, persist: () => false, locks: null });
    router.setEngine({ state: sync.emptySyncState(), isSealedNote: () => false, sealedScope: () => null, sealedHere: (id: string) => shown[id], documentBlocks: () => [], hasLocalWork: () => false, isUnsure: () => false, placedIn: () => undefined, subscribe: () => () => undefined } as never);
    await router.ready();
    setActiveRouter(router);
    const outbox = await Outbox.open(router as never, account);
    outbox.setSealing(outboxSealing(router as never, () => new Set()));
    outbox.setOnline(false);
    return { router, session, outbox };
  };
  return { fake, start };
}
const queue = <N extends OutboxName>(o: Outbox, name: N, args: OutboxArgs<N>, key: string) => o.enqueue(name, args, { keys: [key], label: name }).result.catch(() => undefined);
/** All that can go has gone. (A flush asked for while a timed one runs returns at once, with that one still sending.) */
async function flushed(o: Outbox) {
  const idle = () => !(o as unknown as { flushing: boolean }).flushing;
  await until(idle);
  await o.flush();
  await until(idle);
}
const sentNames = (fake: FakeConvex) => fake.log.map((l) => l.name).filter((n) => /comments:|content:|organization:|collections:/.test(n));
const create = (id: string): SyncOp => ({ opId: ulid(), kind: "document.create", document: { id, parentDocumentId: null, folderId: null, kind: "document", title: "t", icon: "x" } as never });
/** A note of the encrypted place, made here; and words about it waiting. */
async function written(w: Awaited<ReturnType<typeof world>>) {
  const s = await w.start("unlocked");
  await s.router.mutation(api.sync.push, { scope: PERSONAL, deviceId: "web-test-device-01", ops: [create("NOTE")] as never });
  void queue(s.outbox, "comments.create", { documentId: "NOTE", body: text("SECRET comment"), threadId: "T1", commentId: "C1" } as never, "thread:T1");
  void queue(s.outbox, "comments.reply", { threadId: "T1", body: text("SECRET reply"), commentId: "C2" } as never, "thread:T1");
  void queue(s.outbox, "comments.edit", { commentId: "C1", body: text("SECRET edit") } as never, "thread:T1");
  await s.outbox.persisted();
  s.outbox.dispose();
  await s.router.dispose();
  return s;
}

afterEach(() => {
  setActiveRouter(null);
  setAccountUnencrypted(false);
  vi.restoreAllMocks();
});

describe("words in the outbox about an encrypted note", () => {
  test("after a restart while locked they wait, with the reason; unlocked, they go sealed and in order", async () => {
    const w = await world("ob-restart");
    await written(w);
    const next = await w.start("locked");
    next.outbox.setOnline(true);
    await flushed(next.outbox);
    expect(next.outbox.entries).toHaveLength(3);
    expect(next.outbox.waitsForUnlock()).toBe(true);
    expect(sentNames(w.fake)).toEqual([]);
    next.session.set("unlocked");
    await until(() => next.router.status(PERSONAL).state === "ready");
    await flushed(next.outbox);
    expect(next.outbox.entries).toEqual([]);
    expect(sentNames(w.fake)).toEqual(["e2ee/content:createComment", "e2ee/content:replyComment", "e2ee/content:editComment"]);
    next.outbox.dispose();
  });

  test("the place isn't encrypted any more: refused with their words, and Retry doesn't send them", async () => {
    const w = await world("ob-off");
    await written(w);
    w.fake.setSpaces([]);
    const next = await w.start("unlocked");
    await until(() => next.router.sealing(create("X"), PERSONAL) === "never");
    next.outbox.setOnline(true);
    await flushed(next.outbox);
    expect(next.outbox.entries.map((e) => e.failed?.code)).toEqual(["unsealed", "unsealed", "unsealed"]);
    for (const e of next.outbox.entries) next.outbox.retry(e.id);
    await flushed(next.outbox);
    expect(next.outbox.entries.every((e) => e.failed)).toBe(true);
    expect(sentNames(w.fake)).toEqual([]);
    next.outbox.dispose();
  });

  test("with no router, and whatever the account turns out to be, they never go as they are", async () => {
    const w = await world("ob-none");
    await written(w);
    setActiveRouter(null);
    const outbox = await Outbox.open(w.fake.client as never, "ob-none");
    outbox.setSealing(outboxSealing(w.fake.client as never, () => new Set()));
    outbox.setOnline(true);
    await flushed(outbox);
    expect(outbox.entries.every((e) => !e.failed)).toBe(true);
    setAccountUnencrypted(true);
    await flushed(outbox);
    expect(outbox.entries.map((e) => e.failed?.code)).toEqual(["unsealed", "unsealed", "unsealed"]);
    outbox.dispose();
  });

  test("a folder's name in an encrypted place, and a table's values, are held to it too", async () => {
    const w = await world("ob-names");
    const s = await w.start("unlocked");
    await s.router.mutation(api.sync.push, { scope: PERSONAL, deviceId: "web-test-device-01", ops: [create("NOTE")] as never });
    s.router.spaces.noteRef("folder", "F1", PERSONAL);
    s.router.spaces.noteRef("collection", "COL", PERSONAL, "NOTE");
    void queue(s.outbox, "organization.renameFolder", { folderId: "F1", name: "SECRET folder" } as never, "folder:F1");
    void queue(s.outbox, "organization.createFolder", { scope: PERSONAL, id: "F2", name: "SECRET new" } as never, "folder:F2");
    void queue(s.outbox, "collections.setValue", { collectionId: "COL", rowDocumentId: "R", propertyId: "P", value: "SECRET value" } as never, "collection:COL");
    void queue(s.outbox, "collections.renameRow", { collectionId: "COL", rowDocumentId: "R", title: "SECRET row" } as never, "collection:COL");
    // (No words in these: they aren't kept back.)
    void queue(s.outbox, "comments.setResolved", { threadId: "T9", resolved: true } as never, "thread:T9");
    await s.outbox.persisted();
    s.outbox.dispose();
    const next = await w.start("locked");
    next.outbox.setOnline(true);
    await flushed(next.outbox);
    expect(next.outbox.entries.map((e) => e.name)).toEqual(["organization.renameFolder", "organization.createFolder", "collections.setValue", "collections.renameRow"]);
    next.outbox.dispose();
  });

  test("entries of an earlier build have no mark: held while it isn't known what they name, sent once it's plain", async () => {
    const w = await world("ob-old", { level: "standard", lockedCount: 1 });
    const db = await localDb("ob-old");
    const old = (id: string, args: object) => db.put("meta", { id, name: "comments.create", args, keys: [`thread:${id}`], label: id, createdAt: 1, attempts: 0 }, OUTBOX_PREFIX + id);
    await old("o1", { documentId: "LOCKED-NOTE", body: text("SECRET old"), threadId: "o1", commentId: "c1" });
    await old("o2", { documentId: "PLAIN-NOTE", body: text("plain words"), threadId: "o2", commentId: "c2" });
    const next = await w.start("locked");
    next.outbox.setOnline(true);
    await flushed(next.outbox);
    expect(next.outbox.entries).toHaveLength(2);
    next.router.spaces.noteDocument("LOCKED-NOTE", PERSONAL, true);
    await flushed(next.outbox);
    expect(next.outbox.entries).toHaveLength(2);
    next.router.spaces.noteDocument("PLAIN-NOTE", PERSONAL, false);
    await flushed(next.outbox);
    expect(next.outbox.entries.map((e) => e.id)).toEqual(["o1"]);
    next.outbox.dispose();
  });

  test("while locked, a comment on a plain note goes; one on a note this device still shows from before doesn't", async () => {
    const w = await world("ob-locked", { level: "standard", lockedCount: 1 });
    const s = await w.start("locked", { SHOWN: "personal" });
    void queue(s.outbox, "comments.create", { documentId: "PLAIN", body: text("plain words"), threadId: "T1", commentId: "C1" } as never, "thread:T1");
    void queue(s.outbox, "comments.create", { documentId: "SHOWN", body: text("SECRET words"), threadId: "T2", commentId: "C2" } as never, "thread:T2");
    void queue(s.outbox, "comments.reply", { threadId: "T2", body: text("SECRET reply"), commentId: "C3" } as never, "thread:T2");
    void queue(s.outbox, "organization.renameFolder", { folderId: "F", name: "SECRET maybe" } as never, "folder:F");
    s.outbox.setOnline(true);
    await flushed(s.outbox);
    expect(JSON.stringify(w.fake.log)).toContain("plain words");
    expect(s.outbox.entries.map((e) => e.name)).toEqual(["comments.create", "comments.reply", "organization.renameFolder"]);
    s.outbox.dispose();
  });
});
