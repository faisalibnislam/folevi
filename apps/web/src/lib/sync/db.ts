"use client";

import { clearPageOwnKeys } from "@/lib/ai/ownKey";
import { openDB, wrap, type DBSchema, type IDBPDatabase, type OpenDBCallbacks } from "idb";
import { clearCatchUps } from "@/lib/ai/catchUpStore";
import { ulid, type SyncState, type WireBlock } from "@folevi/editor-schema";

/**
 * Per-account local store (IndexedDB). Holds the durable operation log (sync state), last-known
 * documents and blocks for offline reading, and the device id. Cleared on sign-out.
 *
 * Cached lists are keyed by a scope key (`scopeIdKey`: "personal" for your Personal, or the team
 * workspace's id), never a workspace id standing in for Personal.
 */
export interface CachedDocument {
  id: string;
  /** `scopeIdKey` of the context whose list it was cached from. */
  scopeKey: string;
  title: string;
  icon: string | null;
  kind: string;
  updatedAt: number;
  excerpt: string;
  parentDocumentId: string | null;
  cachedAt: number;
  summary: unknown;
  /** The device copy's listing pass that last saw it (deviceCopy.ts); rows it never saw lack it. */
  copyGen?: number;
  /** The note's content head as last heard (sync.manifest, raised by pullAll): its blocks entry is whole once it has this. */
  head?: number;
}

/**
 * A note's whole content as this device last had it (`blocks` store): written when the note is open
 * (DocumentView), by the device copy (deviceCopy.ts), or by prefetching on intent. `head` is the highest
 * block seq it includes (sync.manifest / pullDocs / pullAll); entries from before the device copy lack it.
 */
export interface CachedBlocks {
  documentId: string;
  blocks: WireBlock[];
  cachedAt: number;
  head?: number;
  /** Who wrote it: the device copy ("copy") can remove its own; an open note's ("view") is kept on clearing. */
  by?: "copy" | "view";
  /** The note's scope key when the device copy wrote it. */
  scopeKey?: string;
}

interface FoleviDB extends DBSchema {
  meta: { key: string; value: unknown };
  syncState: { key: string; value: SyncState };
  documents: { key: string; value: CachedDocument; indexes: { by_scope: string } };
  blocks: { key: string; value: CachedBlocks };
  uploads: { key: string; value: PendingUpload };
}

/** An attachment waiting to upload. Its page decides where it's stored (the server checks), so no scope. */
export interface PendingUpload {
  uploadId: string;
  documentId: string;
  blockId: string;
  kind: "image" | "file" | "audio";
  filename: string;
  mimeType: string;
  size: number;
  blob: Blob;
  attempts: number;
  /** Tries in a row that said the note is gone, or closed to this person (nothing else says it is). */
  missing?: number;
  nextAttemptAt: number;
  /** For an end-to-end encrypted note: encrypted on this device when sent (the blob kept here is the plaintext). */
  sealed?: true;
  /** Made smaller (lib/images/compress.ts) already: the blob, name, type and size are the compressed file's. */
  compressed?: true;
}

/** v1 stores · v2 uploads · v3 scope-keyed document cache (Personal is not a workspace). */
export const DB_VERSION = 3;

/** Key of the single, account-wide sync state (older builds keyed one state per workspace id). */
export const ACCOUNT_SYNC_KEY = "account";

/**
 * Each block of the sync state is a record of its own in `meta`, keyed `syncBlock:<block id>`, so a save
 * writes only the blocks that changed (it used to copy the whole account every time); the `account` record
 * holds the rest. They live in `meta` because a new store would need a database upgrade, which waits until
 * every tab still running the previous version has closed. States saved before this hold their blocks in
 * the `account` record, and are moved over on their first save.
 */
export const SYNC_BLOCK_PREFIX = "syncBlock:";
export const syncBlockKeys = () => IDBKeyRange.bound(SYNC_BLOCK_PREFIX, `${SYNC_BLOCK_PREFIX}\uffff`);

/**
 * Changes other than page and block edits (folders, comments, collections) wait in the outbox, one `meta`
 * record each, keyed `outbox:<entry id>` (ULIDs, so the keys sort in the order they were made). See outbox.ts.
 */
export const OUTBOX_PREFIX = "outbox:";
export const outboxKeys = () => IDBKeyRange.bound(OUTBOX_PREFIX, `${OUTBOX_PREFIX}\uffff`);

/**
 * The device copy (deviceCopy.ts): each scope's progress (`copy:<scope key>`), its folders and tags
 * (`copyOrg:<scope key>`), and the attachments kept on this device (`copyFile:<file id>`, deviceFiles.ts).
 */
export const COPY_PREFIX = "copy:";
export const COPY_ORG_PREFIX = "copyOrg:";
export const COPY_FILE_PREFIX = "copyFile:";
export const copyFileKeys = () => IDBKeyRange.bound(COPY_FILE_PREFIX, `${COPY_FILE_PREFIX}\uffff`);

/** The file an upload ended with (`uploaded:<upload id>`), for another tab that has a record of it too; see uploads.ts. */
export const UPLOADED_PREFIX = "uploaded:";
export const uploadedKeys = () => IDBKeyRange.bound(UPLOADED_PREFIX, `${UPLOADED_PREFIX}\uffff`);

/** The last answer of a query seen on this device, for reading it offline (`query:<name>:<args>`; see queryCache.ts). */
export const QUERY_PREFIX = "query:";
export const queryKeys = () => IDBKeyRange.bound(QUERY_PREFIX, `${QUERY_PREFIX}\uffff`);

const dbs = new Map<string, Promise<IDBPDatabase<FoleviDB>>>();

/**
 * Public computer mode (docs/E2EE_DESIGN.md §6.10): the sync state, the outbox, the query cache and waiting
 * uploads live in an in-memory IndexedDB for this tab (`factory`, e.g. fake-indexeddb's IDBFactory), so
 * nothing is left on the computer when the tab closes. Call before the account's engine opens; null goes
 * back to the browser's IndexedDB.
 */
export function openLocalDbInMemory(factory: IDBFactory | null): void {
  memoryFactory = factory;
  dbs.clear();
}

let memoryFactory: IDBFactory | null = null;

/** Set by end-to-end encryption's public computer mode (lib/e2ee/keys/publicMode.ts markPublicSession). */
const PUBLIC_SESSION_FLAG = "folevi.e2ee.publicSession";

function publicSessionFlag(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(PUBLIC_SESSION_FLAG) === "1";
  } catch {
    return false;
  }
}

/**
 * Public computer mode: switches this tab's account database to memory before the account opens. Loads the
 * in-memory IndexedDB (fake-indexeddb) only then: no other tab ever downloads it. Returns whether it did.
 */
export async function memoryLocalDbIfPublic(): Promise<boolean> {
  const on = publicSessionFlag();
  if (!on || memoryFactory) return on;
  const { IDBFactory } = await import("fake-indexeddb");
  openLocalDbInMemory(new IDBFactory());
  return true;
}

/** Whether this tab keeps the account's data in memory only. */
export function localDbInMemory(): boolean {
  return memoryFactory !== null;
}

function openWith<T extends DBSchema>(factory: IDBFactory, name: string, version: number, callbacks: OpenDBCallbacks<T>): Promise<IDBPDatabase<T>> {
  const request = factory.open(name, version);
  const opened = wrap(request) as unknown as Promise<IDBPDatabase<T>>;
  if (callbacks.upgrade) {
    const upgrade = callbacks.upgrade;
    request.addEventListener("upgradeneeded", (e) => upgrade(wrap(request.result) as never, e.oldVersion, e.newVersion, wrap(request.transaction!) as never, e));
  }
  return opened;
}

export function localDb(accountKey: string): Promise<IDBPDatabase<FoleviDB>> {
  const name = `folevi-${accountKey}`;
  let db = dbs.get(name);
  if (!db) {
    // A browser used as a public computer opens even its first account database in memory, whichever code asks
    // first (the cached snapshot and query cache can come before the engine).
    const open = () => (memoryFactory ? (n: string, v: number, c: OpenDBCallbacks<FoleviDB>) => openWith<FoleviDB>(memoryFactory!, n, v, c) : openDB<FoleviDB>)(name, DB_VERSION, {
      async upgrade(database, oldVersion, _newVersion, transaction) {
        if (oldVersion < 1) {
          database.createObjectStore("meta");
          database.createObjectStore("syncState");
          database.createObjectStore("blocks", { keyPath: "documentId" });
        }
        if (oldVersion < 2) database.createObjectStore("uploads", { keyPath: "uploadId" });
        if (oldVersion < 3) {
          // v3: Personal is not a workspace. The document-list cache was indexed by workspace id (Personal's
          // was the old personal workspace's id); it's only a cache, so it's rebuilt, keyed by scope. The sync
          // queue (syncState) and waiting uploads are never dropped: queued page creates get a scope when the
          // engine opens (engine.ts adoptLegacyCreates), and waiting uploads lose their workspace id (their
          // page decides where they're stored).
          if (oldVersion >= 1) database.deleteObjectStore("documents");
          database.createObjectStore("documents", { keyPath: "id" }).createIndex("by_scope", "scopeKey");
          if (oldVersion >= 2) {
            let cursor = await transaction.objectStore("uploads").openCursor();
            while (cursor) {
              const { workspaceId, ...upload } = cursor.value as PendingUpload & { workspaceId?: string };
              if (workspaceId !== undefined) await cursor.update(upload);
              cursor = await cursor.continue();
            }
          }
        }
      },
    });
    db = !memoryFactory && publicSessionFlag() ? memoryLocalDbIfPublic().then(open) : open();
    dbs.set(name, db);
    // One that couldn't be opened, or that the browser closed by itself (iOS can, while the app is away), isn't handed
    // out again: the next use opens it anew. Kept, nothing was saved on the device again until a reload.
    const opened = db;
    const drop = () => {
      if (dbs.get(name) === opened) dbs.delete(name);
    };
    opened.then((d) => {
      d.addEventListener("close", drop);
      // Another tab is deleting this copy (signing out, clearing it): kept open, that delete, and everyone opening
      // the database after it, would wait for this tab to close.
      d.addEventListener("versionchange", () => {
        drop();
        d.close();
      });
    }, drop);
  }
  return db;
}

/**
 * An account's database as it is, on a connection of its own: never made and never upgraded, whoever's it turns out to
 * be. Null when there's none, or it isn't an account's. Rejects when it can't be opened (or something holds it up).
 */
export async function openExistingAccount(accountKey: string): Promise<IDBPDatabase<FoleviDB> | null> {
  // (Profile ids have no dashes. The names with one are the library's, the encrypted copies' and the AI key's; "folevi-predict" is the
  // spelling worker's.)
  if (!/^[A-Za-z0-9_]{1,64}$/.test(accountKey) || accountKey === "predict") return null;
  const request = (memoryFactory ?? indexedDB).open(`folevi-${accountKey}`);
  return await new Promise((resolve, reject) => {
    let missing = false;
    let over = false;
    const timer = setTimeout(() => {
      over = true;
      reject(new Error("The database didn't open."));
    }, 3000);
    const end = (then: () => void) => {
      clearTimeout(timer);
      if (!over) then();
    };
    request.onupgradeneeded = () => {
      missing = true;
      request.transaction?.abort();
    };
    request.onerror = (e) => {
      e.preventDefault();
      end(() => (missing ? resolve(null) : reject(request.error)));
    };
    request.onsuccess = () => {
      const db = request.result;
      const ours = ["meta", "syncState"].every((store) => db.objectStoreNames.contains(store));
      if (over || !ours) db.close();
      end(() => resolve(ours ? (wrap(db) as unknown as IDBPDatabase<FoleviDB>) : null));
    };
  });
}

/** Forgets the open connection (it answers with an error): the next use opens it anew. */
export function dropLocalDb(accountKey: string): void {
  dbs.delete(`folevi-${accountKey}`);
}

/**
 * Account databases this page deleted because the person signed out or cleared them. Nothing of theirs is written
 * again while the page closes (the engine's journal would leave the words they chose to delete in localStorage).
 */
const forgotten = new Set<string>();
export const isForgotten = (accountKey: string): boolean => forgotten.has(`folevi-${accountKey}`);
/** The account is opened again (its engine starts anew). */
export const rememberAccount = (accountKey: string): void => void forgotten.delete(`folevi-${accountKey}`);

/** The database for what's only kept for reading offline: refused once the account's copy was cleared, or it would come back. */
export async function cacheDb(accountKey: string): Promise<IDBPDatabase<FoleviDB>> {
  if (isForgotten(accountKey)) throw new Error("This account's copy was cleared.");
  return await localDb(accountKey);
}

/** Tells this browser's other tabs that a copy is being deleted on purpose (engine.ts reloads them). */
const FORGET_CHANNEL = "folevi-forget";
function forget(name: string) {
  forgotten.add(name);
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(FORGET_CHANNEL);
  channel.postMessage(name);
  channel.close();
}

/** Calls `then` once another tab deletes this account's copy on purpose; what this tab holds of it goes too. */
export function onForgotten(accountKey: string, then: () => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => undefined;
  const channel = new BroadcastChannel(FORGET_CHANNEL);
  channel.onmessage = (e) => {
    // (This page's own deletes are heard here too: those it knows already.)
    if (e.data !== `folevi-${accountKey}` || isForgotten(accountKey)) return;
    forgotten.add(`folevi-${accountKey}`);
    then();
  };
  return () => channel.close();
}

export async function deviceId(accountKey: string): Promise<string> {
  const db = await localDb(accountKey);
  const existing = (await db.get("meta", "deviceId")) as string | undefined;
  if (existing) return existing;
  const id = `web-${ulid()}`;
  await db.put("meta", id, "deviceId");
  return id;
}

/** localStorage keys an account's own (each ends in its profile id, or has it after the prefix). */
const ACCOUNT_KEY_PREFIXES = ["folevi:device-copy:", "folevi:tabs:", "folevi:home-href:", "folevi:context:", "folevi:e2ee:", "folevi:sync-journal:", "folevi:iphone-tabs:"];

const JOURNAL_PREFIX = "folevi:sync-journal:";

interface StoredJournal {
  ops?: SyncState["pending"];
  conflicts?: SyncState["conflicts"];
  errors?: SyncState["errors"];
}

/** An account's journals (engine.ts): what its tabs wrote there because the database might not have it. */
function journalsOf(accountKey: string): StoredJournal[] {
  const out: StoredJournal[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k !== `${JOURNAL_PREFIX}${accountKey}` && !k?.startsWith(`${JOURNAL_PREFIX}${accountKey}:`)) continue;
      out.push(JSON.parse(localStorage.getItem(k) ?? "{}") as StoredJournal);
    }
  } catch {
    /* storage unavailable, or not a journal */
  }
  return out;
}

/** What an account's journals hold, by id: changes, and conflicts and refused changes. */
export const journaledWork = (accountKey: string): string[] =>
  journalsOf(accountKey).flatMap((j) => [...(j.ops ?? []).map((op) => op.opId), ...(j.conflicts ?? []).map((c) => `conflict:${c.id}`), ...(j.errors ?? []).map((e) => `refused:${e.opId}`)]);

/** The accounts with a journal here. */
export function journaledAccounts(): string[] {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? "");
    return [...new Set(keys.filter((k) => k.startsWith(JOURNAL_PREFIX)).map((k) => k.slice(JOURNAL_PREFIX.length).split(":")[0]!))];
  } catch {
    return [];
  }
}

function deleteDatabase(name: string): Promise<void> {
  return new Promise<void>((resolve) => {
    // (Behind another delete that's still held up, not even "blocked" is said: it goes once it can.)
    const timer = setTimeout(resolve, 2000);
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = req.onerror = req.onblocked = () => {
      clearTimeout(timer);
      resolve();
    };
  });
}

/**
 * Forgets one account's copy on this device (signing out of it while other places stay, docs/MULTI_ACCOUNT_PLAN.md
 * §9): its database, its end-to-end encrypted replicas (`folevi-e2ee-<profileId>-*`) and its own localStorage
 * keys. Nothing of any other account or of the library is touched.
 */
export async function clearAccountData(profileId: string, userId?: string | null): Promise<void> {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(profileId)) return;
  const own = `folevi-${profileId}`;
  forget(own);
  await clearAround(profileId, userId, { database: true });
}

/** What an account has here, its database and journals only as asked. */
async function clearAround(profileId: string, userId: string | null | undefined, opts: { database: boolean }): Promise<void> {
  const ids = [profileId, ...(userId && /^[A-Za-z0-9_-]{1,64}$/.test(userId) ? [userId] : [])];
  const own = `folevi-${profileId}`;
  const replicas = `folevi-e2ee-${profileId}-`;
  for (const [name, db] of [...dbs]) {
    if (name !== own) continue;
    await db.then((d) => d.close(), () => undefined);
    dbs.delete(name);
  }
  const all = (await indexedDB.databases?.()) ?? [];
  // Its end-to-end encrypted copies: Personal's (`folevi-e2ee-personal_<profileId>`) and each workspace's (`…_<profileId>`).
  const isReplica = (n: string) => n.startsWith(replicas) || (n.startsWith("folevi-e2ee-") && (n === `folevi-e2ee-personal_${profileId}` || n.endsWith(`_${profileId}`)));
  await Promise.all(all.filter((d) => (d.name === own && opts.database) || (d.name && d.name !== own && isReplica(d.name))).map((d) => deleteDatabase(d.name!)));
  if (opts.database && !all.some((d) => d.name === own)) await deleteDatabase(own);
  // The attachments its device copy downloaded (deviceFiles.ts).
  try {
    if (typeof caches !== "undefined") await caches.delete(`folevi-files-${profileId}`);
  } catch {
    /* no Cache Storage */
  }
  // What this tab kept of the account for the visit (Home's brief of its notes).
  clearCatchUps();
  try {
    if (localStorage.getItem("folevi:last-account") === profileId) localStorage.removeItem("folevi:last-account");
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!opts.database && k?.startsWith(JOURNAL_PREFIX)) continue;
      if (k && ACCOUNT_KEY_PREFIXES.some((p) => ids.some((id) => k === `${p}${id}` || k.startsWith(`${p}${id}:`)))) keys.push(k);
    }
    for (const k of keys) localStorage.removeItem(k);
  } catch {
    /* storage unavailable */
  }
}

/**
 * Clears an account like `clearAccountData`, except what the server doesn't have yet: queued changes, open conflicts and
 * refused changes with their text, the outbox, files waiting to upload, and the journals. They're kept under the
 * account's own profile id, so only signing in as the same person opens and sends them. (The session ended without
 * the person asking, maybe because the device was lost: nothing they can get back from the server stays here.)
 */
export async function keepOnlyUnsent(profileId: string, userId?: string | null): Promise<void> {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(profileId)) return;
  const own = `folevi-${profileId}`;
  // The page's engine, if it's still there, would write the whole account back. (Other tabs clear up for themselves.)
  forgotten.add(own);
  try {
    const existing = await openExistingAccount(profileId);
    existing?.close();
    if (!existing) return;
    const db = await localDb(profileId);
    const tx = db.transaction(["meta", "syncState", "documents", "blocks"], "readwrite");
    const states = tx.objectStore("syncState");
    const meta = tx.objectStore("meta");
    // The blocks something unsent is about: its text here, and the revision it was written on.
    const needed = new Set<string>();
    const need = (s: Partial<SyncState>) => {
      for (const op of [...(s.pending ?? []), ...(s.inflight ?? [])]) if (op.kind === "block.upsert") needed.add(op.block.id);
        else if ("blockId" in op) needed.add(op.blockId);
      for (const c of s.conflicts ?? []) needed.add(c.blockId);
      for (const e of s.errors ?? []) if (e.block) needed.add(e.block.id);
    };
    for (const j of journalsOf(profileId)) need({ pending: j.ops, conflicts: j.conflicts, errors: j.errors });
    const keys = await states.getAllKeys();
    const saved = await states.getAll();
    saved.forEach(need);
    await Promise.all([
      // (States saved by older builds hold their blocks themselves.)
      ...saved.map((s, i) => states.put({ ...s, blocks: Object.fromEntries(Object.entries(s.blocks ?? {}).filter(([id]) => needed.has(id))) }, keys[i]!)),
      ...(await meta.getAllKeys())
        .filter((k) => k !== "deviceId" && !k.startsWith(OUTBOX_PREFIX) && !k.startsWith(UPLOADED_PREFIX) && !(k.startsWith(SYNC_BLOCK_PREFIX) && needed.has(k.slice(SYNC_BLOCK_PREFIX.length))))
        .map((k) => meta.delete(k)),
      tx.objectStore("documents").clear(),
      tx.objectStore("blocks").clear(),
      tx.done,
    ]);
  } finally {
    await clearAround(profileId, userId, { database: false });
  }
}

/**
 * Forgets this device's copy of the account (sign-out). `keep` spares databases by name: an account moved
 * into a library on this device keeps that library's copy (`folevi-local-*`, lib/migrate/exportToLocal.ts).
 */
export async function clearAllLocalData(opts: { keep?: (name: string) => boolean; library?: boolean } = {}): Promise<void> {
  // A local library's copy on this device (`folevi-local-*`) isn't the account's: signing out of an account
  // never touches it. Only an explicit `library: true` (removing the library itself) clears it.
  const keep = (name: string) => (!opts.library && name.startsWith("folevi-local-")) || Boolean(opts.keep?.(name));
  const known = new Set([...dbs.keys(), ...((await indexedDB.databases?.()) ?? []).flatMap((d) => (d.name?.startsWith("folevi-") ? [d.name] : []))]);
  for (const name of known) if (!keep(name)) forget(name);
  clearCatchUps();
  // The person's own AI keys this browser kept (lib/ai/ownKey.ts). An app's keychain keeps its copy.
  await clearPageOwnKeys();
  try {
    localStorage.removeItem("folevi:last-account");
    // Changes still queued when the copy goes (lib/sync/engine.ts keeps them as `folevi:sync-journal:<account>:<tab>`):
    // they are the copy's, so they go with it, for every account whose database goes below.
    const journals: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(JOURNAL_PREFIX)) continue;
      const account = k.slice(JOURNAL_PREFIX.length).split(":")[0] ?? "";
      if (!keep(`folevi-${account}`)) journals.push(k);
    }
    for (const k of journals) localStorage.removeItem(k);
  } catch {
    /* storage unavailable */
  }
  for (const [name, db] of dbs) {
    // (One that never opened has nothing to close.)
    await db.then((d) => d.close(), () => undefined);
    dbs.delete(name);
  }
  const all = (await indexedDB.databases?.()) ?? [];
  await Promise.all(
    all
      .filter((d) => d.name?.startsWith("folevi-") && !keep(d.name))
      .map((d) => deleteDatabase(d.name!)),
  );
  if ("caches" in window) {
    for (const key of await caches.keys()) if (key.startsWith("folevi-")) await caches.delete(key);
  }
}
