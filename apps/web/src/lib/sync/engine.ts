"use client";

import type { FoleviClient } from "@/lib/convex/client";
import { ConvexError } from "convex/values";
import { canonicalJson, flattenTree, randomNoteEmoji, repairWireBlock, scopeIdKey, sync, type ChangedField, type ConflictRecord, type OpResult, type SyncOp, type SyncState, type WireBlock, type WireDocumentCreate, type WireDocumentPatch, type WireScope, ulid } from "@folevi/editor-schema";
import { api } from "@/lib/convex/api";
import { localApiOf } from "@/lib/convex/client";
import { accountUnencrypted, activeRouter, onActiveRouter } from "@/lib/e2ee/router/active";
import { joinAccountTabs, type AccountTabs } from "./accountTabs";
import { assertSealed, carriesWords, placeGone, refusedFor, UNSEALABLE, type Sealing } from "./sealedOnly";
import { ACCOUNT_SYNC_KEY, SYNC_BLOCK_PREFIX, dropLocalDb, isForgotten, localDb, onForgotten, rememberAccount, syncBlockKeys } from "./db";

export type EngineEvent =
  | { type: "state" }
  | { type: "upload-complete"; blockId: string; documentId: string; fileId: string }
  | { type: "document-result"; opId: string; result: OpResult & { document?: unknown } }
  | { type: "remote"; documentId: string }
  /** What's being written in this note is to be handed over now. A view in the middle of something says it's `busy`. */
  | { type: "settle"; documentId: string; busy: boolean }
  /** Words of this note were refused for good: views forget them (what they'd undo, a title they still show). */
  | { type: "refused"; documentId: string };

type Listener = (e: EngineEvent) => void;

/**
 * One engine per account. Implements the client side of docs/SYNC_PROTOCOL.md on top of the shared
 * reducer: every local change is applied optimistically and persisted to IndexedDB before any network
 * call; batches go to `sync.push` in order; results are reconciled; failures keep ops.
 *
 * The queue is account-wide, not per scope: a page shared from someone's Personal or another workspace
 * (or opened from a deep link while a different context is selected) is edited through the same durable
 * queue, and the server authorizes every op against the document it touches (§Routing). The current
 * context's scope (Personal or a team workspace) only routes new top-level pages, and each
 * `document.create` is stamped with it when queued so switching contexts before it syncs can't move it.
 */
export class SyncEngine {
  state: SyncState = sync.emptySyncState();
  private listeners = new Set<Listener>();
  private flushing = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDelay = 1000;
  private persistChain: Promise<void> = Promise.resolve();
  lastError: string | null = null;
  /** What the server said when it last refused everything sent (read-only maintenance, an account being deleted). */
  private refusal: string | null = null;
  private editing = new Set<string>();

  private _scope: WireScope;

  private constructor(
    private client: FoleviClient,
    private accountKey: string,
    scope: WireScope,
    readonly deviceId: string,
  ) {
    this._scope = scope;
  }

  /** The current context's scope: where new top-level pages are created (the batch's routing scope). */
  get scope(): WireScope {
    return this._scope;
  }

  setScope(scope: WireScope) {
    this._scope = scope;
  }

  /**
   * Opens the account's engine. `teamWorkspaceIds` (the workspaces the person belongs to) lets page
   * creates queued by older builds, which named a workspace id (possibly the old personal workspace,
   * which no longer exists), to be re-stamped with a scope before anything is sent (`adoptLegacyCreates`).
   */
  static async open(client: FoleviClient, accountKey: string, scope: WireScope, deviceId: string, teamWorkspaceIds?: readonly string[]): Promise<SyncEngine> {
    const engine = new SyncEngine(client, accountKey, scope, deviceId);
    rememberAccount(accountKey);
    const tabs = await joinAccountTabs(accountKey, () => engine.anotherTabOpened());
    engine.tabs = tabs;
    const loaded = await loadAccountState(accountKey);
    engine.savedOn = await localDb(accountKey);
    if (loaded) {
      const saved = loaded.state;
      // Anything in flight when the page closed may or may not have landed: resend (ops are idempotent), as
      // sent, so nothing typed now is merged into one the server may already hold.
      const inflight = saved.inflight.map((op) => (op.sent ? op : { ...op, sent: true }));
      engine.state = { ...sync.emptySyncState(), ...saved, pending: [...inflight, ...saved.pending], inflight: [] };
      if (loaded.blocksStored) engine.savedBlocks = engine.state.blocks;
    }
    engine.loaded = true;
    // (Or one that opened while this one was reading.)
    if (tabs.others || engine.others) {
      engine.others = true;
      engine.state = besideOthers(engine.state, tabs.uploads, accountKey);
    }
    for (const u of engine.state.uploads) engine.uploadsSeen.add(u.uploadId);
    // This tab's own journal (a reload), and those left by tabs that have since closed.
    const journals = await readJournals(accountKey);
    if (journals.length) {
      engine.takeIn(journals);
      void engine.persisted();
    }
    engine.markEarlier(loaded?.state.marked === true);
    engine.watchUnload();
    // The router comes up, or the account turns out to have no encryption: what waits for that is looked at again.
    engine.unwatchSealing = onActiveRouter(() => (engine.state.sealedNotes || engine.state.unsure) && engine.scheduleFlush(0));
    if (teamWorkspaceIds) {
      const adopted = adoptLegacyCreates(engine.state, teamWorkspaceIds);
      if (adopted !== engine.state) engine.commit(adopted);
    }
    engine.state = sync.setConnection(engine.state, typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "online");
    return engine;
  }

  private unwatchSealing: (() => void) | null = null;
  private tabs: AccountTabs | null = null;
  /**
   * Another tab of this account is (or was) open: its saves replace this one's queue in the database, so this tab keeps
   * a journal of its own as well, which outlives a crash. Never unset: when the other goes, its last save may still land.
   */
  private others = false;
  /** The saved queue has been read. */
  private loaded = false;

  /**
   * Another tab is about to read the queue. What waits is as good as sent from here on (either tab may send it, with
   * these words): more typing goes in a change of its own, instead of into one the other tab sends without it.
   */
  private async anotherTabOpened(): Promise<string[]> {
    this.others = true;
    // Still opening: it holds nothing yet, and must save nothing.
    if (!this.loaded) return [];
    this.commit({ ...this.state, pending: freeze(this.state.pending) });
    await this.persisted();
    return this.state.uploads.map((u) => u.uploadId);
  }

  /** Questions and refused changes settled here while another tab is open: it may still list them, and save them again. */
  private settled = new Set<string>();

  /** Journals taken in, as they were read: they go once a save holds what they added. */
  private takenIn: { key: string; raw: string }[] = [];

  private takeIn(journals: Journal[]) {
    let next = this.state;
    for (const j of journals) next = mergeJournal(next, j.ops, j.uploads, j, ownTab());
    for (const id of journals.flatMap((j) => j.settled)) this.settled.add(id);
    next = { ...next, conflicts: next.conflicts.filter((c) => !this.settled.has(c.id)), errors: next.errors.filter((e) => !this.settled.has(e.opId)) };
    this.takenIn.push(...journals.map(({ key, raw }) => ({ key, raw })));
    this.commit(next);
  }

  private dropTakenIn(journals: { key: string; raw: string }[]) {
    const own = journalKey(this.accountKey, ownTab());
    for (const { key, raw } of journals) {
      // This tab's own is what outlives another tab's save. Another's is left if it was written to since.
      if (key === own ? !this.others && !this.journaling : readStorage(key) === raw) removeJournal(key);
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(e: EngineEvent) {
    for (const l of this.listeners) l(e);
  }

  /** Inside `batch`: changes collect in memory and are saved and announced once at the end. */
  private batching = 0;
  private batchDirty = false;

  /**
   * Runs several local changes (one editor flush) as a single save and a single update to listeners. They're
   * made on a private copy of the state (`sync.draft`), changed in place, so the account is copied once per
   * batch rather than once per block.
   */
  batch(fn: () => void) {
    const outer = !this.batching;
    const before = this.state;
    if (outer) this.state = sync.draft(before);
    const drafted = this.state;
    this.batching++;
    try {
      fn();
    } finally {
      this.batching--;
      if (outer) {
        sync.settle(drafted);
        // Blocks may have been added to the draft's map after it was indexed by document.
        this.byDocument = null;
        if (!this.batchDirty) this.state = before;
      }
      if (!this.batching && this.batchDirty) {
        this.batchDirty = false;
        this.commit(this.state);
      }
    }
  }

  /**
   * While the page is hidden or closing, every change is also written straight to localStorage (the
   * IndexedDB save is asynchronous and doesn't finish during unload): what was typed just before a reload
   * or a closed tab is merged back in when the engine opens.
   */
  private journaling = false;
  private unwatch: (() => void) | null = null;
  private watchUnload() {
    if (typeof window === "undefined") return;
    const key = journalKey(this.accountKey, ownTab());
    const hide = (closing: boolean) => {
      this.journaling = true;
      // Closing fires pagehide and then visibilitychange: once closing, it stays closing.
      this.journalClosing = this.journalClosing || closing;
      this.journal();
      // A save still waiting for its moment starts now: timers may not run again in a hidden page.
      this.writeState();
      // Edits waiting for the next batch go now too.
      if (this.state.pending.length) this.scheduleFlush(0);
    };
    // In front again: the journal goes once IndexedDB has what it holds.
    const back = () => {
      this.journaling = false;
      this.journalClosing = false;
      void this.persisted().then(() => {
        if (!this.journaling && !this.saveFailed && !this.others) removeJournal(key);
      });
    };
    // Capture, so this runs before the editor's own flush on the same event (which writes the journal again).
    // A page kept for back/forward (persisted) isn't closing: its journal stays its own.
    const onPageHide = (e: PageTransitionEvent) => hide(!e.persisted);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") hide(false);
      else {
        back();
      }
    };
    const onPageShow = () => back();
    // Another tab of this account closed with changes IndexedDB may not have: take them over.
    // A reload writes a closing journal too, then reads it back: wait a moment, and leave it if that tab is
    // back (it holds its tab lock again).
    const onStorage = (e: StorageEvent) => {
      const other = e.key;
      if (!other || other === key || !other.startsWith(journalPrefix(this.accountKey)) || !e.newValue) return;
      if (!parseJournal(other, e.newValue)?.closed) return;
      setTimeout(async () => {
        if (!this.unwatch) return;
        const live = await liveTabs();
        if (live?.has(tabLock(other.slice(journalPrefix(this.accountKey).length)))) return;
        const j = parseJournal(other, readStorage(other) ?? "");
        if (!j) return;
        const touched = new Set(j.ops.flatMap((op) => ("documentId" in op ? [op.documentId] : [])));
        this.takeIn([j]);
        void this.persisted();
        for (const documentId of touched) this.emit({ type: "remote", documentId });
        this.scheduleFlush(0);
      }, TAKEOVER_DELAY);
    };
    // The iPhone and iPad app says when it stops being the app in front (bridge.js): a web view's own
    // visibilitychange can come late there, or not before iOS suspends the app.
    const onAppInactive = () => hide(false);
    window.addEventListener("pagehide", onPageHide, { capture: true });
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("storage", onStorage);
    window.addEventListener("folevi:app-inactive", onAppInactive, { capture: true });
    window.addEventListener("folevi:app-active", onPageShow);
    document.addEventListener("visibilitychange", onVisibility, { capture: true });
    // Another tab signed out or cleared this copy on purpose: this one lets go of it too.
    const unhear = onForgotten(this.accountKey, () => window.location.reload());
    this.unwatch = () => {
      unhear();
      window.removeEventListener("pagehide", onPageHide, { capture: true });
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("folevi:app-inactive", onAppInactive, { capture: true });
      window.removeEventListener("folevi:app-active", onPageShow);
      document.removeEventListener("visibilitychange", onVisibility, { capture: true });
    };
  }
  private journalClosing = false;

  /** Stops listening to the page (an engine that's been replaced, or opened and then not used). */
  dispose() {
    this.writeState();
    this.unwatch?.();
    this.unwatch = null;
    this.unwatchSealing?.();
    this.tabs?.leave();
    // (With another tab open, the journal is what keeps this one's queue: it's for whoever opens the account next.)
    if (this.others) {
      this.journalClosing = true;
      this.journal();
    }
    this.journaling = false;
  }

  private commit(next: SyncState) {
    if (this.others) {
      for (const c of this.state.conflicts) if (!next.conflicts.some((x) => x.id === c.id)) this.settled.add(c.id);
      for (const e of this.state.errors) if (!next.errors.some((x) => x.opId === e.opId)) this.settled.add(e.opId);
    }
    this.state = next;
    this.noteSealed(next);
    for (const u of next.uploads) this.uploadsSeen.add(u.uploadId);
    if (this.journaling || this.saveFailed || this.others) this.journal();
    if (this.batching) {
      this.batchDirty = true;
      return;
    }
    this.unsaved = true;
    // While the page is hidden or closing it's saved straight away (the journal covers it until then).
    if (this.journaling) this.writeState();
    else this.saveTimer ??= setTimeout(() => this.writeState(), SAVE_DELAY);
    this.emit({ type: "state" });
  }

  /**
   * Keeps which notes with work here are encrypted. This device knows while they're open; after a sign-out, or while it's
   * locked, it doesn't, and their words must not go out as they are.
   */
  private noteSealed(state: SyncState) {
    const router = activeRouter();
    const spaces = router?.spaces;
    if (!spaces && !state.sealedNotes && !state.sealedKept && !state.placed) return;
    const kept = state.sealedKept ?? {};
    const work = new Set([...state.pending, ...state.inflight].map(noteOf));
    const placed: Record<string, string> = {};
    for (const id of work) {
      const at = state.placed?.[id] ?? (router && (router as unknown) === this.client && !spaces!.document(id) ? router.placeSeen(id) : undefined);
      if (at) placed[id] = at;
    }
    if (Object.keys(placed).length) state.placed = placed;
    else delete state.placed;
    // (What was refused for good here doesn't count: what's written in that note from then on is an ordinary note's.)
    for (const x of [...state.conflicts, ...state.errors.filter((e) => e.code !== sync.UNSEALED)]) if (x.documentId) work.add(x.documentId);
    const sealed: Record<string, string | null> = {};
    for (const id of work) {
      if (id in (state.sealedNotes ?? {})) sealed[id] = state.sealedNotes![id]!;
      else if (spaces?.isSealed(id)) sealed[id] = spaces.document(id)?.scope ?? null;
      // (Its lines here were an encrypted note's, and nothing here says it's an ordinary one since.)
      else if (id in kept && !spaces?.document(id)) sealed[id] = kept[id]!;
    }
    if (Object.keys(sealed).some((id) => !(id in kept))) state.sealedKept = { ...kept, ...sealed };
    if (Object.keys(sealed).length) state.sealedNotes = sealed;
    else delete state.sealedNotes;
  }

  /** What becomes of an op of a note that was encrypted when it was written; "seal" for any other's. */
  private sealing(op: SyncOp, undecided = (id: string) => this.isUndecided(id)): Sealing {
    const router = activeRouter();
    const id = noteOf(op);
    if (!this.isSealedNote(id)) {
      if (!carriesWords(op)) return "seal";
      return undecided(id) ? "wait" : "seal";
    }
    // (A change with no words in it needs no key: it goes once it's certain that nothing here has one.)
    const certain = (what: Sealing) => (what === "wait" || carriesWords(op) ? what : "seal");
    if (this.turnedPlain.has(id)) return certain("never");
    if (!router || (router as unknown) !== this.client) return certain(!router && accountUnencrypted() ? "never" : "wait");
    // A note made here goes as its page above, or its own create, does: the router knows neither before that.
    let about = op;
    for (let depth = 0; depth < 20; depth++) {
      const id = about.kind === "document.create" ? about.document.parentDocumentId : noteOf(about);
      const create = [...this.state.inflight, ...this.state.pending].find((o) => o.kind === "document.create" && o.document.id === id);
      if (!create) break;
      about = create;
    }
    // (And one in a folder that's still on its way waits for that, not for a key.)
    if (this.hold?.(about)) return "seal";
    return certain(placeGone(router.sealing(about, this._scope), this.sealedScope(noteOf(about)), this.workspaces));
  }

  /** Whether this device can't tell yet if a note is encrypted. What's written in it waits for that, and nothing else does. */
  isUndecided(documentId: string, creates = this.creates()): boolean {
    if (this.isUnsure(documentId)) return true;
    const router = activeRouter();
    if (!router || (router as unknown) !== this.client || this.isSealedNote(documentId)) return false;
    // (A note made here is where its own create says.)
    return router.placing(creates.get(documentId) ?? documentId, this._scope) === null;
  }

  private creates(): Map<string, SyncOp> {
    return new Map([...this.state.pending, ...this.state.inflight].flatMap((op) => (op.kind === "document.create" ? [[op.document.id, op] as const] : [])));
  }

  /** `isUndecided`, asked once a note: for going through the whole queue. */
  private undecidedOnce(): (documentId: string) => boolean {
    const creates = this.creates();
    const known = new Map<string, boolean>();
    return (id) => {
      const had = known.get(id);
      if (had !== undefined) return had;
      const now = this.isUndecided(id, creates);
      known.set(id, now);
      return now;
    };
  }

  /** Notes with changes from when they were encrypted, whose lines the server has readable now. */
  private turnedPlain = new Set<string>();

  /** The scope key of an ordinary note with changes here, if that was known when they were written. */
  placedIn(documentId: string): string | undefined {
    return this.state.placed?.[documentId];
  }

  /** Whether the note's lines or changes here are from a build that didn't say if it was encrypted, and that isn't known yet. */
  isUnsure(documentId: string): boolean {
    return this.state.unsure?.includes(documentId) ?? false;
  }

  /** What an earlier build saved doesn't say which notes were encrypted. */
  private markEarlier(marked: boolean) {
    const state: SyncState = { ...this.state, marked: true };
    // (A library on this device has no encrypted notes.)
    if (!marked && !localApiOf(this.client)) {
      const asked = [...state.errors, ...state.conflicts].map((x) => x.documentId ?? (x as { document?: { id: string } }).document?.id);
      const notes = new Set([...Object.values(state.blocks).map((e) => e.documentId), ...state.pending.map(noteOf), ...asked.filter((id) => id !== undefined)]);
      const unsure = [...notes].filter((id) => this.sealedHere(id) === undefined);
      if (unsure.length) state.unsure = unsure;
    }
    this.state = state;
  }

  private linesDropped = false;

  /** Learns what those notes are, from what this device has synced. In an account with encryption, idle lines of the rest go. */
  private settleUnsure() {
    const unsure = this.state.unsure;
    if (!unsure) return;
    const router = activeRouter();
    if (router ? (router as unknown) !== this.client || !router.placesKnown() : !accountUnencrypted()) return;
    const left: string[] = [];
    const drop: string[] = [];
    const sealed: Record<string, string | null> = {};
    for (const id of unsure) {
      const create = this.state.pending.find((op) => op.kind === "document.create" && op.document.id === id);
      const plain = router ? router.isPlain(id, create, this._scope) : true;
      if (plain) continue;
      drop.push(id);
      if (plain === false) sealed[id] = router!.spaces.document(id)?.scope ?? null;
      else left.push(id);
    }
    // (Once: what is shown from this device's own copy after that waits like the rest.)
    const blocks = this.linesDropped ? this.state.blocks : this.withoutIdle(drop);
    this.linesDropped = true;
    if (left.length === unsure.length && blocks === this.state.blocks) return;
    const { unsure: _unsure, ...state } = this.state;
    this.commit({ ...state, blocks, ...(left.length ? { unsure: left } : {}), sealedKept: { ...state.sealedKept, ...sealed } });
  }

  /** The blocks without these notes' lines, except those something waiting is about (`which` narrows it down). */
  private withoutIdle(notes: readonly string[], which: (block: WireBlock) => boolean = () => true): SyncState["blocks"] {
    const s = this.state;
    const waiting = new Set([
      ...[...s.pending, ...s.inflight].flatMap((op) => (op.kind === "block.upsert" ? [op.block.id] : "blockId" in op ? [op.blockId] : [])),
      ...s.conflicts.map((c) => c.blockId),
      ...s.errors.flatMap((e) => (e.block ? [e.block.id] : [])),
    ]);
    const gone = notes.flatMap((id) => this.blockIdsOf(s.blocks, id).filter((b) => !waiting.has(b) && which(s.blocks[b]!.block)));
    if (!gone.length) return s.blocks;
    const blocks = { ...s.blocks };
    for (const id of gone) delete blocks[id];
    return blocks;
  }

  /** The server's lines of a note say whether it's encrypted: they come sealed (or opened by the router), or readable. */
  private learn(documentId: string, rows: readonly WireBlock[]) {
    const spaces = activeRouter()?.spaces;
    const come = rows.some(isSealedRow);
    if (come || spaces?.isSealed(documentId)) {
      this.turnedPlain.delete(documentId);
      // What's here the other way round goes: the revisions are the same, so nothing else would replace it.
      const blocks = this.withoutIdle([documentId], (b) => isSealedRow(b) !== come);
      const known = this.sealedHere(documentId) !== undefined && !this.isUnsure(documentId);
      if (come) void (this.savedOn as Awaited<ReturnType<typeof localDb>> | null)?.delete("blocks", documentId).catch(() => undefined);
      if (known && blocks === this.state.blocks) return;
      this.commit({ ...this.state, blocks, unsure: this.sureOf(documentId), sealedKept: { ...this.state.sealedKept, [documentId]: this.sealedHere(documentId) ?? spaces?.document(documentId)?.scope ?? null } });
      return;
    }
    // (A note with no lines says nothing by them.)
    if (!rows.length && !spaces?.document(documentId) && !accountUnencrypted()) return;
    if (this.isUnsure(documentId)) this.commit({ ...this.state, unsure: this.sureOf(documentId) });
    if (this.isSealedNote(documentId)) {
      if (!this.turnedPlain.has(documentId)) this.scheduleFlush(0);
      this.turnedPlain.add(documentId);
    } else this.forgetKept([documentId]);
  }

  private sureOf(documentId: string): string[] | undefined {
    const left = this.state.unsure?.filter((id) => id !== documentId);
    return left?.length ? left : undefined;
  }

  /** The workspaces this person is in; null while that isn't known. */
  private workspaces: ReadonlySet<string> | null = null;

  setWorkspaces(ids: readonly string[] | null) {
    this.workspaces = ids && new Set(ids);
    if (this.state.sealedNotes) this.scheduleFlush(0);
  }

  /**
   * Refuses the changes that can't ever be sealed. Their words are kept in the refused changes, and nowhere else: the
   * lines here are the server's again, so nothing done with them later can send the words from there.
   */
  private refuseUnsealable() {
    if (!this.state.sealedNotes || this.state.inflight.length) return;
    const certain = () => new Map(this.state.pending.flatMap((op) => {
      const what = this.sealing(op);
      return refusedFor(what) ? [[op, what] as const] : [];
    }));
    const notes = new Set([...certain().keys()].map(noteOf));
    if (!notes.size) return;
    // What's being typed in them is theirs too. (Not under someone's hands: it's asked again shortly.)
    let busy = false;
    for (const documentId of notes) {
      const event = { type: "settle" as const, documentId, busy: false };
      this.emit(event);
      busy ||= event.busy;
    }
    if (busy) return this.scheduleFlush(1000);
    const refused = certain();
    const why = new Map([...refused].map(([op, what]) => [noteOf(op), UNSEALABLE[what as keyof typeof UNSEALABLE]]));
    const unmade = new Set([...refused.keys()].flatMap((op) => (op.kind === "document.create" ? [op.document.id] : [])));
    // A move beside a title goes on without it; what a note that's never made has besides words, goes with it.
    const pending = this.state.pending.flatMap((op): SyncOp[] => {
      if (!refused.has(op)) return unmade.has(noteOf(op)) ? [] : [op];
      if (op.kind !== "document.update") return [];
      const { folderId, parentDocumentId } = op.patch;
      const move = { ...(folderId !== undefined ? { folderId } : {}), ...(parentDocumentId !== undefined ? { parentDocumentId } : {}) };
      return Object.keys(move).length ? [{ ...op, patch: move }] : [];
    });
    const results = [...refused.keys()].map((op) => ({ opId: op.opId, status: "rejected" as const, error: { code: sync.UNSEALED, message: why.get(noteOf(op))! } }));
    const next = sync.applyResults({ ...this.state, inflight: [...refused.keys()], pending }, results, { refile: false });
    // The note's other words here go the same way: what was refused before, and what's in question.
    const asked = next.conflicts.filter((c) => notes.has(c.documentId) && c.reason !== "edited");
    next.errors = [
      ...next.errors.map((e) => (notes.has(e.documentId ?? e.document?.id ?? "") ? { ...e, code: sync.UNSEALED, message: why.get(e.documentId ?? e.document!.id) ?? e.message } : e)),
      ...asked.map((c) => ({ opId: c.id, code: sync.UNSEALED, message: why.get(c.documentId), documentId: c.documentId, blockType: c.client.type, block: c.client, revertedTo: null })),
    ];
    next.conflicts = next.conflicts.filter((c) => !notes.has(c.documentId));
    next.uploads = next.uploads.map((u) => (notes.has(u.documentId) ? { ...u, refused: why.get(u.documentId) } : u));
    this.commit(next);
    this.forgetWords(next.errors.flatMap((e) => (e.block && notes.has(e.documentId ?? "") ? [[e.documentId!, e.block.id] as const] : [])), notes);
    // (Not for someone who was taken out of it: it's as encrypted as it was.)
    this.forgetKept([...notes].filter((id) => why.get(id) !== UNSEALABLE.access));
    for (const id of notes) this.turnedPlain.delete(id);
  }

  /** These notes are ordinary ones from now on. */
  private forgetKept(ids: readonly string[]) {
    if (!ids.some((id) => id in (this.state.sealedKept ?? {}))) return;
    this.commit({ ...this.state, sealedKept: Object.fromEntries(Object.entries(this.state.sealedKept!).filter(([id]) => !ids.includes(id))) });
  }

  /** The blocks here that hold words the server doesn't have, back to what it has (or gone, until it's heard from). */
  private forgetWords(lines: readonly (readonly [documentId: string, blockId: string])[], notes: ReadonlySet<string>) {
    const waiting = new Set(this.state.pending.flatMap((op) => (op.kind === "block.upsert" ? [op.block.id] : op.kind === "block.delete" ? [op.blockId] : [])));
    const blocks = { ...this.state.blocks };
    for (const [, id] of lines) if (!waiting.has(id)) delete blocks[id];
    this.commit({ ...this.state, blocks });
    for (const id of notes) {
      const rows = this.lastRows.get(id);
      if (rows) this.reconcileDocument(id, rows, { saved: true });
      this.emit({ type: "refused", documentId: id });
      this.emit({ type: "remote", documentId: id });
    }
  }

  /** The server's blocks of the notes last heard from, as they came. */
  private lastRows = new Map<string, WireBlock[]>();

  /** Files whose notes can't take them any more, for the uploader to offer back. */
  refusedUploads(): { uploadId: string; message: string }[] {
    return this.state.uploads.flatMap((u) => (u.refused ? [{ uploadId: u.uploadId, message: u.refused }] : []));
  }

  /** The uploader is done with a refused file. */
  letGoUpload(uploadId: string) {
    this.commit({ ...this.state, uploads: this.state.uploads.filter((u) => u.uploadId !== uploadId) });
  }

  /** Whether a note with work here was encrypted when that was written. */
  isSealedNote(documentId: string): boolean {
    return documentId in (this.state.sealedNotes ?? {});
  }

  /** The place of a note whose words here are an encrypted note's (null: not known which); undefined for any other. */
  sealedHere(documentId: string): string | null | undefined {
    const { sealedNotes, sealedKept } = this.state;
    return sealedNotes && documentId in sealedNotes ? sealedNotes[documentId] : sealedKept?.[documentId];
  }

  /** Where an encrypted note with work here was (its scope key), if that's known. */
  sealedScope(documentId: string): string | null {
    return this.state.sealedNotes?.[documentId] ?? null;
  }

  /**
   * Commits that come in a burst (a document's rows arriving, a flush round, a paste) share one save a moment
   * later instead of one each. Nothing waits on it longer than that: `persisted()` saves at once, and so does
   * hiding or closing the page.
   */
  private unsaved = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * The last save to IndexedDB failed: changes are kept in the journal as well until one succeeds, which is tried again
   * by itself (sooner at first, then every half minute).
   */
  private saveFailed = false;
  private saveRetry = 0;
  /** The connection the last save went over: a new one may lead to a database that was deleted meanwhile. */
  private savedOn: unknown = null;
  /** The journal couldn't be written (no room there either). */
  private journalFailed = false;

  private journal() {
    if (isForgotten(this.accountKey)) return;
    this.journalFailed = !writeJournal(journalKey(this.accountKey, ownTab()), this.state, this.journalClosing, this.others ? [...this.settled] : null);
  }

  /** What waits here is only in this tab's memory: the device couldn't store it, and it isn't getting to the server. */
  notKept(): boolean {
    return this.saveFailed && this.journalFailed && this.pendingCount() > 0 && (this.state.connection === "offline" || this.lastError !== null);
  }

  /** Why nothing is being taken by the server, in its words; null while it is (or it can't be reached). */
  refusedBecause(): string | null {
    if (!this.pendingCount()) return null;
    if (this.refusal) return this.refusal;
    // (For a note that may be an ordinary one, only while there's something to unlock.)
    const locked = activeRouter()?.isLocked?.() ?? false;
    if (!this.state.sealedNotes && !locked) return null;
    const undecided = this.undecidedOnce();
    return this.state.pending.some((op) => (locked || this.isSealedNote(noteOf(op))) && this.sealing(op, undecided) === "wait") ? "Waiting to unlock your encrypted notes." : null;
  }
  /** The blocks as the last save wrote them (each one a record of its own); null when every block must be written. */
  private savedBlocks: SyncState["blocks"] | null = null;

  private writeState() {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.unsaved || isForgotten(this.accountKey)) return;
    this.unsaved = false;
    const snapshot = this.state;
    // Only the blocks that changed since the last save: the reducers replace an entity when they change it,
    // so an unchanged one is the same object.
    const saved = this.savedBlocks;
    this.savedBlocks = snapshot.blocks;
    const takenIn = this.takenIn;
    this.takenIn = [];
    this.persistChain = this.persistChain
      .then(async () => {
        // A save another tab holds up may never end: the journal has the changes soon, and it's given up in time.
        let late = false;
        const slow = setTimeout(() => {
          this.saveFailed = true;
          this.journal();
        }, SLOW_SAVE);
        try {
          await withTimeout(this.save(snapshot, saved, () => late), SAVE_TIMEOUT);
        } finally {
          late = true;
          clearTimeout(slow);
        }
        this.dropTakenIn(takenIn);
        if (!this.saveFailed) return;
        this.saveFailed = false;
        this.saveRetry = 0;
        if (!this.journaling && !this.others) removeJournal(journalKey(this.accountKey, ownTab()));
        this.emit({ type: "state" });
      })
      .catch(() => {
        // Not saved: the next save writes every block again, over a new connection.
        this.savedBlocks = null;
        this.unsaved = true;
        this.saveFailed = true;
        this.takenIn.unshift(...takenIn);
        dropLocalDb(this.accountKey);
        // Replaced (another account opened): no more tries, so the journal is left for this account's next opening.
        if (!this.unwatch) this.journalClosing = true;
        this.journal();
        this.emit({ type: "state" });
        if (typeof window === "undefined" || !this.unwatch) return;
        this.saveTimer ??= setTimeout(() => this.writeState(), Math.min(30_000, 1000 * 2 ** this.saveRetry++));
      });
  }

  /** One save: the blocks that differ from `saved`, or every block where that isn't what the database holds. */
  private async save(snapshot: SyncState, saved: SyncState["blocks"] | null, late: () => boolean) {
    const db = await localDb(this.accountKey);
    if (late() || isForgotten(this.accountKey)) throw new Error("late");
    if (this.savedOn !== db) saved = null;
    const changed: string[] = [];
    const removed: string[] = [];
    if (snapshot.blocks !== saved) {
      for (const id in snapshot.blocks) if (!saved || saved[id] !== snapshot.blocks[id]) changed.push(id);
      if (saved) for (const id in saved) if (!(id in snapshot.blocks)) removed.push(id);
    }
    const tx = db.transaction(["syncState", "meta"], "readwrite");
    const meta = tx.objectStore("meta");
    await Promise.all([
      // The first save (or one after a failed save) writes every block, in place of whatever was there.
      ...(saved ? [] : [meta.delete(syncBlockKeys())]),
      ...changed.map((id) => meta.put(snapshot.blocks[id], SYNC_BLOCK_PREFIX + id)),
      ...removed.map((id) => meta.delete(SYNC_BLOCK_PREFIX + id)),
      tx.objectStore("syncState").put({ ...snapshot, blocks: {}, pending: signed(snapshot.pending), inflight: signed(snapshot.inflight) }, ACCOUNT_SYNC_KEY),
      tx.done,
    ]);
    this.savedOn = db;
  }

  /** Resolves once everything committed so far is on disk. */
  persisted(): Promise<void> {
    this.writeState();
    return this.persistChain;
  }

  status() {
    const s = sync.syncStatus(this.state);
    if (s !== "conflict" && this.notKept()) return "error";
    // Nothing moves but files with no room for them: not "Saving" for as long as that takes.
    if (s === "saving" && this.storageFull() && this.state.pending.every((op) => op.kind === "block.upsert" && op.blockedBy)) return "error";
    // Keystrokes still being debounced by an editor are not saved yet either.
    return s === "saved" && this.editing.size ? "saving" : s;
  }

  /** An editor has (or no longer has) local changes it hasn't handed to the engine yet. */
  setEditing(key: string, unflushed: boolean) {
    if (unflushed === this.editing.has(key)) return;
    if (unflushed) this.editing.add(key);
    else this.editing.delete(key);
    this.emit({ type: "state" });
  }

  pendingCount(): number {
    return this.state.pending.length + this.state.inflight.length;
  }

  // ------------------------------------------------------------------ local changes

  /**
   * `baseRevision`: the version the edit was made on, when the caller knows it's older than the one held (see
   * `unshownRevision`).
   */
  upsertBlock(documentId: string, edited: WireBlock, fields: ChangedField[], baseRevision?: number | null) {
    // What the server would refuse (and the edit be lost) is repaired first, keeping the words: a link like
    // www.example.com, an uneven table row, a wrong colour (editor-schema repairWireBlock).
    const { block, repaired, issues } = repairWireBlock(edited);
    if (repaired || issues.length) console.warn("[folevi] block repaired before saving", { blockId: block.id, type: block.type, issues: issues.map((i) => `${i.path}: ${i.message}`) });
    // A block with an open conflict keeps the person's own version in the conflict (that's what the editor
    // shows, and what "Keep mine" saves) until they choose: queuing it would overwrite the other version unseen.
    const at = this.openConflictIndex(block.id);
    if (at >= 0) {
      const conflicts = [...this.state.conflicts];
      const { revision: _revision, ...client } = block;
      conflicts[at] = { ...conflicts[at]!, client, ...(fields.includes("position") ? { moved: true } : {}) };
      this.commit({ ...this.state, conflicts });
      return;
    }
    // Undo bringing back a block this device deleted, after "Edited elsewhere" had already brought it back
    // with the other version: the copy is the person's own version, kept beside theirs, so the question of
    // whether to keep the block is answered.
    if (!this.state.blocks[block.id]) {
      const key = contentOf(block);
      const kept = this.state.conflicts.findIndex(
        (c) => c.reason === "edited" && c.documentId === documentId && contentOf(c.client) === key && this.state.blocks[c.blockId]?.deleted === false,
      );
      if (kept >= 0) this.commit({ ...this.state, conflicts: this.state.conflicts.filter((_, i) => i !== kept) });
    }
    // Blocks whose attachment is still uploading are held back until the upload finishes.
    const upload = this.state.uploads.find((u) => u.blockId === block.id && u.state !== "done");
    this.commit(sync.localUpsert(this.state, { opId: ulid(), documentId, block, fields, blockedBy: upload?.uploadId, baseRevision }));
    this.scheduleFlush(this.blockSaveDelay(documentId));
  }

  queueUpload(documentId: string, blockId: string, uploadId: string) {
    this.commit(sync.queueUpload(this.state, { uploadId, documentId, blockId }));
  }

  /** Uploads this tab has had a record of: one that's gone since was let go here (its block deleted, or it's done). */
  private uploadsSeen = new Set<string>();

  hadUpload(uploadId: string): boolean {
    return this.uploadsSeen.has(uploadId);
  }

  uploadFailed(uploadId: string, why?: { storageFull?: boolean }) {
    this.commit(sync.uploadFailed(this.state, uploadId, why));
  }

  uploadCompleted(uploadId: string, fileId: string) {
    const record = this.state.uploads.find((u) => u.uploadId === uploadId);
    this.commit(sync.uploadCompleted(this.state, { uploadId, fileId }));
    if (record) this.emit({ type: "upload-complete", blockId: record.blockId, documentId: record.documentId, fileId });
    this.scheduleFlush(0);
  }

  /** Drops a stuck upload and the block waiting on it (e.g. the file can't be read any more). */
  abandonUpload(uploadId: string) {
    const record = this.state.uploads.find((u) => u.uploadId === uploadId);
    if (!record) return;
    const next = { ...this.state, uploads: this.state.uploads.filter((u) => u.uploadId !== uploadId) };
    this.commit(sync.localDelete(next, { opId: ulid(), documentId: record.documentId, blockId: record.blockId }));
    // The note's open editor takes the block out too (it used to keep a dead "unavailable" block until the
    // note was opened again, and a caption written on it was refused on save).
    this.emit({ type: "remote", documentId: record.documentId });
  }

  /** Notes someone else has open right now (from presence): their block edits are sent sooner. */
  private shared = new Set<string>();

  /**
   * Says whether someone else is in this note. Alone, block edits are batched for BLOCK_SAVE_DELAY (fewer
   * writes while typing); with company they go after SHARED_SAVE_DELAY so the others see the typing almost
   * as it happens. Anything already waiting is sent on the shorter delay at once.
   */
  setShared(documentId: string, shared: boolean) {
    if (shared === this.shared.has(documentId)) return;
    if (shared) this.shared.add(documentId);
    else this.shared.delete(documentId);
    if (shared && this.state.pending.some((op) => "documentId" in op && op.documentId === documentId)) this.scheduleFlush(SHARED_SAVE_DELAY);
  }

  private blockSaveDelay(documentId: string): number {
    return this.shared.has(documentId) ? SHARED_SAVE_DELAY : BLOCK_SAVE_DELAY;
  }

  /** Blocks deleted on this device (in this session): only these come back when the person undoes. */
  private deletedHere = new Set<string>();

  /** The block's open conflict that keeps a version of the person's own (not "edited": that one was deleted here). */
  private openConflictIndex(blockId: string): number {
    return this.state.conflicts.findIndex((c) => c.blockId === blockId && c.reason !== "edited");
  }

  deleteBlock(documentId: string, blockId: string, baseRevision?: number | null) {
    // Deleting it again after "Edited elsewhere" brought it back: that question is answered.
    if (this.state.conflicts.some((c) => c.blockId === blockId && c.reason === "edited")) {
      this.commit({ ...this.state, conflicts: this.state.conflicts.filter((c) => !(c.blockId === blockId && c.reason === "edited")) });
    }
    // Deleting a block with an open conflict settles it: if the other version was a delete too, nothing's left to do.
    const at = this.openConflictIndex(blockId);
    if (at >= 0) {
      const record = this.state.conflicts[at]!;
      this.commit({ ...this.state, conflicts: this.state.conflicts.filter((_, i) => i !== at) });
      if (record.reason === "deleted" || this.state.blocks[blockId]?.deleted) return;
    }
    this.deletedHere.add(blockId);
    this.commit(sync.localDelete(this.state, { opId: ulid(), documentId, blockId, baseRevision }));
    this.scheduleFlush(this.blockSaveDelay(documentId));
  }

  /**
   * Whether this document's block was deleted by the person on this device, so undoing can bring it back
   * with `restoreBlock`. A block someone else deleted (or one with an open conflict) never is: it comes back
   * only through the conflict's "Keep mine".
   */
  isBlockDeleted(documentId: string, blockId: string): boolean {
    const entity = this.state.blocks[blockId];
    if (!entity?.deleted || entity.documentId !== documentId || !this.deletedHere.has(blockId)) return false;
    return !this.state.conflicts.some((c) => c.blockId === blockId);
  }

  restoreBlock(documentId: string, blockId: string) {
    this.deletedHere.delete(blockId);
    this.commit(sync.localRestore(this.state, { opId: ulid(), documentId, blockId }));
    this.scheduleFlush(this.blockSaveDelay(documentId));
  }

  createDocument(document: WireDocumentCreate): string {
    const opId = ulid();
    // Pin the target scope now; a nested page always follows its parent (server-side).
    // Every note has an icon: a new one starts with a random emoji (shown right away, even offline).
    const withIcon: WireDocumentCreate = document.icon ? document : { ...document, icon: randomNoteEmoji() };
    const routed: WireDocumentCreate = withIcon.parentDocumentId || withIcon.scope || withIcon.workspaceId ? withIcon : { ...withIcon, scope: this._scope };
    const op = { opId, kind: "document.create" as const, document: routed };
    const above = routed.parentDocumentId ?? "";
    const place = activeRouter()?.sealsCreate(op, this._scope) ?? null;
    const sealed = place !== null || this.sealedHere(above) !== undefined;
    const router = activeRouter();
    const at = routed.parentDocumentId ? this.placedIn(above) : (router as unknown) === this.client && router?.placing(op, this._scope) === null ? undefined : scopeIdKey(routed.scope ?? (routed.workspaceId ? { kind: "workspace", workspaceId: routed.workspaceId } : this._scope));
    this.commit({ ...this.state, pending: [...this.state.pending, op], ...(sealed ? { sealedNotes: { ...this.state.sealedNotes, [routed.id]: place ?? this.sealedHere(above) ?? null } } : at ? { placed: { ...this.state.placed, [routed.id]: at } } : {}) });
    this.scheduleFlush();
    return opId;
  }

  /**
   * The newest revision of each document this device's own edits produced. A page's revision (from the server
   * query) can lag a moment behind our last applied edit; basing the next edit on that older revision made the
   * server see a conflict with ourselves and the title snap back to an earlier version while typing.
   */
  private docRevisions = new Map<string, number>();

  updateDocument(documentId: string, patch: WireDocumentPatch, baseRevision: number | null): string {
    const known = this.docRevisions.get(documentId);
    if (baseRevision !== null && known !== undefined && known > baseRevision) baseRevision = known;
    // Coalesce with a queued (not yet sent) update of the same document.
    // (Never with one that was sent already: a resend of it is answered as a replay of what it first carried.)
    const idx = this.state.pending.findIndex((op) => op.kind === "document.update" && op.documentId === documentId && !op.sent);
    if (idx >= 0) {
      const prev = this.state.pending[idx] as Extract<SyncOp, { kind: "document.update" }>;
      const pending = [...this.state.pending];
      pending[idx] = { ...prev, patch: { ...prev.patch, ...patch } };
      this.commit({ ...this.state, pending });
      this.scheduleFlush();
      return prev.opId;
    }
    const opId = ulid();
    this.commit({ ...this.state, pending: [...this.state.pending, { opId, kind: "document.update", documentId, patch, baseRevision }] });
    this.scheduleFlush();
    return opId;
  }

  resolveConflict(conflictId: string, choice: "theirs" | "mine" | "both", newRank?: string) {
    const record = this.state.conflicts.find((c) => c.id === conflictId);
    const documentId = record?.documentId;
    // "Delete anyway" takes what's nested under it too (lines written there meanwhile kept the first delete
    // from going through): each is deleted first, deepest first, so the server sees them all asked for.
    if (record?.reason === "edited" && choice === "mine") {
      const live = this.documentBlocks(record.documentId);
      const under = new Set([record.blockId]);
      const nested: string[] = [];
      for (const { block } of flattenTree(live)) {
        if (block.parentId !== null && under.has(block.parentId)) {
          under.add(block.id);
          nested.push(block.id);
        }
      }
      if (nested.length) this.batch(() => nested.reverse().forEach((id) => this.deleteBlock(record.documentId, id)));
    }
    this.commit(
      sync.resolveConflict(this.state, {
        conflictId,
        choice,
        opId: ulid(),
        newBlockId: choice === "both" ? ulid() : undefined,
        newRank,
      }),
    );
    // The open editor shows the chosen version.
    if (documentId) this.emit({ type: "remote", documentId });
    this.scheduleFlush();
  }

  clearErrors(opIds?: string[]) {
    // An encrypted note's words go with the change they were in: nothing would say any more that they were.
    const lines = this.state.errors.flatMap((e) => (e.block && e.documentId && (!opIds || opIds.includes(e.opId)) && this.isSealedNote(e.documentId) ? [[e.documentId, e.block.id] as const] : []));
    this.commit(sync.clearErrors(this.state, opIds));
    if (lines.length) this.forgetWords(lines, new Set(lines.map(([id]) => id)));
  }

  /**
   * Retry for refused changes: blocks whose content was kept are sent again (with a valid rank where theirs
   * was refused), and the open editor shows them again. Returns how many were sent again. `titles: false` leaves
   * the titles of pages someone else renamed (ours would replace theirs).
   */
  retryRejected(opts?: { titles?: boolean }): number {
    const docs = new Set(this.state.errors.flatMap((e) => (e.block && e.documentId ? [e.documentId] : [])));
    const before = this.state.pending.length;
    const next = sync.retryRejected(this.state, opts);
    if (next.errors.length === this.state.errors.length && next.pending.length === before) return 0;
    this.commit(next);
    for (const documentId of docs) this.emit({ type: "remote", documentId });
    this.scheduleFlush(0);
    return next.pending.length - before;
  }

  // ------------------------------------------------------------------ remote changes

  /** Server rows for one document (subscription). Also drops rows the server no longer has. */
  /** `saved`: the lines are this device's own copy, not the server's answer, so they don't say what the note is now. */
  reconcileDocument(documentId: string, serverBlocks: WireBlock[], from: { saved?: boolean } = {}) {
    if (!from.saved) this.learn(documentId, serverBlocks);
    this.lastRows.delete(documentId);
    this.lastRows.set(documentId, serverBlocks);
    if (this.lastRows.size > 16) this.lastRows.delete(this.lastRows.keys().next().value!);
    let next = sync.remoteUpdates(
      this.state,
      serverBlocks.map((block) => ({ documentId, block, deleted: false })),
    );
    const present = new Set(serverBlocks.map((b) => b.id));
    const outstanding = new Set(
      [...next.pending, ...next.inflight].flatMap((op) =>
        op.kind === "block.upsert" ? [op.block.id] : op.kind === "block.delete" || op.kind === "block.restore" ? [op.blockId] : [],
      ),
    );
    let blocks = next.blocks;
    for (const id of this.blockIdsOf(next.blocks, documentId)) {
      const entity = next.blocks[id]!;
      if (present.has(id) || outstanding.has(id)) continue;
      if (entity.serverRevision === null) continue;
      if (!entity.deleted) {
        if (blocks === next.blocks) blocks = { ...next.blocks };
        blocks[id] = { ...entity, deleted: true };
        // Deleted elsewhere: undo here must not bring it back.
        this.deletedHere.delete(id);
      }
    }
    if (blocks !== next.blocks) next = { ...next, blocks };
    if (next !== this.state) {
      for (const id of this.blockIdsOf(next.blocks, documentId)) {
        if (next.blocks[id] !== this.state.blocks[id] && !this.unshown.has(id)) this.unshown.set(id, this.state.blocks[id]?.serverRevision ?? null);
      }
      this.commit(next);
      this.emit({ type: "remote", documentId });
    }
  }

  /**
   * Blocks a server row changed after the open editor last showed them (it can't take a change while text is
   * being composed with an input method): the revision the editor's copy is based on. An edit the editor saves
   * to one of these is based on that, so the server sees two edits and asks, instead of taking the newer
   * version as seen and overwriting it.
   */
  private unshown = new Map<string, number | null>();

  /** The revision the editor's copy of a block is based on, when it's older than the one held; else undefined. */
  unshownRevision(blockId: string): number | null | undefined {
    return this.unshown.get(blockId);
  }

  /** The editor shows the document as the engine holds it now. */
  markShown(documentId: string) {
    if (!this.unshown.size) return;
    for (const id of this.blockIdsOf(this.state.blocks, documentId)) this.unshown.delete(id);
  }

  /**
   * The document's blocks as the person sees them: a block with an open conflict shows their own version
   * (kept in the conflict, even when the other side deleted it) until they choose.
   */
  documentBlocks(documentId: string): WireBlock[] {
    const { blocks } = this.state;
    const ids = this.blockIdsOf(blocks, documentId);
    const entities = ids.map((id) => blocks[id]!);
    const conflicts = this.state.conflicts.filter((c) => c.documentId === documentId && c.reason !== "edited");
    // The same array while nothing in this document changed, so views can memoize on it.
    const cached = this.documentCache.get(documentId);
    if (cached && sameItems(cached.entities, entities) && sameItems(cached.conflicts, conflicts)) return cached.blocks;
    const mine = new Map<string, WireBlock>();
    // (Two on one block, from two tabs: one at a time, the first, which is the one an edit changes.)
    for (const c of conflicts) if (!mine.has(c.blockId)) mine.set(c.blockId, c.client);
    const out: WireBlock[] = [];
    ids.forEach((id, i) => {
      const own = mine.get(id);
      if (own) {
        out.push(own);
        mine.delete(id);
      } else if (!entities[i]!.deleted) out.push(entities[i]!.block);
    });
    out.push(...mine.values());
    if (this.documentCache.size >= 64) this.documentCache.clear();
    this.documentCache.set(documentId, { entities, conflicts, blocks: out });
    return out;
  }

  private documentCache = new Map<string, { entities: SyncState["blocks"][string][]; conflicts: ConflictRecord[]; blocks: WireBlock[] }>();

  /**
   * Block ids by document for one `state.blocks` map, built once per map (local edits and server rows
   * replace the map, so it's never stale): a note's blocks are found without walking the whole account.
   */
  private byDocument: { blocks: SyncState["blocks"]; ids: Map<string, string[]> } | null = null;

  private blockIdsOf(blocks: SyncState["blocks"], documentId: string): readonly string[] {
    if (this.byDocument?.blocks !== blocks) {
      const ids = new Map<string, string[]>();
      for (const id in blocks) {
        const doc = blocks[id]!.documentId;
        const list = ids.get(doc);
        if (list) list.push(id);
        else ids.set(doc, [id]);
      }
      this.byDocument = { blocks, ids };
    }
    return this.byDocument.ids.get(documentId) ?? [];
  }

  serverRevision(blockId: string): number | null {
    return this.state.blocks[blockId]?.serverRevision ?? null;
  }

  /**
   * Resolves once a document created on this device exists on the server (its queued `document.create`
   * has been acknowledged). Server-only features on a brand-new page (e.g. creating a collection hosted
   * by it) await this instead of failing with "Document not found". Rejects when offline, when the create
   * is rejected, or after `timeoutMs`.
   */
  whenDocumentOnServer(documentId: string, timeoutMs = 20_000): Promise<void> {
    const queued = () => [...this.state.inflight, ...this.state.pending].find((op) => op.kind === "document.create" && op.document.id === documentId);
    const op = queued();
    if (!op) return Promise.resolve();
    if (this.state.connection === "offline") return Promise.reject(new Error("You’re offline. This page needs to sync before you can add that here."));
    return new Promise<void>((resolve, reject) => {
      const done = (error?: Error) => {
        clearTimeout(timer);
        unsubscribe();
        if (error) reject(error);
        else resolve();
      };
      const timer = setTimeout(() => done(new Error("This page hasn’t synced yet. Try again in a moment.")), timeoutMs);
      const unsubscribe = this.subscribe((e) => {
        if (e.type === "document-result" && e.opId === op.opId) {
          if (e.result.status === "applied" || e.result.status === "duplicate") done();
          else done(new Error(e.result.error?.message ?? "This page couldn’t be saved."));
        } else if (e.type === "state" && !queued()) done();
      });
      this.scheduleFlush(0);
    });
  }

  /**
   * Resolves once nothing this device queued for a block (or for the page it's on, while the page itself is
   * new) is still on its way to the server; what's waiting is sent at once instead of after the usual pause.
   * Server features that name a line just typed (a comment on it) await this instead of failing with "Block
   * not found". Rejects when offline, or after `timeoutMs`.
   */
  whenBlockOnServer(documentId: string, blockId: string, timeoutMs = 20_000): Promise<void> {
    const queued = () => this.waitsToSync(documentId, blockId);
    if (!queued()) return Promise.resolve();
    const offline = () => new Error("You’re offline. This line needs to sync before you can do that.");
    if (this.state.connection === "offline") return Promise.reject(offline());
    return new Promise<void>((resolve, reject) => {
      const done = (error?: Error) => {
        clearTimeout(timer);
        unsubscribe();
        if (error) reject(error);
        else resolve();
      };
      const timer = setTimeout(() => done(new Error("This line hasn’t synced yet. Try again in a moment.")), timeoutMs);
      const unsubscribe = this.subscribe((e) => {
        if (e.type !== "state") return;
        if (!queued()) done();
        else if (this.state.connection === "offline") done(offline());
      });
      this.scheduleFlush(0);
    });
  }

  /**
   * Resolves once the server has what was written in these notes (null: anywhere here): a copy is made there, from
   * what it has, and used to miss the last words typed. Other notes' changes get a few seconds (they may be sub-pages
   * of these), but never hold it up, and with null a file still uploading doesn't either. Rejects, with words to show,
   * when offline, after `timeoutMs`, and (unless `copy` is false: a move takes nothing away) when the server refused
   * some of it or it's in question, since the copy would miss that.
   */
  whenSent(documentIds: readonly string[] | null, { timeoutMs = 20_000, copy = true }: { timeoutMs?: number; copy?: boolean } = {}): Promise<void> {
    const named = (id: string) => documentIds === null || documentIds.includes(id);
    const fileOf = (op: SyncOp) => (op.kind === "block.upsert" ? op.blockedBy : undefined);
    const ops = () => [...this.state.inflight, ...this.state.pending];
    /** An encrypted note's change with nothing to seal it: it goes when it can, not soon. */
    const sealed = (op: SyncOp) => this.sealing(op) !== "seal";
    const typing = (all: boolean) => [...this.editing].some((key) => all || named(key.replace(/^title:/, "")));
    const waits = (all: boolean) => typing(all) || ops().some((op) => (sealed(op) ? documentIds !== null && named(noteOf(op)) : fileOf(op) ? copy && documentIds !== null && named(noteOf(op)) : all || named(noteOf(op))));
    /** Only files are left of these notes. */
    const files = () => (!copy || typing(false) || ops().some((op) => named(noteOf(op)) && !fileOf(op)) ? [] : ops().filter((op) => documentIds !== null && named(noteOf(op))).map(fileOf));
    const before = documentIds === null ? new Set([...this.state.conflicts.map((c) => c.id), ...this.state.errors.map((e) => e.opId)]) : null;
    const missing = (): NotSent | null => {
      if (!copy) return null;
      if (this.state.conflicts.some((c) => (before ? !before.has(c.id) : named(c.documentId)))) return "conflict";
      return this.state.errors.some((e) => (before ? !before.has(e.opId) : named(e.documentId ?? ""))) ? "refused" : null;
    };
    const problem = (): NotSent | null => {
      if (this.state.connection === "offline" && waits(false)) return "offline";
      if (documentIds !== null && ops().some((op) => named(noteOf(op)) && sealed(op))) return "encrypted";
      return files().some((id) => this.state.uploads.some((u) => u.uploadId === id && u.full)) ? "storage" : null;
    };
    const settle = (reason: NotSent | null) => (reason ? Promise.reject(notSent(reason)) : Promise.resolve());
    if (!waits(true)) return settle(missing());
    const already = problem();
    if (already) return settle(already);
    return new Promise<void>((resolve, reject) => {
      const done = (reason: NotSent | null) => {
        clearTimeout(timer);
        clearTimeout(others);
        unsubscribe();
        settle(reason).then(resolve, reject);
      };
      const check = () => {
        const stuck = problem();
        if (!waits(patient)) done(missing());
        else if (stuck) done(stuck);
        // (After a failed try, the next one keeps its wait.)
        else if (this.lastError === null) this.scheduleFlush(0);
      };
      let patient = true;
      const others = setTimeout(() => {
        patient = false;
        check();
      }, Math.min(timeoutMs, 5000));
      const timer = setTimeout(() => done(files().length ? "file" : "timeout"), timeoutMs);
      const unsubscribe = this.subscribe((e) => e.type === "state" && check());
      this.scheduleFlush(0);
    });
  }

  /** Files that wait for room in the person's storage. */
  storageFull(): number {
    return this.state.uploads.filter((u) => u.full).length;
  }

  /**
   * Whether something this device queued for a block (or, with no block, for nothing but the page's own
   * create) hasn't reached the server yet: a change in the outbox that names it (a comment on it) waits.
   */
  waitsToSync(documentId: string, blockId: string | null): boolean {
    return [...this.state.inflight, ...this.state.pending].some((op) =>
      op.kind === "block.upsert"
        ? op.block.id === blockId
        : op.kind === "block.delete" || op.kind === "block.restore"
          ? op.blockId === blockId
          : op.kind === "document.create" && op.document.id === documentId,
    );
  }

  /**
   * Ops that wait for a change outside the engine (see `setHold`), and everything that needs the page they
   * create. They stay in the queue, in their places, and go with the first flush after they're let go.
   */
  private hold: ((op: SyncOp) => boolean) | null = null;

  /**
   * Holds back ops that name something still waiting in the outbox (a note filed in a folder made offline,
   * a page under a row added offline): sent before it, the server would refuse them as not found.
   */
  setHold(hold: ((op: SyncOp) => boolean) | null) {
    this.hold = hold;
  }

  /** The ops `hold` keeps back now: the ones it names, and the ops on (or under) pages whose create it keeps. */
  private heldOps(): Set<SyncOp> {
    const held = new Set<SyncOp>();
    const sealed = this.state.sealedNotes !== undefined || this.state.unsure !== undefined || (activeRouter() as unknown) === this.client;
    if (!this.hold && !sealed) return held;
    const pages = new Set<string>();
    const undecided = this.undecidedOnce();
    for (const op of this.state.pending) {
      const page = op.kind === "document.create" ? op.document.parentDocumentId : op.documentId;
      // (An encrypted note's change, where nothing can seal it yet.)
      const unsealed = sealed && this.sealing(op, undecided) !== "seal";
      if (!unsealed && !this.hold?.(op) && !(page && pages.has(page))) continue;
      held.add(op);
      if (op.kind === "document.create") pages.add(op.document.id);
    }
    return held;
  }

  hasLocalWork(documentId: string): boolean {
    return [...this.state.pending, ...this.state.inflight].some((op) => ("documentId" in op ? op.documentId === documentId : false));
  }

  // ------------------------------------------------------------------ network

  setOnline(online: boolean) {
    const next = sync.setConnection(this.state, online ? "online" : "offline");
    if (next !== this.state) this.commit(next);
    if (online) this.scheduleFlush(0);
  }

  authRefreshed() {
    this.commit(sync.authRefreshed(this.state));
    this.scheduleFlush(0);
  }

  /** When the scheduled flush runs; an earlier request moves it sooner, a later one leaves it. */
  private flushAt = 0;

  scheduleFlush(delay = 150) {
    const at = Date.now() + delay;
    if (this.retryTimer) {
      if (this.flushAt <= at) return;
      clearTimeout(this.retryTimer);
    }
    this.flushAt = at;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.flush();
    }, delay);
  }

  async flush(): Promise<void> {
    if (this.flushing) return;
    this.flushing = true;
    // Whether the rounds below ran out with more to send (a very long paste, a long time offline).
    let more = false;
    try {
      this.settleUnsure();
      this.refuseUnsealable();
      for (let rounds = 0; ; rounds++) {
        if (rounds === 20) {
          more = true;
          break;
        }
        // As many as the server takes in one request (MAX_BATCH): a big paste saves in fewer round trips.
        const held = this.heldOps();
        const from = held.size ? { ...this.state, pending: this.state.pending.filter((op) => !held.has(op)) } : this.state;
        const taken = sync.takeBatch(from, 100);
        if (taken === from || taken.inflight.length === 0) break;
        // What's held goes back in its place (the batch keeps the others as they were, in order).
        const order = new Map(this.state.pending.map((op, i) => [op, i]));
        const batched = held.size ? { ...taken, pending: [...taken.pending, ...held].sort((a, b) => order.get(a)! - order.get(b)!) } : taken;
        this.commit(batched);
        await this.persisted();
        let results: (OpResult & { document?: unknown })[];
        try {
          // (With no router in between, nothing seals: the last look before it leaves.)
          if ((activeRouter() as unknown) !== this.client) assertSealed(batched.inflight, (id) => this.isSealedNote(id) || this.isUnsure(id));
          results = (await withTimeout(
            this.client.mutation(api.sync.push, { scope: this._scope, deviceId: this.deviceId, ops: batched.inflight.map(wireOp) as never }),
            45_000,
          )) as (OpResult & { document?: unknown })[];
        } catch (error) {
          const data = error instanceof ConvexError ? (error.data as { code?: string; message?: string } | undefined) : undefined;
          const code = data?.code;
          this.lastError = code ?? "network";
          this.refusal = code && code !== "rate_limited" && code !== "e2ee_busy" ? (data?.message ?? null) : null;
          if (code === "unauthenticated" || code === "profile_missing") this.commit(sync.batchFailed(this.state, "unauthenticated"));
          else if (!code) this.commit(sync.batchFailed(this.state, navigator.onLine ? "server" : "network"));
          else this.commit(sync.batchFailed(this.state, "server"));
          this.retryDelay = Math.min(this.retryDelay * 2, 60_000);
          if (code !== "unauthenticated") this.scheduleFlush(this.retryDelay);
          return;
        }
        this.retryDelay = 1000;
        this.lastError = null;
        this.refusal = null;
        let next = sync.applyResults(this.state, results, { refile: !activeRouter() });
        for (const r of results) {
          const op = batched.inflight.find((o) => o.opId === r.opId);
          if (!op || (op.kind !== "document.create" && op.kind !== "document.update")) continue;
          // Rebase queued title/style edits onto the revision we just produced (never conflict with ourselves).
          if (r.status === "applied" || r.status === "duplicate") {
            const docId = op.kind === "document.create" ? op.document.id : op.documentId;
            if (typeof r.revision === "number") this.docRevisions.set(docId, Math.max(r.revision, this.docRevisions.get(docId) ?? 0));
            next = {
              ...next,
              pending: next.pending.map((p) => (p.kind === "document.update" && p.documentId === docId && !p.apart ? { ...p, baseRevision: r.revision ?? p.baseRevision } : p)),
            };
          }
          this.emit({ type: "document-result", opId: r.opId, result: r });
        }
        this.commit(next);
        // A block change the server didn't take as sent (a conflict, a rejection, a normalised value) leaves the
        // engine holding a different version than the editor shows: tell the open editor to re-read it.
        const touched = new Set<string>();
        for (const r of results) {
          if (r.status === "applied" && !r.normalized) continue;
          if (r.status === "duplicate") continue;
          const op = batched.inflight.find((o) => o.opId === r.opId);
          if (op && (op.kind === "block.upsert" || op.kind === "block.delete" || op.kind === "block.restore")) touched.add(op.documentId);
        }
        for (const documentId of touched) this.emit({ type: "remote", documentId });
      }
    } finally {
      this.flushing = false;
      // The rest goes in a turn of its own (it used to wait, showing "Saving", for the next edit or reconnect).
      if (more) this.scheduleFlush(0);
    }
  }
}

type NotSent = "encrypted" | "offline" | "timeout" | "file" | "storage" | "conflict" | "refused";
const NOT_SENT: Record<NotSent, string> = {
  encrypted: "This note is encrypted. Unlock your encrypted notes first, so its changes can sync.",
  offline: "You’re offline. This note needs to sync before you can do that.",
  timeout: "This note hasn’t synced yet. Try again in a moment.",
  file: "A file in this note is still uploading. Try again when it’s done.",
  storage: "Your storage is full, so a file in this note can’t upload. Make some room first.",
  conflict: "This note was changed in two places. Choose what to keep first, or a copy would miss it.",
  refused: "Some changes to this note weren’t saved, so a copy would miss them. Check the sync status first.",
};

/** Why `whenSent` gave up, with words to show (as a server's refusal carries them). */
const notSent = (code: NotSent): Error => Object.assign(new Error(NOT_SENT[code]), { data: { code, message: NOT_SENT[code] } });

/** The note an op is about. */
/** A line of an encrypted note as the server has it: nothing in it can be read. */
const isSealedRow = (block: WireBlock): boolean => (block.type as string) === "sealed";

const noteOf = (op: SyncOp): string => (op.kind === "document.create" ? op.document.id : op.documentId);

/** An op as the server takes it (without what only this device keeps about it). */
function wireOp(op: SyncOp): SyncOp {
  const { sent: _sent, by: _by, apart: _apart, ...rest } = op;
  return rest as SyncOp;
}

const contentOf = (b: Pick<WireBlock, "type" | "text" | "props">) => canonicalJson({ t: b.type, x: b.text, p: b.props });

/**
 * How long block edits wait to be sent, so typing goes to the server as one save every few seconds rather
 * than one a second (each save re-runs the open note's queries). They're on this device (IndexedDB) at once;
 * page and title changes, uploads and reconnecting still send straight away, and so does hiding the page.
 */
const BLOCK_SAVE_DELAY = 2_500;
/** Block edits in a note someone else has open: sent quickly so they see the typing. */
const SHARED_SAVE_DELAY = 400;

/** How long a commit may wait for others to share its save (see `writeState`). */
const SAVE_DELAY = 100;
/** A save still running after this is journaled as well; after SAVE_TIMEOUT it's given up and tried anew. */
const SLOW_SAVE = 1000;
const SAVE_TIMEOUT = 10_000;

const sameItems = <T>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((x, i) => x === b[i]);

const journalPrefix = (accountKey: string) => `folevi:sync-journal:${accountKey}:`;
const journalKey = (accountKey: string, tab: string) => `${journalPrefix(accountKey)}${tab}`;

/** This tab's id: kept in sessionStorage, so a reload is the same tab and reads its own journal back. */
function tabId(): string {
  try {
    let id = sessionStorage.getItem("folevi:tab-id");
    if (!id) {
      id = ulid();
      sessionStorage.setItem("folevi:tab-id", id);
    }
    return id;
  } catch {
    return "tab";
  }
}

const tabLock = (id: string) => `folevi:tab:${id}`;
const TAKEOVER_DELAY = 3000;
let claimedTab: Promise<string> | null = null;
let currentTab: string | null = null;
const ownTab = () => currentTab ?? tabId();

/**
 * Claims this tab's id with a Web Lock held for the page's life. A duplicated tab inherits the original's
 * sessionStorage (and so its id): the lock is taken, so the copy gets an id of its own. A tab that's gone
 * (closed, discarded, killed in the background) releases its lock, which marks its journal as abandoned.
 */
function claimTab(): Promise<string> {
  claimedTab ??= (async () => {
    let id = tabId();
    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
    if (locks) {
      const hold = (name: string) =>
        new Promise<boolean>((resolve) => {
          locks
            .request(name, { ifAvailable: true }, (lock) => {
              resolve(Boolean(lock));
              return lock ? new Promise<void>(() => undefined) : undefined;
            })
            .catch(() => resolve(true));
        });
      if (!(await hold(tabLock(id)))) {
        id = ulid();
        try {
          sessionStorage.setItem("folevi:tab-id", id);
        } catch {
          /* this page keeps the id anyway */
        }
        await hold(tabLock(id));
      }
    }
    currentTab = id;
    return id;
  })();
  return claimedTab;
}

/** The tab ids whose page is still open (their locks are held), or null where Web Locks aren't available. */
async function liveTabs(): Promise<Set<string> | null> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks) return null;
  try {
    const q = await locks.query();
    return new Set((q.held ?? []).map((l) => l.name ?? ""));
  } catch {
    return null;
  }
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

interface Journal {
  key: string;
  /** As it was read. */
  raw: string;
  ops: SyncOp[];
  /** Attachments those ops wait for (a block whose image was still uploading). */
  uploads: SyncState["uploads"];
  /** Open conflicts and refused changes (their words may be nowhere else), when another tab saves over the database. */
  conflicts: SyncState["conflicts"];
  errors: SyncState["errors"];
  /** Of those, the ones settled in this tab (their ids). */
  settled: string[];
  sealedNotes: Record<string, string | null>;
  /** Written as the tab closed (not just hidden): another tab may take it over. */
  closed: boolean;
}

/** Ops as they're saved: each says which tab made it. */
const signed = (ops: SyncOp[]): SyncOp[] => ops.map((op) => (op.by ? op : { ...op, by: ownTab() }));

/** Changes another tab may send too, never added to from now on. (One waiting for its file is the tab's that has it.) */
const freeze = (ops: SyncOp[]): SyncOp[] => ops.map((op) => (op.sent || (op.kind === "block.upsert" && op.blockedBy) ? op : { ...op, sent: true }));

/**
 * The saved queue as a tab that opens beside others takes it: theirs to send too, worded as in the tab that wrote it
 * (its journal is ahead of the database). What waits for a file stays with the tab that said it holds it.
 */
function besideOthers(state: SyncState, theirs: ReadonlySet<string>, accountKey: string): SyncState {
  const written = new Map<string, SyncOp>();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(journalPrefix(accountKey))) continue;
      for (const op of parseJournal(key, localStorage.getItem(key) ?? "")?.ops ?? []) written.set(op.opId, op);
    }
  } catch {
    /* storage unavailable */
  }
  const pending = freeze(state.pending.map((op) => written.get(op.opId) ?? op));
  // (Of an encrypted note, its words here too: this tab has no change of its own that says they are.)
  const blocks = { ...state.blocks };
  for (const op of pending) if (op.kind === "block.upsert" && op.blockedBy && theirs.has(op.blockedBy) && op.documentId in (state.sealedNotes ?? {})) delete blocks[op.block.id];
  return { ...state, blocks, pending: pending.filter((op) => !(op.kind === "block.upsert" && op.blockedBy && theirs.has(op.blockedBy))), uploads: state.uploads.filter((u) => !theirs.has(u.uploadId)) };
}

function parseJournal(key: string, raw: string): Journal | null {
  try {
    const parsed = JSON.parse(raw) as Partial<Journal>;
    const list = <T>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);
    return Array.isArray(parsed.ops)
      ? { key, raw, ops: parsed.ops, uploads: list(parsed.uploads), conflicts: list(parsed.conflicts), errors: list(parsed.errors), settled: list(parsed.settled), sealedNotes: parsed.sealedNotes && typeof parsed.sealedNotes === "object" ? parsed.sealedNotes : {}, closed: Boolean(parsed.closed) }
      : null;
  } catch {
    return null;
  }
}

/** Whether the journal holds the changes now. `settled`: with another tab open, what was settled here (else null). */
function writeJournal(key: string, state: SyncState, closed: boolean, settled: string[] | null): boolean {
  try {
    const ops = signed([...state.inflight, ...state.pending]);
    const asked = settled && (state.conflicts.length || state.errors.length || settled.length) ? { conflicts: state.conflicts, errors: state.errors, settled } : null;
    if (!ops.length && !asked) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify({ ops, uploads: state.uploads, sealedNotes: state.sealedNotes, ...asked, closed, at: Date.now() }));
    return true;
  } catch {
    // Storage full or blocked: the IndexedDB save is still on its way.
    return false;
  }
}

/**
 * The journals this tab should merge as it opens: its own (left by a reload), any written by tabs that
 * closed, and any whose tab is gone without saying so (discarded). A tab that's only hidden keeps its
 * journal: it may still change those ops.
 */
async function readJournals(accountKey: string): Promise<Journal[]> {
  try {
    const own = journalKey(accountKey, await claimTab());
    const live = await liveTabs();
    const prefix = journalPrefix(accountKey);
    const out: Journal[] = [];
    // The one shared journal an earlier version wrote.
    const legacy = `folevi:sync-journal:${accountKey}`;
    const old = parseJournal(legacy, localStorage.getItem(legacy) ?? "");
    if (old) out.push(old);
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const j = parseJournal(key, localStorage.getItem(key) ?? "");
      if (!j) continue;
      const abandoned = live !== null && !live.has(tabLock(key.slice(prefix.length)));
      if (key === own || j.closed || abandoned) out.push(j);
    }
    return out;
  } catch {
    return [];
  }
}

/** Whether a tab's journal still waits for this upload. */
export function journalsHoldUpload(accountKey: string, uploadId: string): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(journalPrefix(accountKey)) && localStorage.getItem(key)?.includes(uploadId)) return true;
    }
    return false;
  } catch {
    return true;
  }
}

function removeJournal(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* nothing to clear */
  }
}

/**
 * Ops written to the journal as the page was closing: newer than (or the same as) what IndexedDB holds.
 * An op already queued is replaced by its journal copy (the same op, with later coalesced content);
 * others are added, and the blocks they carry become the local version. The uploads they wait for come
 * along; an op still waiting for an upload nobody has any more is sent as it is.
 *
 * An op on a line (or a title) that an op of another tab waits on already was written without seeing that one: it's set
 * `apart`, so the server asks which to keep instead of taking the last. (`self`: the tab whose ops say none.)
 */
export function mergeJournal(state: SyncState, ops: SyncOp[], uploads: SyncState["uploads"] = [], asked: Partial<Pick<SyncState, "conflicts" | "errors" | "sealedNotes">> = {}, self?: string): SyncState {
  const conflicts = (asked.conflicts ?? []).filter((c) => !state.conflicts.some((x) => x.id === c.id));
  const errors = (asked.errors ?? []).filter((e) => !state.errors.some((x) => x.opId === e.opId));
  if (conflicts.length || errors.length) state = { ...state, conflicts: [...state.conflicts, ...conflicts], errors: [...state.errors, ...errors] };
  if (asked.sealedNotes && Object.keys(asked.sealedNotes).length) state = { ...state, sealedNotes: { ...asked.sealedNotes, ...state.sealedNotes } };
  if (!ops.length) return state;
  let pending = [...state.pending];
  const blocks = { ...state.blocks };
  const known = new Map(state.uploads.map((u) => [u.uploadId, u]));
  for (const u of uploads) if (!known.has(u.uploadId)) known.set(u.uploadId, u);
  const about = (op: SyncOp) => (op.kind === "block.upsert" ? op.block.id : op.kind === "block.delete" || op.kind === "block.restore" ? op.blockId : op.kind === "document.update" && op.patch.title !== undefined ? `title:${op.documentId}` : null);
  const theirs = new Set(ops.map((op) => op.opId));
  const met = new Map<string, Set<string>>();
  for (const p of [...state.inflight, ...pending]) {
    const what = about(p);
    const by = p.by ?? self;
    if (what && by && !theirs.has(p.opId)) met.set(what, (met.get(what) ?? new Set()).add(by));
  }
  for (const op of ops) {
    const at = pending.findIndex((p) => p.opId === op.opId);
    if (at >= 0) {
      pending[at] = pending[at]!.apart ? { ...op, apart: true } : op;
      continue;
    }
    const others = met.get(about(op) ?? "");
    if (op.by && others && [...others].some((by) => by !== op.by)) {
      // (No base at all would be taken as "whatever is there": the server is told it's older than anything.)
      const base = op.kind === "document.update" || op.kind === "block.delete" ? { baseRevision: op.baseRevision ?? 0 } : {};
      pending.push({ ...op, ...base, apart: true } as SyncOp);
    } else pending.push(op);
  }
  // What each block holds is its last change's (two tabs' journals can each have one of a line's).
  const touched = new Set(ops.map((op) => (op.kind === "block.upsert" ? op.block.id : op.kind === "block.delete" ? op.blockId : null)));
  for (const op of pending) {
    if (!touched.has(op.kind === "block.upsert" ? op.block.id : op.kind === "block.delete" ? op.blockId : null)) continue;
    if (op.kind === "block.upsert") {
      const prev = blocks[op.block.id];
      blocks[op.block.id] = { documentId: op.documentId, block: op.block, serverRevision: prev?.serverRevision ?? op.baseRevision ?? null, deleted: false };
    } else if (op.kind === "block.delete" && blocks[op.blockId]) {
      blocks[op.blockId] = { ...blocks[op.blockId]!, deleted: true };
    }
  }
  pending = pending.map((p) => {
    if (p.kind !== "block.upsert" || !p.blockedBy || known.has(p.blockedBy)) return p;
    const { blockedBy: _gone, ...rest } = p;
    return rest;
  });
  return { ...state, pending, blocks, uploads: [...known.values()] };
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/**
 * Reads the account-wide sync state, first folding in any per-workspace states written by older builds
 * (they were keyed by workspace id). The fold happens in one IndexedDB transaction, so a crash leaves
 * either the old keys or the merged state, never neither. Legacy `document.create` ops are stamped
 * with the workspace they were queued in, preserving where they land.
 */
async function loadAccountState(accountKey: string): Promise<{ state: SyncState; blocksStored: boolean } | undefined> {
  const db = await localDb(accountKey);
  const tx = db.transaction(["syncState", "meta"], "readwrite");
  const store = tx.objectStore("syncState");
  const keys = (await store.getAllKeys()).filter((k) => k !== ACCOUNT_SYNC_KEY);
  let merged = await store.get(ACCOUNT_SYNC_KEY);
  for (const key of keys) {
    const legacy = await store.get(key);
    if (legacy) merged = mergeSyncStates(merged, legacy, key);
    await store.delete(key);
  }
  if (keys.length && merged) await store.put(merged, ACCOUNT_SYNC_KEY);
  // The blocks, one record each (see SYNC_BLOCK_PREFIX). A state saved before that holds them itself: those
  // are written out as records on the first save.
  const ids = await tx.objectStore("meta").getAllKeys(syncBlockKeys());
  const entities = (await tx.objectStore("meta").getAll(syncBlockKeys())) as SyncState["blocks"][string][];
  await tx.done;
  if (!merged) return undefined;
  const inRecord = merged.blocks ?? {};
  const blocks: SyncState["blocks"] = {};
  ids.forEach((key, i) => {
    blocks[String(key).slice(SYNC_BLOCK_PREFIX.length)] = entities[i]!;
  });
  Object.assign(blocks, inRecord);
  return { state: { ...merged, blocks }, blocksStored: Object.keys(inRecord).length === 0 };
}

/**
 * Page creates queued by older builds name a workspace id (`document.workspaceId`) instead of a scope.
 * Personal used to be a workspace, and that workspace no longer exists, so a create naming it would be
 * refused. Each such create is re-stamped: a workspace the person still belongs to stays
 * (`scope: workspace`); anything else lands in their own Personal, the only place a create naming a
 * vanished workspace can go without losing what they wrote. Returns `state` itself when there's nothing
 * to adopt. Exported for tests.
 */
export function adoptLegacyCreates(state: SyncState, teamWorkspaceIds: readonly string[]): SyncState {
  const teams = new Set(teamWorkspaceIds);
  let changed = false;
  const adopt = (op: SyncOp): SyncOp => {
    if (op.kind !== "document.create" || op.document.scope || !op.document.workspaceId) return op;
    changed = true;
    const { workspaceId, ...document } = op.document;
    if (document.parentDocumentId) return { ...op, document }; // a nested page follows its parent
    const scope: WireScope = teams.has(workspaceId) ? { kind: "workspace", workspaceId } : { kind: "personal" };
    return { ...op, document: { ...document, scope } };
  };
  const pending = state.pending.map(adopt);
  const inflight = state.inflight.map(adopt);
  return changed ? { ...state, pending, inflight } : state;
}

/** Folds a legacy per-workspace state into the account state. Exported for tests. */
export function mergeSyncStates(base: SyncState | undefined, legacy: SyncState, legacyWorkspaceId: string): SyncState {
  // Stamped with the legacy workspace id; `adoptLegacyCreates` turns it into a scope when the engine opens.
  const stamp = (op: SyncOp): SyncOp =>
    op.kind === "document.create" && !op.document.parentDocumentId && !op.document.workspaceId && !op.document.scope
      ? { ...op, document: { ...op.document, workspaceId: legacyWorkspaceId } }
      : op;
  const into = base ?? sync.emptySyncState();
  const blocks = { ...legacy.blocks, ...into.blocks };
  const seenConflicts = new Set(into.conflicts.map((c) => c.id));
  const seenUploads = new Set(into.uploads.map((u) => u.uploadId));
  const seenErrors = new Set(into.errors.map((e) => e.opId));
  return {
    ...into,
    blocks,
    // In-flight ops of either state are resent first (idempotent); per-document order is preserved.
    pending: [...into.inflight, ...into.pending, ...[...legacy.inflight, ...legacy.pending].map(stamp)],
    inflight: [],
    conflicts: [...into.conflicts, ...legacy.conflicts.filter((c) => !seenConflicts.has(c.id))],
    errors: [...into.errors, ...legacy.errors.filter((e) => !seenErrors.has(e.opId))],
    uploads: [...into.uploads, ...legacy.uploads.filter((u) => !seenUploads.has(u.uploadId))],
    authRequired: into.authRequired || legacy.authRequired,
  };
}
