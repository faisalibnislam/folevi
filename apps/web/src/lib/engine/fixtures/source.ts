// The contract fixtures (docs/NATIVE_APP_PLAN.md section 3.8), written as typed TypeScript so the compiler checks
// every one against protocol.ts, and saved as JSON next to this file for the Swift tests. The vitest suite
// (test/engine/fixtures.test.ts) fails when the JSON files differ from this source; regenerate them with
//   UPDATE_ENGINE_FIXTURES=1 pnpm --filter @folevi/web exec vitest run test/engine/fixtures.test.ts
//
// File kinds (the `kind` field):
// - "view": a value view's args and one value (as the update's `value`), with `stale` for an offline value.
// - "list": a list view's args, a sequence of updates as the engine sends them, and the rows native must hold
//   after applying them all (`expected`), so both sides test their diff code against the same story.
// - "command" / "editor": args and the reply's value, or `error` for a refused one.
// - "event": one event's data.
// - "envelope": raw messages in both directions (handshake, errors, a batch).
import { applyDiff, emptyNativeList, nativeRows, windowDiff, withHash, type ListState } from "../diff";
import { e2eeInfo, gateEvent, onboardingInfo } from "../gates";
import { changesValue, notificationRow, searchHits, sharedRow } from "../viewsMore";
import { taskGroups, taskRow, type TaskData } from "../viewsWork";
import { datesReady, planQuickTask } from "../quickTask";

// The date parser loads on its own; the Quick Add fixtures need it.
await datesReady();
import { notificationSettings, sharingValue } from "../viewsAccount";
import { folderSharingValue, moveCheckValue, sharedFolderRow, sharedFolderValue } from "../viewsFolders";
import { chatMessage, conversationRow, conversationValue } from "../viewsAi";
import { researchJob } from "../viewsMac";
import { VAULT_FIXTURES } from "./vault";
import { E2EE_FIXTURES } from "./e2ee";
import { graphValue, layOut, reviewsValue } from "../viewsScreens";
import {
  CONTRACT_REVISION,
  PROTOCOL_VERSION,
  schemaHash,
  COMMAND_NAMES,
  EDITOR_COMMAND_NAMES,
  EVENT_NAMES,
  FEATURES,
  LIST_VIEW_NAMES,
  VIEW_NAMES,
  type CommandArgs,
  type CommandName,
  type CommandResult,
  type EditorCommandArgs,
  type EditorCommandName,
  type EditorCommandResult,
  type EngineBatch,
  type EngineError,
  type EventData,
  type EventName,
  type FromEngine,
  type ListViewArgs,
  type ListViewName,
  type ListWindow,
  type NoteRow,
  type ToEngine,
  type UpdateMessage,
  type ViewArgs,
  type ViewName,
  type ViewValue,
  type CatchUpCard,
  type FolderCard,
  type SyncStatusValue,
} from "../protocol";

export interface ViewFixture<N extends ViewName = ViewName> {
  kind: "view";
  name: N;
  description: string;
  args: ViewArgs<N>;
  value: ViewValue<N>;
  stale?: boolean;
}

export interface ListFixture<N extends ListViewName = ListViewName> {
  kind: "list";
  name: N;
  description: string;
  args: ListViewArgs<N>;
  window: ListWindow;
  updates: UpdateMessage[];
  expected: { total: number; complete: boolean; start: number; rows: NoteRow[] };
}

export interface CommandFixture<N extends CommandName = CommandName> {
  kind: "command";
  name: N;
  description: string;
  args: CommandArgs<N>;
  result?: CommandResult<N>;
  error?: EngineError;
}

export interface EditorFixture<N extends EditorCommandName = EditorCommandName> {
  kind: "editor";
  name: N;
  description: string;
  args: EditorCommandArgs<N>;
  result?: EditorCommandResult<N>;
  error?: EngineError;
}

export interface EventFixture<N extends EventName = EventName> {
  kind: "event";
  name: N;
  description: string;
  data: EventData<N>;
}

export interface EnvelopeFixture {
  kind: "envelope";
  description: string;
  toEngine: ToEngine[];
  fromEngine: FromEngine[];
  batch?: EngineBatch;
}

export type Fixture = ViewFixture | ListFixture | CommandFixture | EditorFixture | EventFixture | EnvelopeFixture;

const view = <N extends ViewName>(f: Omit<ViewFixture<N>, "kind">): ViewFixture<N> => ({ kind: "view", ...f });
const command = <N extends CommandName>(f: Omit<CommandFixture<N>, "kind">): CommandFixture<N> => ({ kind: "command", ...f });
const editor = <N extends EditorCommandName>(f: Omit<EditorFixture<N>, "kind">): EditorFixture<N> => ({ kind: "editor", ...f });
const event = <N extends EventName>(f: Omit<EventFixture<N>, "kind">): EventFixture<N> => ({ kind: "event", ...f });

// ---------------------------------------------------------------------------------------------------------------
// Seed data
// ---------------------------------------------------------------------------------------------------------------

const DAY = 86_400_000;
/** 2026-10-24 09:00 UTC: every time below counts back from it, so the fixtures never change by themselves. */
const NOW = Date.UTC(2026, 9, 24, 9, 0, 0);

const STYLE = { font: "modern", width: "normal", background: "paper", accent: "ember", card: "plain" };
const THEMES = ["art-03", "art-12", "art-27", "art-41", "art-55"];
const FOLDERS = [
  { id: "fld_trips", name: "Trips", color: "moss" },
  { id: "fld_work", name: "Work", color: null },
  { id: "fld_reading", name: "Reading", color: "plum" },
];
const TITLES = ["Kyoto in November", "Q4 planning", "Reading list", "Sourdough notes", "Interview loop", "Garden plan", "Weekly review", "Book club: The Overstory"];

/** A note row, deterministic from its number. */
export function seedRow(i: number, over: Partial<Omit<NoteRow, "h">> = {}): NoteRow {
  const folder = i % 4 === 3 ? null : FOLDERS[i % FOLDERS.length]!;
  const title = i < TITLES.length ? TITLES[i]! : `Note ${i + 1}`;
  return withHash({
    id: `doc_${String(i + 1).padStart(5, "0")}`,
    title,
    icon: i % 3 === 0 ? "🗺️" : null,
    kind: "document",
    excerpt: `${title}. First lines of the note.`,
    preview:
      i % 5 === 0
        ? [
            { t: "heading", x: title, l: 1 },
            { t: "todo", x: "Book the ryokan", c: true },
            { t: "todo", x: "Rail pass", c: false },
          ]
        : [{ t: "paragraph", x: `${title}. First lines of the note.` }],
    shape: i % 5 === 0 ? "list" : "page",
    cover: i % 2 === 0 ? { kind: "theme", value: THEMES[i % THEMES.length]! } : { kind: "none" },
    style: STYLE,
    starred: i % 6 === 0,
    createdAt: NOW - (i + 30) * DAY,
    updatedAt: NOW - i * 3_600_000,
    folder,
    tags: i % 7 === 0 ? [{ id: "tag_ideas", name: "ideas", color: "marigold" }] : [],
    encrypted: false,
    archived: false,
    inTrash: false,
    deletedAt: null,
    sync: "saved",
    ...over,
  });
}

const rows = (n: number, from = 0) => Array.from({ length: n }, (_, i) => seedRow(from + i));

const folderCard = (i: number, over: Partial<FolderCard> = {}): FolderCard => ({
  id: FOLDERS[i]!.id,
  name: FOLDERS[i]!.name,
  color: FOLDERS[i]!.color,
  parentId: null,
  noteCount: [12, 7, 31][i]!,
  childCount: i === 0 ? 2 : 0,
  childColors: i === 0 ? [FOLDERS[1]!.color, FOLDERS[2]!.color] : [],
  updatedAt: NOW - i * DAY,
  previews: rows(3, i * 3).map((r) => ({ title: r.title, excerpt: r.excerpt, cover: r.cover, createdAt: NOW - (i + 3) * DAY, updatedAt: r.updatedAt, style: r.style, preview: r.preview, shape: r.shape, kind: r.kind })),
  encrypted: false,
  sync: "saved",
  locked: false,
  path: null,
  createdAt: NOW - 30 * DAY,
  ...over,
});

const CATCH_UP_IDLE: CatchUpCard = { available: true, state: "idle", brief: null, error: null };
const CATCH_UP_READY: CatchUpCard = {
  available: true,
  state: "ready",
  brief: {
    text: "**This week** you planned the Kyoto trip and drafted Q4 planning.\n\n- 3 to-dos are due tomorrow\n- The interview loop needs feedback",
    sources: [
      { id: "doc_00001", title: "Kyoto in November" },
      { id: "doc_00002", title: "Q4 planning" },
    ],
    at: NOW - 600_000,
  },
  error: null,
};

const SPACES = [
  { id: "personal", kind: "personal" as const, name: "Personal", role: "owner", canEdit: true, canManage: false, encrypted: false, locked: false, canLock: true, level: "standard" },
  { id: "ws_studio", kind: "workspace" as const, name: "Airly Studio", role: "admin", canEdit: true, canManage: true, encrypted: false, locked: false, canLock: true, level: "standard" },
];

const SYNC_SAVED: SyncStatusValue = { state: "saved", label: "Saved", pending: 0, conflicts: 0, online: true, authRequired: false, trouble: null, unsent: 0, spaces: [{ space: "personal", state: "ready", have: 0, total: null }] };


const TODAY = "2026-10-24";
const task = (i: number, over: Partial<TaskData> = {}): TaskData => ({
  blockId: `blk_t${i}`,
  documentId: i % 2 ? "doc_00001" : "doc_00002",
  documentTitle: i % 2 ? "Kyoto in November" : "Q4 planning",
  documentIcon: i % 2 ? "🗺️" : null,
  title: ["", "Book the ryokan", "Send the plan", "Rail pass", "Review budget", "Pack", "Call Sam"][i] ?? `Task ${i}`,
  status: "open",
  dueDate: TODAY,
  dueTime: null,
  priority: null,
  assigneeId: null,
  assigneeName: null,
  reminderAt: null,
  repeat: null,
  completedAt: null,
  updatedAt: NOW - i * 60_000,
  ...over,
});
const TASKS = [task(1, { dueDate: "2026-10-22" }), task(2, { dueTime: "15:00", priority: "high", assigneeName: "Maya", assigneeId: "prof_2" }), task(3)];
const UPCOMING = [task(4, { dueDate: "2026-10-25" }), task(5, { dueDate: "2026-10-27", repeat: "weekly" }), task(6, { dueDate: "2026-10-25" })];
const parsedTask = (text: string) => {
  const p = planQuickTask(text, TODAY, {}, new Date(NOW));
  return { title: p.title, dueDate: p.dueDate, dueTime: p.dueTime, dateText: p.dateText, repeatLabel: p.repeatLabel, repeatText: p.repeatText };
};
// ---------------------------------------------------------------------------------------------------------------
// List stories: run the real diff code, so the fixture is exactly what the engine sends
// ---------------------------------------------------------------------------------------------------------------

function story(name: "notes.list", description: string, args: ListViewArgs<"notes.list">, steps: { ids: NoteRow[]; window: ListWindow; complete: boolean; stale?: boolean; error?: EngineError; restart?: boolean }[]): ListFixture<"notes.list"> {
  let state: ListState | null = null;
  let native = emptyNativeList();
  const updates: UpdateMessage[] = [];
  let rev = 0;
  for (const step of steps) {
    if (step.restart) {
      state = null;
      rev = 0;
    }
    const byId = new Map(step.ids.map((r) => [r.id, r]));
    const { diff, next } = windowDiff(state, step.ids.map((r) => r.id), byId, step.window, step.complete);
    state = next;
    if (!diff && !step.error) continue;
    const u: UpdateMessage = { kind: "update", sub: "s1", rev: ++rev };
    if (diff) u.diff = diff;
    if (step.stale) u.stale = true;
    if (step.error) u.error = step.error;
    updates.push(u);
    if (diff) native = applyDiff(native, diff);
  }
  const last = steps[steps.length - 1]!;
  return { kind: "list", name, description, args, window: last.window, updates, expected: { total: native.total, complete: native.complete, start: native.start, rows: nativeRows(native) } };
}

const twentyFive = rows(25);
const edited = twentyFive.map((r, i) => (i === 2 ? withHash({ ...r, title: "Reading list (2027)", updatedAt: NOW, sync: "waiting" }) : r));
const fresh = seedRow(900, { title: "New note", updatedAt: NOW + 1000, sync: "waiting", folder: null, starred: false });
const withNew = [fresh, ...edited];
const fiveThousand = rows(5000);

// ---------------------------------------------------------------------------------------------------------------
// The fixtures
// ---------------------------------------------------------------------------------------------------------------

export const FIXTURES: Record<string, Fixture> = {
  // ---- envelopes
  "envelope.hello": {
    kind: "envelope",
    description: "The handshake: native says hello, the engine replies with its protocol, contract hash and names.",
    toEngine: [{ v: 1, id: "1", kind: "hello", app: { platform: "ios", version: "1.1.00", build: "1100", protocol: PROTOCOL_VERSION, schemaHash: schemaHash() } }],
    fromEngine: [
      {
        kind: "reply",
        id: "1",
        ok: true,
        value: {
          protocol: PROTOCOL_VERSION,
          revision: CONTRACT_REVISION,
          build: "dev",
          schemaHash: schemaHash(),
          ready: true,
          place: "acct:user_1",
          features: [...FEATURES],
          views: [...VIEW_NAMES],
          listViews: [...LIST_VIEW_NAMES],
          commands: [...COMMAND_NAMES],
          editorCommands: [...EDITOR_COMMAND_NAMES],
          events: [...EVENT_NAMES],
          gate: gateEvent({ gate: null }),
        },
      },
    ],
  },
  "envelope.hello.android": {
    kind: "envelope",
    description: "Revision 34: Folevi for Android says hello (platform \"android\") and gets the same reply.",
    toEngine: [{ v: 1, id: "1", kind: "hello", app: { platform: "android", version: "1.1.00", build: "1100", protocol: PROTOCOL_VERSION, schemaHash: schemaHash() } }],
    fromEngine: [
      {
        kind: "reply",
        id: "1",
        ok: true,
        value: {
          protocol: PROTOCOL_VERSION,
          revision: CONTRACT_REVISION,
          build: "dev",
          schemaHash: schemaHash(),
          ready: true,
          place: "acct:user_1",
          features: [...FEATURES],
          views: [...VIEW_NAMES],
          listViews: [...LIST_VIEW_NAMES],
          commands: [...COMMAND_NAMES],
          editorCommands: [...EDITOR_COMMAND_NAMES],
          events: [...EVENT_NAMES],
          gate: gateEvent({ gate: null }),
        },
      },
    ],
  },
  "envelope.protocol-mismatch": {
    kind: "envelope",
    description: "An app built against another protocol is refused loudly.",
    toEngine: [{ v: 1, id: "1", kind: "hello", app: { platform: "macos", version: "1.1.00", build: "1100", protocol: 2 } }],
    fromEngine: [{ kind: "reply", id: "1", ok: false, error: { code: "protocol_mismatch", message: "This app speaks bridge protocol 2; the page speaks 1. Reinstall Folevi.", data: { app: 2, page: 1 } } }],
  },
  "envelope.watch": {
    kind: "envelope",
    description: "A watch is acknowledged with its sub; the first update (posted separately) carries the whole value.",
    toEngine: [{ v: 1, id: "7", kind: "watch", sub: "home-1", place: "acct:user_1", name: "home", args: {} }],
    fromEngine: [{ kind: "reply", id: "7", ok: true, value: { sub: "home-1" } }],
    batch: [{ kind: "update", sub: "home-1", rev: 1, value: { space: "personal", spaceName: "Personal", recents: [], recentsLoaded: false, catchUp: CATCH_UP_IDLE, rows: [], starred: { rows: [], more: false }, folders: [], tags: [] }, stale: true }],
  },
  "envelope.errors": {
    kind: "envelope",
    description: "Bridge errors: engine not ready, another place, an unknown view, bad arguments, an unknown subscription, and a server error passed through.",
    toEngine: [
      { v: 1, id: "1", kind: "watch", sub: "a", place: "acct:user_1", name: "home", args: {} },
      { v: 1, id: "2", kind: "watch", sub: "b", place: "acct:user_2", name: "home", args: {} },
      { v: 1, id: "3", kind: "query", place: "acct:user_1", name: "nope" as "home", args: {} },
      { v: 1, id: "4", kind: "command", place: "acct:user_1", name: "note.star", args: { ids: "doc_1" } },
      { v: 1, id: "5", kind: "window", sub: "zzz", window: { start: 0, count: 50 } },
      { v: 1, id: "6", kind: "command", place: "acct:user_1", name: "note.move", args: { ids: ["doc_00001"], folderId: "fld_gone" } },
    ],
    fromEngine: [
      { kind: "reply", id: "1", ok: false, error: { code: "engine_not_ready", message: "Folevi is still starting." } },
      { kind: "reply", id: "2", ok: false, error: { code: "place_mismatch", message: "This window shows another place.", data: { expected: "acct:user_1", got: "acct:user_2" } } },
      { kind: "reply", id: "3", ok: false, error: { code: "unknown_view", message: "There's no view named “nope”." } },
      { kind: "reply", id: "4", ok: false, error: { code: "invalid_args", message: "ids must be a list of note ids." } },
      { kind: "reply", id: "5", ok: false, error: { code: "unknown_subscription", message: "There's no subscription “zzz”." } },
      { kind: "reply", id: "6", ok: false, error: { code: "not_found", message: "Folder not found." } },
    ],
  },
  "envelope.batch": {
    kind: "envelope",
    description: "One postMessage: updates and events in the order they happened.",
    toEngine: [],
    fromEngine: [],
    batch: [
      { kind: "update", sub: "sync", rev: 4, value: SYNC_SAVED },
      { kind: "event", name: "sync.status", data: SYNC_SAVED },
      { kind: "event", name: "toast", data: { message: "Bookmarked", tone: "info", undo: { command: "note.star", args: { ids: ["doc_00001"], starred: false } }, action: null } },
    ],
  },

  // ---- value views
  "view.session": view({
    name: "session",
    description: "A signed-in account with a team workspace, Personal showing.",
    args: {},
    value: {
      place: "acct:user_1",
      mode: "account",
      profile: { id: "prof_1", name: "Faisal", email: "faisal@example.com", avatarUrl: null },
      spaces: SPACES,
      space: "personal",
      online: true,
      today: "2026-10-24",
      timeZone: "Asia/Dhaka",
      appearance: "system",
      capabilities: { graph: true, sharing: true, changes: true, workspaces: true, ai: true, purchases: false },
    },
  }),
  "view.session.local": view({
    name: "session",
    description: "Local mode: the library on this device, no sharing, Changes or workspaces.",
    args: {},
    value: {
      place: "library",
      mode: "local",
      profile: { id: "local", name: "You", email: "", avatarUrl: null },
      spaces: [{ id: "personal", kind: "personal", name: "Personal", role: "owner", canEdit: true, canManage: false, encrypted: false, locked: false, canLock: false, level: "standard" }],
      space: "personal",
      online: false,
      today: "2026-10-24",
      timeZone: "Europe/London",
      appearance: "dark",
      capabilities: { graph: false, sharing: false, changes: false, workspaces: false, ai: false, purchases: false },
    },
  }),
  "view.places.list": view({
    name: "places.list",
    description: "Two accounts and the library.",
    args: {},
    value: {
      current: "acct:user_1",
      places: [
        { id: "acct:user_1", kind: "account", name: "Faisal", email: "faisal@example.com", avatarUrl: null, syncs: null, workspaces: [{ id: "ws_studio", name: "Airly Studio", logoUrl: null, planName: "Team" }], unread: 2, reminders: 0, waiting: 0 },
        { id: "acct:user_2", kind: "account", name: "Faisal (work)", email: "f@work.example", avatarUrl: "https://example.com/a.png", syncs: null, workspaces: [], unread: 0, reminders: 1, waiting: 3 },
        { id: "library", kind: "library", name: "On this iPhone", email: null, avatarUrl: null, syncs: "Syncs with iCloud Drive", workspaces: [], unread: 0, reminders: 0, waiting: 0 },
      ],
    },
  }),
  "view.home": view({
    name: "home",
    description: "Home with recents, a Catch me up brief, counts, starred, nested folders and tags.",
    args: {},
    value: {
      space: "personal",
      spaceName: "Personal",
      recents: rows(10),
      recentsLoaded: true,
      catchUp: CATCH_UP_READY,
      rows: [
        { id: "notes", title: "All notes", count: null, later: 0, route: "/notes" },
        { id: "drafts", title: "Drafts", count: 4, later: 0, route: "/drafts" },
        { id: "shared", title: "Shared with Me", count: null, later: 0, route: "/shared" },
        { id: "changes", title: "Changes", count: 3, later: 0, route: "/changes" },
        { id: "reviews", title: "Reviews", count: 12, later: 3, route: "/review" },
      ],
      starred: { rows: [seedRow(0), seedRow(6), seedRow(12)], more: false },
      folders: [folderCard(0), folderCard(1), folderCard(2)],
      tags: [{ id: "tag_ideas", name: "ideas", color: "marigold" }],
    },
  }),
  "view.home.empty": view({
    name: "home",
    description: "A new account: nothing yet, Foli AI off (no Catch me up card).",
    args: { space: "personal" },
    value: {
      space: "personal",
      spaceName: "Personal",
      recents: [],
      recentsLoaded: true,
      catchUp: { available: false, state: "idle", brief: null, error: null },
      rows: [
        { id: "notes", title: "All notes", count: null, later: 0, route: "/notes" },
        { id: "drafts", title: "Drafts", count: null, later: 0, route: "/drafts" },
        { id: "shared", title: "Shared with Me", count: null, later: 0, route: "/shared" },
        { id: "changes", title: "Changes", count: null, later: 0, route: "/changes" },
      ],
      starred: { rows: [], more: false },
      folders: [],
      tags: [],
    },
  }),
  "view.home.offline-stale": view({
    name: "home",
    description: "Offline cold start: the device's kept answers, marked stale; a note made offline waits to sync.",
    args: { space: "personal" },
    stale: true,
    value: {
      space: "personal",
      spaceName: "Personal",
      recents: [seedRow(900, { title: "Written on the train", sync: "waiting", folder: null }), ...rows(4)],
      recentsLoaded: true,
      catchUp: CATCH_UP_IDLE,
      rows: [
        { id: "notes", title: "All notes", count: null, later: 0, route: "/notes" },
        { id: "drafts", title: "Drafts", count: 5, later: 0, route: "/drafts" },
      ],
      starred: { rows: [seedRow(0)], more: false },
      folders: [folderCard(0, { sync: "waiting" })],
      tags: [],
    },
  }),
  "view.home.encrypted-locked": view({
    name: "home",
    description: "An end-to-end encrypted workspace while this device is locked: nothing readable is shown.",
    args: { space: "ws_vault" },
    value: {
      space: "ws_vault",
      spaceName: "Vault",
      recents: [],
      recentsLoaded: false,
      catchUp: { available: true, state: "idle", brief: null, error: null },
      rows: [{ id: "notes", title: "All notes", count: null, later: 0, route: "/notes" }],
      starred: { rows: [], more: false },
      folders: [],
      tags: [],
    },
  }),
  "view.folders.tree": view({
    name: "folders.tree",
    description: "Nested folders, flat and depth first, one waiting to sync.",
    args: {},
    value: {
      space: "personal",
      folders: [
        { id: "fld_trips", name: "Trips", color: "moss", parentId: null, depth: 0, rank: "a0", childCount: 2, noteCount: 12, encrypted: false, sync: "saved", locked: false },
        { id: "fld_japan", name: "Japan", color: null, parentId: "fld_trips", depth: 1, rank: "a0", childCount: 1, noteCount: 5, encrypted: false, sync: "saved", locked: false },
        { id: "fld_kyoto", name: "Kyoto", color: null, parentId: "fld_japan", depth: 2, rank: "a0", childCount: 0, noteCount: 2, encrypted: false, sync: "saved", locked: false },
        { id: "fld_iceland", name: "Iceland", color: "accent", parentId: "fld_trips", depth: 1, rank: "a1", childCount: 0, noteCount: null, encrypted: false, sync: "waiting", locked: false },
        { id: "fld_work", name: "Work", color: null, parentId: null, depth: 0, rank: "a1", childCount: 0, noteCount: 7, encrypted: false, sync: "saved", locked: true },
      ],
      tags: [{ id: "tag_ideas", name: "ideas", color: "marigold" }],
      // The sidebar lists Work first and Iceland before Japan; Kyoto isn't named, so it keeps its rank place.
      sidebarOrder: ["fld_work", "fld_trips", "fld_iceland", "fld_japan"],
    },
  }),
  "view.sync.status": view({ name: "sync.status", description: "Everything saved.", args: {}, value: SYNC_SAVED }),
  "view.sync.status.trouble": view({
    name: "sync.status",
    description: "Changes to encrypted notes wait for the unlock (revision 43).",
    args: {},
    value: { ...SYNC_SAVED, state: "saving", label: "Saving…", pending: 2, trouble: "Waiting to unlock your encrypted notes. Your changes are kept on this device.", unsent: 3 },
  }),
  "view.sync.status.offline": view({
    name: "sync.status",
    description: "Offline with changes waiting; the encrypted workspace's copy still downloading.",
    args: {},
    value: {
      state: "offline",
      label: "Offline",
      pending: 4,
      conflicts: 0,
      online: false,
      authRequired: false,
      spaces: [
        { space: "personal", state: "ready", have: 0, total: null },
        { space: "ws_vault", state: "downloading", have: 412, total: 1530 },
      ],
    },
  }),
  "view.note.style": view({
    name: "note.style",
    description: "The Style tool for a note with a theme and a chosen page colour (revision 22).",
    args: { id: "doc_00003" },
    value: {
      found: true,
      canEdit: true,
      current: "art-27",
      styleName: "Harbour",
      themeId: "art-27",
      ownImage: false,
      themes: [
        { id: "art-01", name: "Poppy print", thumb: null, locked: false },
        { id: "art-27", name: "Harbour", thumb: null, locked: false },
        { id: "art-60", name: "Studio light", thumb: "https://themes.folevi.com/art-60-thumb.webp", locked: true },
      ],
      hasBackdrop: true,
      blur: false,
      sheet: "paper",
      text: null,
      sheetColor: "#fbf8f2",
      textColor: "#23406f",
      autoPaper: "#eef3f8",
      autoInk: "#23406f",
      font: "serif",
      separator: "line",
      width: "default",
      sheets: [
        { id: "white", name: "White", color: "#ffffff" },
        { id: "paper", name: "Paper", color: "#fbf8f2" },
      ],
      texts: [{ id: "ink", name: "Ink", color: "#1c1c1f" }],
      fonts: [
        { id: "modern", name: "Modern" },
        { id: "serif", name: "Serif" },
      ],
      separators: [
        { id: "line", name: "Line" },
        { id: "dots", name: "Dots" },
        { id: "doodle", name: "Doodle" },
      ],
    },
  }),
  "view.note.meta": view({
    name: "note.meta",
    description: "A note in a folder, inside a parent page, starred.",
    args: { id: "doc_00003" },
    value: {
      id: "doc_00003",
      found: true,
      title: "Reading list",
      icon: null,
      kind: "document",
      space: "personal",
      folder: { id: "fld_reading", name: "Reading", color: "plum" },
      breadcrumbs: [{ id: "doc_00009", title: "Books", icon: "📚" }],
      starred: true,
      access: "full",
      canEdit: true,
      encrypted: false,
      archived: false,
      inTrash: false,
      cover: { kind: "theme", value: "art-27" },
      style: STYLE,
      sync: "saved",
    },
  }),
  "view.note.meta.missing": view({
    name: "note.meta",
    description: "A note this device doesn't know yet (or no longer can open).",
    args: { id: "doc_99999" },
    value: {
      id: "doc_99999",
      found: false,
      title: "",
      icon: null,
      kind: "document",
      space: null,
      folder: null,
      breadcrumbs: [],
      starred: false,
      access: "read",
      canEdit: false,
      encrypted: false,
      archived: false,
      inTrash: false,
      cover: { kind: "none" },
      style: STYLE,
      sync: "saved",
    },
  }),

  // ---- list views
  "list.notes.initial": story("notes.list", "The first window of All notes: 10 of 25 rows.", { view: "all" }, [{ ids: twentyFive, window: { start: 0, count: 10 }, complete: true }]),
  "list.notes.edit-one": story("notes.list", "An edit to one note sends one row.", { view: "all", sort: "updated" }, [
    { ids: twentyFive, window: { start: 0, count: 10 }, complete: true },
    { ids: edited, window: { start: 0, count: 10 }, complete: true },
  ]),
  "list.notes.insert": story("notes.list", "A new note at the top: the new order, the new row, and the row pushed out of the window removed.", { view: "all" }, [
    { ids: twentyFive, window: { start: 0, count: 10 }, complete: true },
    { ids: withNew, window: { start: 0, count: 10 }, complete: true },
  ]),
  "list.notes.scroll": story("notes.list", "The window moves down: the new order, the rows new to native, and the ones that left.", { view: "folder", folderId: "fld_trips" }, [
    { ids: twentyFive, window: { start: 0, count: 10 }, complete: true },
    { ids: twentyFive, window: { start: 6, count: 10 }, complete: true },
  ]),
  "list.notes.paging": story("notes.list", "A long list still loading: `complete` false until the last page arrives.", { view: "all" }, [
    { ids: rows(200), window: { start: 0, count: 20 }, complete: false },
    { ids: rows(260), window: { start: 0, count: 20 }, complete: true },
  ]),
  "list.notes.offline-stale": story("notes.list", "Offline: the device's kept rows, marked stale, then the live answer.", { view: "unsorted" }, [
    { ids: rows(5), window: { start: 0, count: 50 }, complete: true, stale: true },
    { ids: [seedRow(0, { sync: "waiting" }), ...rows(4, 1)], window: { start: 0, count: 50 }, complete: true },
  ]),
  "list.notes.restart": story("notes.list", "A re-watch after a gap starts over with reset and rev 1.", { view: "starred" }, [
    { ids: rows(3), window: { start: 0, count: 10 }, complete: true },
    { ids: rows(4), window: { start: 0, count: 10 }, complete: true, restart: true },
  ]),
  "list.notes.error": story("notes.list", "A folder that isn't there any more: an error update with an empty list.", { view: "folder", folderId: "fld_gone" }, [
    { ids: [], window: { start: 0, count: 50 }, complete: true, error: { code: "not_found", message: "Folder not found." } },
  ]),
  "list.notes.5000": story("notes.list", "A 5,000-note list: one window of 200 rows with the total.", { view: "all" }, [{ ids: fiveThousand, window: { start: 0, count: 200 }, complete: true }]),


  // ---- revision 4
  "view.trash.summary": view({ name: "trash.summary", description: "Trash: 14 notes, 12 this person may delete for good.", args: {}, value: { total: 14, deletable: 12, more: false } }),
  "view.templates.builtIn": view({
    name: "templates.builtIn",
    description: "The built-in templates.",
    args: {},
    value: {
      templates: [
        { key: "builtin:meeting", name: "Meeting notes", description: "Agenda, notes and action items.", icon: "users" },
        { key: "builtin:weekly", name: "Weekly review", description: "What went well, what's next.", icon: "calendar" },
      ],
    },
  }),
  "view.home.stats": view({ name: "home.stats", description: "Home's At a glance for Personal, from local midnight (revision 38).", args: { todayStart: 1764266400000 }, value: { notes: 128, words: 54210, images: 37, folders: 9, tasksDone: 41, tasksOpen: 12, week: [2, 0, 4, 1, 3, 0, 3], capped: false } }),
  "view.e2ee.settings": view({
    name: "e2ee.settings",
    description: "Personal, encrypted with the features picked, while its notes are encrypted (revision 41).",
    args: { space: "personal" },
    value: {
      state: "unlocked",
      level: "selected",
      switches: { foliAi: "ask", backgroundAi: false, searchEverywhere: false, apps: false, emailToNote: false, webClipper: false, notificationPreviews: false },
      canManage: true,
      lockedCount: 2,
      keyHolders: 1,
      methods: [
        { id: "wrap_1", kind: "recoveryKey", label: "Recovery key", createdAt: 1_760_000_000_000 },
        { id: "wrap_2", kind: "passphrase", label: "Encryption passphrase", createdAt: 1_760_000_100_000 },
        { id: "wrap_3", kind: "device", label: "This Mac", createdAt: 1_760_000_000_000 },
      ],
      kinds: ["recoveryKey", "passphrase"],
      devices: [{ id: "dev_1", label: "Folevi on this Mac", kind: "app", canUnlock: true, lastSeenAt: 1_760_000_200_000, current: true }],
      progress: { line: "Encrypting your notes: 1,240 of 1,800", details: "Notes: 1,240 of 1,800. History: done. Attachments: done.", fraction: 0.69, paused: false, failed: 0 },
    },
  }),
  "view.e2ee.members": view({ name: "e2ee.members", description: "An encrypted workspace where one member waits for the key while it changes (revision 41).", args: { space: "ws_airly" }, value: { encrypted: true, waiting: ["prof_2"], rotating: "Changing the workspace key… 120 of 900 notes" } }),
  "view.home.prefs": view({ name: "home.prefs", description: "This person's Home layout: Foli DNA hidden, Templates added (revision 38).", args: {}, value: { layout: { order: ["recent", "bookmarks", "folders", "stats", "dna", "today", "tasks", "templates"], hidden: ["dna"] }, pinnedNote: null } }),
  "view.home.prefs.default": view({ name: "home.prefs", description: "The default Home: no saved layout (revision 38).", args: {}, value: { layout: null, pinnedNote: "doc_00001" } }),
  "view.tags.index": view({ name: "tags.index", description: "The Tags page: every tag with its page count.", args: {}, value: { tags: [{ id: "tag_travel", name: "travel", color: "moss", documentCount: 4, createdAt: 1761868800000 }, { id: "tag_ideas", name: "ideas", color: "accent", documentCount: 1, createdAt: 1761955200000 }] } }),
  "view.folders.cards": view({ name: "folders.cards", description: "A folder's subfolders as cards.", args: { parentId: "fld_trips" }, value: { folders: [folderCard(0, { id: "fld_japan", name: "Japan", parentId: "fld_trips", childCount: 1, noteCount: 5 })] } }),
  "view.folders.cards.all": view({
    name: "folders.cards",
    description: "All folders, nested ones too, in tree order with where each is.",
    args: { all: true },
    value: {
      folders: [
        folderCard(0, { id: "fld_trips", name: "Trips", childCount: 1 }),
        folderCard(1, { id: "fld_japan", name: "Japan", parentId: "fld_trips", childCount: 0, noteCount: 5, path: "Trips" }),
        folderCard(2, { id: "fld_work", name: "Work", childCount: 0, locked: true }),
      ],
    },
  }),
  "view.support.topics": view({
    name: "support.topics",
    description: "The support form's topics.",
    args: {},
    value: {
      topics: [
        { id: "account", label: "Account and sign-in" },
        { id: "billing", label: "Billing and plans" },
        { id: "sync", label: "Sync and offline" },
        { id: "sharing", label: "Sharing and workspaces" },
        { id: "bug", label: "Something isn't working" },
        { id: "feedback", label: "Feedback or an idea" },
        { id: "other", label: "Something else" },
      ],
    },
  }),
  "view.changes.diff": view({
    name: "changes.diff",
    description: "A note's changes since you last looked: a line added by Kim, one edited word by word.",
    args: { id: "doc_00002" },
    value: {
      id: "doc_00002",
      title: "Kyoto itinerary",
      blocks: [
        { id: "blk_1", change: "added", t: "todo", x: "Book the ryokan", c: false, who: "Kim", at: NOW - 3_600_000 },
        {
          id: "blk_2",
          change: "changed",
          t: "paragraph",
          x: "Day two: Fushimi Inari at dawn",
          before: "Day two: Fushimi Inari",
          parts: [
            { kind: "same", text: "Day two: Fushimi Inari" },
            { kind: "added", text: " at dawn" },
          ],
          who: "Foli AI",
          at: NOW - 1_800_000,
        },
      ],
      truncated: false,
      encrypted: false,
      canUndo: true,
    },
  }),
  "view.shared.list": view({
    name: "shared.list",
    description: "Pages shared with this person.",
    args: {},
    value: {
      rows: [
        sharedRow({ id: "doc_s1", title: "Launch plan", icon: "🚀", role: "editor", sharedBy: "Maya", sharedAt: NOW - DAY, workspaceName: "Airly Studio", ownerName: null, updatedAt: NOW - 3_600_000, excerpt: "Dates and owners." }),
        sharedRow({ id: "doc_s2", title: "Recipes", icon: null, role: "viewer", sharedBy: "Sam", sharedAt: NOW - 5 * DAY, workspaceName: null, ownerName: "Sam", updatedAt: NOW - 4 * DAY, excerpt: "" }),
      ],
    },
  }),
  "view.changes": view({
    name: "changes",
    description: "A proposal from a connected app, and notes others changed.",
    args: {},
    value: changesValue(
      { notes: [{ id: "doc_00002", title: "Q4 planning", icon: null, at: NOW - 7_200_000, actors: ["p_maya", "ai"], added: 3, edited: 1, removed: 0, more: false }], people: { p_maya: { name: "Maya" }, ai: { name: "Foli AI" } } },
      [{ id: "prop_1", documentId: "doc_00001", title: "Kyoto in November", sourceName: "Claude", summary: "Add a packing list", createdAt: NOW - 600_000, problem: null }],
    ),
  }),
  "view.notifications.list": view({
    name: "notifications.list",
    description: "The bell: a comment, a workspace invitation and a page invitation.",
    args: {},
    value: {
      unread: 2,
      rows: [
        notificationRow({ id: "n1", kind: "comment", title: "Maya commented on Q4 planning", body: "Can we move this to Friday?", fileId: null, actorName: "Maya", actorAvatarUrl: null, documentId: "doc_00002", toChanges: false, documentTitle: "Q4 planning", threadId: "th_1", blockId: null, count: 1, inviteId: null, pageInviteId: null, createdAt: NOW - 1_800_000, read: false }),
        notificationRow({ id: "n2", kind: "invite", title: "Sam invited you to Airly Studio", body: null, fileId: null, actorName: "Sam", actorAvatarUrl: null, documentId: null, toChanges: false, documentTitle: null, threadId: null, blockId: null, count: 1, inviteId: "inv_1", pageInviteId: null, createdAt: NOW - DAY, read: false }),
        notificationRow({ id: "n3", kind: "share", title: "Lee shared Recipes with you", body: null, fileId: null, actorName: "Lee", actorAvatarUrl: null, documentId: null, toChanges: false, documentTitle: null, threadId: null, blockId: null, count: 1, inviteId: null, pageInviteId: "pinv_1", createdAt: NOW - 2 * DAY, read: true }),
        notificationRow({ id: "n4", kind: "share", title: "Maya shared the folder “Garden club” with you", body: null, fileId: null, actorName: "Maya", actorAvatarUrl: null, documentId: null, toChanges: false, documentTitle: null, threadId: null, blockId: null, count: 1, inviteId: null, pageInviteId: null, folderId: "fld_garden", createdAt: NOW - 3 * DAY, read: true }),
        notificationRow({ id: "n5", kind: "share", title: "Sam invited you to the folder “Recipes”", body: null, fileId: null, actorName: "Sam", actorAvatarUrl: null, documentId: null, toChanges: false, documentTitle: null, threadId: null, blockId: null, count: 1, inviteId: null, pageInviteId: null, folderInviteId: "finv_1", createdAt: NOW - 4 * DAY, read: false }),
      ],
    },
  }),
  "view.search": view({
    name: "search",
    description: "Search this space: a title match, a match in a PDF, and one by meaning.",
    args: { text: "kyoto", meaning: true, creatorId: "prof_1" },
    value: {
      text: "kyoto",
      meaningAvailable: true,
      hits: [
        ...searchHits(
          [
            { id: "doc_00001", title: "Kyoto in November", icon: "🗺️", kind: "document", updatedAt: NOW, snippet: "…the ryokan in Kyoto for three nights…", match: null, archived: false, homeFolder: { id: "fld_trips", name: "Trips", color: "moss" } },
            { id: "doc_00005", title: "Rail passes", icon: null, kind: "document", updatedAt: NOW - DAY, snippet: "Tokyo to Kyoto, 2h15", match: { blockId: "blk_pdf", page: 3 }, archived: false, homeFolder: null },
          ],
          () => ({ space: "personal", name: "Personal" }),
        ),
        { id: "doc_00009", title: "Temples to see", icon: null, snippet: "Fushimi Inari at dawn", folder: null, updatedAt: 0, archived: false, kind: "document", space: "personal", spaceName: "Personal", matchIn: "meaning", blockId: null, page: null, source: null },
      ],
    },
  }),
  "view.search.everywhere": view({
    name: "search",
    description: "Search every space of this place.",
    args: { text: "launch", scope: "everywhere" },
    value: {
      text: "launch",
      meaningAvailable: false,
      hits: searchHits([{ id: "doc_s1", title: "Launch plan", icon: "🚀", kind: "document", updatedAt: NOW, snippet: "Launch on the 12th", match: null, archived: false, homeFolder: null, place: { id: "ws_studio", name: "Airly Studio" } }], (p) => ({ space: p?.id ?? null, name: p?.name ?? null })),
    },
  }),
  "list.notes.filter": story("notes.list", "A filter over the whole list: only matching notes, from every page.", { view: "all", filter: "plan" }, [
    { ids: rows(40).filter((r) => r.title.toLowerCase().includes("plan")), window: { start: 0, count: 50 }, complete: true },
  ]),
  "list.notes.trash": story("notes.list", "Trash, with when each note went there.", { view: "trash" }, [{ ids: [seedRow(3, { inTrash: true, deletedAt: NOW - 2 * DAY }), seedRow(4, { inTrash: true, deletedAt: NOW - 5 * DAY })], window: { start: 0, count: 50 }, complete: true }]),
  "command.note.deleteForever": command({ name: "note.deleteForever", description: "Delete notes in Trash for good.", args: { ids: ["doc_00004"] }, result: { done: ["doc_00004"], skipped: 0, queued: false } }),
  "command.note.duplicate": command({ name: "note.duplicate", description: "Duplicate a note.", args: { id: "doc_00001" }, result: { id: "doc_00099" } }),
  "command.note.picture": command({ name: "note.picture", description: "A note drawn small for a tab's picture (revision 20): its top as a page of HTML.", args: { id: "doc_00001", title: "Weekly plan" }, result: { html: "<!doctype html><html><head><style></style></head><body><main><h1>Weekly plan</h1></main></body></html>" } }),
  "command.note.copyTo": command({ name: "note.copyTo", description: "Copy notes into a workspace's folder.", args: { ids: ["doc_00001"], space: "ws_studio", folderId: "fld_work" }, result: { done: ["doc_00100"], skipped: 0, queued: false } }),
  "command.note.moveTo": command({ name: "note.moveTo", description: "Move notes into a workspace's folder; one stayed.", args: { ids: ["doc_00001", "doc_00002"], space: "ws_studio", folderId: "fld_work" }, result: { done: ["doc_00001"], skipped: 1, queued: false } }),
  "command.folder.moveTo": command({ name: "folder.moveTo", description: "Move a folder with everything in it to a workspace.", args: { id: "fld_trips", space: "ws_studio", parentId: null }, result: { id: "fld_00100", notes: 12, left: 1, problem: "Encrypted notes can't move to another place. Copy it there instead.", continuing: false } }),
  "command.folder.copyTo": command({ name: "folder.copyTo", description: "Copy a large folder into a workspace's folder; the rest follows in the background.", args: { id: "fld_trips", space: "ws_studio", parentId: "fld_work" }, result: { id: "fld_00101", notes: 60, left: 0, problem: null, continuing: true } }),
  "command.note.reorder": command({ name: "note.reorder", description: "Manual sort: put a note right after another.", args: { id: "doc_00003", afterId: "doc_00001", view: "folder", folderId: "fld_trips" }, result: { ok: true } }),
  "command.note.showInRecent": command({ name: "note.showInRecent", description: "Undo of removing from recents.", args: { ids: ["doc_00002"] }, result: { hidden: 1 } }),
  "command.template.create": command({ name: "template.create", description: "A new template of your own.", args: { title: "Trip plan", open: true }, result: { id: "01JB7ZA1B2C3D4E5F6G7H8J9K0" } }),
  "command.trash.empty": command({ name: "trash.empty", description: "Empty Trash.", args: {}, result: { deleted: 12, skipped: 2, continuing: false } }),
  "command.folder.rename": command({ name: "folder.rename", description: "Rename a folder.", args: { id: "fld_trips", name: "Travel" }, result: { ok: true } }),
  "command.folder.setColor": command({ name: "folder.setColor", description: "A folder's colour back to the default.", args: { id: "fld_trips", color: null }, result: { ok: true } }),
  "command.folder.move": command({ name: "folder.move", description: "Nest a folder, first among its new siblings.", args: { id: "fld_iceland", parentId: "fld_japan", afterId: null }, result: { ok: true } }),
  "command.folder.setSidebarOrder": command({ name: "folder.setSidebarOrder", description: "The sidebar's own order: Work above Trips (the folders' rank is untouched).", args: { ids: ["fld_work", "fld_trips", "fld_japan", "fld_kyoto", "fld_iceland"] }, result: { ok: true } }),
  "command.folder.setSidebarOrder.reset": command({ name: "folder.setSidebarOrder", description: "Back to rank order.", args: { ids: null }, result: { ok: true } }),
  "command.folder.move.descendant": command({ name: "folder.move", description: "A folder can't go inside its own subfolder.", args: { id: "fld_trips", parentId: "fld_kyoto", afterId: null }, error: { code: "folder_descendant", message: "A folder can't go inside one of its subfolders." } }),
  "command.folder.delete": command({ name: "folder.delete", description: "Delete a folder (its notes go to Drafts, subfolders up a level).", args: { id: "fld_work" }, result: { ok: true } }),
  "command.tag.update": command({ name: "tag.update", description: "Rename a tag and change its colour.", args: { id: "tag_travel", name: "Trips", color: "moss" }, result: { ok: true } }),
  "command.tag.delete": command({ name: "tag.delete", description: "Delete a tag (removed from every note).", args: { id: "tag_travel" }, result: { ok: true } }),
  "command.changes.markSeen": command({ name: "changes.markSeen", description: "Seen these changes.", args: { ids: ["doc_00002"] }, result: { ok: true } }),
  "command.proposal.accept": command({ name: "proposal.accept", description: "Accept a proposed change.", args: { id: "prop_1" }, result: { ok: true } }),
  "command.proposal.reject": command({ name: "proposal.reject", description: "Reject a proposed change.", args: { id: "prop_1" }, result: { ok: true } }),
  "command.notification.markRead": command({ name: "notification.markRead", description: "Mark as unread.", args: { ids: ["n1"], read: false }, result: { ok: true } }),
  "command.notification.markAllRead": command({ name: "notification.markAllRead", description: "Mark all as read.", args: {}, result: { ok: true } }),
  "command.notification.remove": command({ name: "notification.remove", description: "Remove a notification.", args: { ids: ["n3"] }, result: { ok: true } }),
  "command.invite.accept": command({ name: "invite.accept", description: "Join a workspace.", args: { inviteId: "inv_1" }, result: { ok: true } }),
  "command.pageInvite.accept": command({ name: "pageInvite.accept", description: "Accept a shared page and open it.", args: { inviteId: "pinv_1" }, result: { noteId: "doc_s2" } }),

  // ---- revision 5
  "view.tasks.list": view({ name: "tasks.list", description: "Today: tasks grouped by note, one overdue.", args: { view: "today" }, value: { view: "today", groups: taskGroups("today", TASKS.map((t) => taskRow(t, TODAY)), TODAY), total: TASKS.length } }),
  "view.tasks.list.upcoming": view({ name: "tasks.list", description: "Upcoming: tasks grouped by day.", args: { view: "upcoming", space: "ws_studio" }, value: { view: "upcoming", groups: taskGroups("upcoming", UPCOMING.map((t) => taskRow(t, TODAY)), TODAY), total: UPCOMING.length } }),
  "view.tasks.counts": view({ name: "tasks.counts", description: "The task views' counts.", args: {}, value: { inbox: 3, today: 2, upcoming: 5, all: 12, mine: 7 } }),
  "view.tasks.range": view({ name: "tasks.range", description: "A week of tasks for the calendar.", args: { from: "2026-10-19", to: "2026-10-25", includeCompleted: true }, value: { tasks: [...TASKS, ...UPCOMING].map((t) => taskRow(t, TODAY)) } }),
  "view.calendars.events": view({
    name: "calendars.events",
    description: "Events from subscribed calendars in a range.",
    args: { from: Date.UTC(2026, 9, 19), to: Date.UTC(2026, 9, 26) },
    value: {
      events: [
        { id: "ev1", calendarId: "cal1", calendarName: "Work", color: "accent", title: "Standup", location: "Zoom", description: "", start: Date.UTC(2026, 9, 24, 3, 0), end: Date.UTC(2026, 9, 24, 3, 15), allDay: false },
        { id: "ev2", calendarId: "cal2", calendarName: "Holidays", color: "moss", title: "Durga Puja", location: "", description: "", start: Date.UTC(2026, 9, 21), end: Date.UTC(2026, 9, 22), allDay: true },
      ],
    },
  }),
  "view.calendars.list": view({
    name: "calendars.list",
    description: "Subscribed calendars, one failing.",
    args: {},
    value: {
      calendars: [
        { id: "cal1", name: "Work", url: "https://calendar.example.com/work.ics", color: "accent", visible: true, lastFetchedAt: NOW - 600_000, lastError: null, eventCount: 120, loading: false, truncated: false },
        { id: "cal2", name: "Holidays", url: "https://calendar.example.com/bd.ics", color: "moss", visible: false, lastFetchedAt: NOW - DAY, lastError: "The calendar's server didn't answer.", eventCount: 40, loading: false, truncated: true },
      ],
    },
  }),
  "view.members": view({
    name: "members",
    description: "A workspace's members, for assigning tasks.",
    args: { space: "ws_studio" },
    value: {
      members: [
        { id: "prof_1", name: "Faisal", email: "faisal@example.com", role: "admin", isYou: true },
        { id: "prof_2", name: "Maya", email: "maya@example.com", role: "member", isYou: false },
      ],
    },
  }),
  "view.task.parse": view({ name: "task.parse", description: "Quick Add reads a date and a repeat.", args: { text: "water the plants tomorrow 9am every monday" }, value: parsedTask("water the plants tomorrow 9am every monday") }),
  "view.task.parse.plain": view({ name: "task.parse", description: "Nothing to read: the words as typed.", args: { text: "Buy milk" }, value: parsedTask("Buy milk") }),
  "command.task.create": command({ name: "task.create", description: "Quick Add a task to the Inbox (the date read from the words).", args: { text: "call Sam tomorrow 3pm" }, result: { id: "blk_t9", noteId: "doc_inbox", where: "Inbox" } }),
  "command.task.create.note": command({ name: "task.create", description: "A task in a note, with the date kept as words.", args: { text: "read chapter 3 by friday", noteId: "doc_00003", keepText: true, priority: "high" }, result: { id: "blk_t10", noteId: "doc_00003", where: "Reading list" } }),
  "command.task.update": command({ name: "task.update", description: "Check off a task.", args: { id: "blk_t1", checked: true }, result: { ok: true } }),
  "command.task.update.date": command({ name: "task.update", description: "Move a task to tomorrow and clear its time.", args: { id: "blk_t2", dueDate: "2026-10-25", dueTime: null }, result: { ok: true } }),
  "command.task.update.encrypted": command({ name: "task.update", description: "A task in an encrypted note is changed in the note itself.", args: { id: "blk_t3", checked: true }, error: { code: "e2ee_device_only", message: "Open the note to change this task." } }),
  "command.task.moveToNote": command({ name: "task.moveToNote", description: "Move a task into another note.", args: { id: "blk_t1", noteId: "doc_00002" }, result: { ok: true } }),
  "command.calendar.add": command({ name: "calendar.add", description: "Subscribe to a calendar by its link.", args: { url: "https://calendar.example.com/work.ics", name: "Work" }, result: { id: "cal1" } }),
  "command.calendar.update": command({ name: "calendar.update", description: "Hide a calendar's events.", args: { id: "cal2", visible: false }, result: { ok: true } }),
  "command.calendar.remove": command({ name: "calendar.remove", description: "Unsubscribe.", args: { id: "cal2" }, result: { ok: true } }),
  "command.calendar.refresh": command({ name: "calendar.refresh", description: "Fetch a calendar again now.", args: { id: "cal1" }, result: { ok: true } }),

  // ---- revision 6
  "view.account.details": view({
    name: "account.details",
    description: "The open account for the switcher: plan, storage, devices, spaces.",
    args: {},
    value: {
      profile: { id: "prof_1", name: "Faisal", email: "faisal@example.com", avatarUrl: null },
      plan: { tier: "pro", id: "personal_pro_month", paid: true, trialing: false, trialEndsAt: null, ai: false },
      storage: { usedBytes: 1_200_000_000, limitBytes: 10_000_000_000 },
      devicesActive: 3,
      deviceLimit: null,
      spaces: [
        { id: "personal", kind: "personal", name: "Personal", logoUrl: null, role: "owner", storage: { usedBytes: 1_200_000_000, limitBytes: 10_000_000_000 }, planName: "Pro" },
        { id: "ws_studio", kind: "workspace", name: "Airly Studio", logoUrl: "https://example.com/logo.png", role: "admin", storage: { usedBytes: 300_000_000, limitBytes: 5_000_000_000 }, planName: "Team" },
      ],
    },
  }),
  "view.settings.account": view({ name: "settings.account", description: "Settings > Account.", args: {}, value: { name: "Faisal", email: "faisal@example.com", avatarUrl: null, timeZone: "Asia/Dhaka" } }),
  "view.settings.general": view({ name: "settings.general", description: "Settings > General.", args: {}, value: { timeZone: "Asia/Dhaka", locale: "en", reviewAppEdits: true } }),
  "view.settings.appearance": view({ name: "settings.appearance", description: "Settings > Appearance.", args: {}, value: { appearance: "dark", editorZoom: 1.1, editorZooms: [0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.35] } }),
  "view.settings.notifications": view({
    name: "settings.notifications",
    description: "Settings > Notifications: comments only in the app, replies follow comments by email.",
    args: {},
    value: notificationSettings({ mentions: true, comments: true, shares: true, invites: false, digest: "daily", productEmail: false, inApp: { comments: false } }, true),
  }),
  "view.settings.ai": view({ name: "settings.ai", description: "Settings > Foli AI, the basics.", args: {}, value: { included: true, enabled: true, history: true, memory: false, suggestions: true, attachments: true, webResearch: true, digests: false, readImages: false, deviceText: true } }),
  "view.settings.security": view({
    name: "settings.security",
    description: "Where the account is signed in, with two-step on, one passkey, and password plus Google sign-in.",
    args: {},
    value: {
      sessions: [
        { id: "sess_1", label: "iPhone 17 Pro", client: "ios", current: true, lastSeenAt: NOW, createdAt: NOW - 30 * DAY },
        { id: "sess_2", label: "Safari on Mac", client: "web", current: false, lastSeenAt: NOW - 3 * DAY },
      ],
      twoFactor: true,
      passkeys: [{ id: "pk_1", name: "iCloud Keychain", createdAt: NOW - 40 * DAY, lastUsedAt: NOW - DAY, backedUp: true }],
      methods: ["password", "google"],
      methodRows: [{ id: "apple", linked: false, linkedAt: null }, { id: "google", linked: true, linkedAt: NOW - 60 * DAY }],
    },
  }),
  "view.device.storage": view({
    name: "device.storage",
    description: "Keep all notes on: Personal live, a workspace still filling, one encrypted space.",
    args: {},
    value: {
      place: "acct:faisal",
      keepAll: true,
      available: true,
      spaces: [
        { space: "personal", name: "Personal", phase: "live", have: 412, total: 412 },
        { space: "ws_studio", name: "Airly Studio", phase: "filling", have: 120, total: 380 },
        { space: "ws_private", name: "Private", phase: "encrypted", have: 0, total: null },
      ],
      notesKept: 532,
      attachmentsKept: 48,
      attachmentsBytes: 210_000_000,
      usedBytes: 260_000_000,
      freeBytes: 40_000_000_000,
      attachmentLimitBytes: 2_000_000_000,
      waiting: 0,
    },
  }),
  "view.sharing.get": view({
    name: "sharing.get",
    description: "A workspace note: two people, a pending invitation, one public link.",
    args: { id: "doc_00002" },
    value: sharingValue(
      "doc_00002",
      {
        accessMode: "workspace",
        yourAccess: "manage",
        canManage: true,
        canShare: true,
        maxRole: "editor",
        youAreGuest: false,
        ownerName: "Faisal",
        sharedBy: null,
        people: [
          { profileId: "prof_1", displayName: "Faisal", email: "faisal@example.com", role: "editor", guest: false, isYou: true, canChange: false },
          { profileId: "prof_9", displayName: "Lee", email: "lee@example.com", role: "commenter", guest: true, isYou: false, canChange: true },
        ],
        pendingInvites: [{ id: "pinv_2", email: "kim@example.com", role: "viewer", expiresAt: NOW + 10 * DAY, expired: false }],
        links: [{ id: "lnk_1", tokenHint: "k3Xa", expiresAt: null, expired: false, hasPassword: false, allowIndexing: false, theme: "article", viewCount: 42, createdAt: NOW - 7 * DAY }],
        publicLinksAvailable: true,
      },
      false,
    ),
  }),
  "view.invite.preview": view({ name: "invite.preview", description: "A workspace invitation link opened in the app.", args: { kind: "workspace", token: "tok_ws" }, value: { valid: true, kind: "workspace", inviterName: "Sam", name: "Airly Studio", roleLabel: "Member", emailMatches: true } }),
  "view.invite.preview.invalid": view({ name: "invite.preview", description: "An invitation that expired or was used.", args: { kind: "page", token: "tok_old" }, value: { valid: false, kind: "page", inviterName: null, name: null, roleLabel: null, emailMatches: false } }),
  "view.settings.query.desktop": view({
    name: "settings.query",
    description: "Settings > Desktop app on the Mac: the Mac app's own settings, worded as the web shows them.",
    args: { key: "desktop" },
    value: { data: { bridge: true, loaded: true, settings: { quickAddShortcut: "Alt+Space", shortcutLabel: "⌥Space", defaultShortcut: "Alt+Space", defaultLabel: "⌥Space", error: null, openAtLogin: true, menuBarIcon: true, notifications: false, spotlight: true } } },
  }),
  "command.settings.run.lock": command({ name: "settings.run", description: "Settings > Library: ask for Touch ID again after 5 minutes.", args: { key: "library.lock", args: { lockAfter: 300 } }, result: { data: { ok: true } } }),
  "command.settings.update": command({ name: "settings.update", description: "Change the name and appearance.", args: { name: "Faisal Islam", appearance: "light" }, result: { ok: true } }),
  "command.settings.setAiPref": command({ name: "settings.setAiPref", description: "Turn Foli AI's memory off.", args: { key: "memory", on: false }, result: { ok: true } }),
  "command.settings.setNotificationTopic": command({ name: "settings.setNotificationTopic", description: "Mentions: email off, the bell on.", args: { topic: "mentions", inApp: true, email: false }, result: { ok: true } }),
  "command.settings.setNotificationEmails": command({ name: "settings.setNotificationEmails", description: "A daily digest email.", args: { digest: "daily" }, result: { ok: true } }),
  "command.settings.removeAvatar": command({ name: "settings.removeAvatar", description: "Remove the profile picture.", args: {}, result: { ok: true } }),
  "command.session.revoke": command({ name: "session.revoke", description: "Sign out another device.", args: { id: "sess_2" }, result: { ok: true } }),
  "command.sharing.invite": command({ name: "sharing.invite", description: "Share a note by email (no account yet: an invitation goes out).", args: { noteId: "doc_00002", email: "kim@example.com", role: "viewer" }, result: { status: "invited" } }),
  "command.sharing.revoke": command({ name: "sharing.revoke", description: "Remove someone's access.", args: { noteId: "doc_00002", profileId: "prof_9" }, result: { ok: true } }),
  "command.sharing.setRole": command({ name: "sharing.setRole", description: "Make someone an editor of a note.", args: { noteId: "doc_00002", profileId: "prof_9", role: "editor" }, result: { ok: true } }),
  "command.device.keepAll": command({ name: "device.keepAll", description: "Keep all notes on this device.", args: { on: true }, result: { ok: true } }),
  "command.device.download": command({ name: "device.download", description: "Download everything now (the copy runs in the foreground).", args: {}, result: { ok: true } }),
  "command.device.removeCopy": command({ name: "device.removeCopy", description: "Remove the copy; two changes still waiting, so it asks first.", args: {}, result: { removed: false, waiting: 2 } }),
  "command.device.removeCopy.force": command({ name: "device.removeCopy", description: "Remove the copy anyway (waiting changes stay).", args: { force: true }, result: { removed: true, waiting: 2 } }),
  "command.device.removeFiles": command({ name: "device.removeFiles", description: "Remove the kept attachments.", args: {}, result: { ok: true } }),
  "command.invite.decline": command({ name: "invite.decline", description: "Decline a workspace invitation from the bell.", args: { kind: "workspace", inviteId: "winv_1" }, result: { ok: true } }),
  "command.invite.decline.page": command({ name: "invite.decline", description: "Decline a page invitation from its link.", args: { kind: "page", token: "tok_abc" }, result: { ok: true } }),
  "command.invite.decline.folder": command({ name: "invite.decline", description: "Decline a folder invitation from the bell (revision 12).", args: { kind: "folder", inviteId: "finv_1" }, result: { ok: true } }),
  "command.invite.acceptLink.folder": command({ name: "invite.acceptLink", description: "Accept a folder invitation link and open the folder (revision 12).", args: { kind: "folder", token: "tok_folder" }, result: { noteId: null, space: null, folderId: "fld_recipes" } }),
  "view.invite.preview.folder": view({ name: "invite.preview", description: "A folder invitation link opened in the app (revision 12).", args: { kind: "folder", token: "tok_folder" }, value: { valid: true, kind: "folder", inviterName: "Sam", name: "Recipes", roleLabel: "Can view", emailMatches: true } }),
  "view.folderSharing.get": view({
    name: "folderSharing.get",
    description: "A Personal folder shared with a guest, an invitation waiting, and someone from the folder above.",
    args: { id: "fld_garden" },
    value: folderSharingValue({
      folder: { id: "fld_garden", name: "Garden club", color: "moss" },
      yourAccess: "manage",
      canManage: true,
      youAreGuest: false,
      ownerName: "Faisal",
      workspaceName: null,
      personal: true,
      sharedBy: null,
      people: [{ profileId: "prof_9", displayName: "Lee", email: "lee@example.com", role: "editor", guest: true, isYou: false, canChange: true }],
      inherited: [{ folderId: "fld_home", folderName: "Home", people: [{ profileId: "prof_4", displayName: "Maya", role: "viewer", guest: true, isYou: false }] }],
      pendingInvites: [{ id: "finv_2", email: "kim@example.com", role: "viewer", expiresAt: NOW + 10 * DAY, expired: false }],
      noteCount: 12,
      blocked: null,
    }),
  }),
  "view.folderSharing.get.guest": view({
    name: "folderSharing.get",
    description: "The same folder seen by the guest: only their own access.",
    args: { id: "fld_garden" },
    value: folderSharingValue({
      folder: { id: "fld_garden", name: "Garden club", color: "moss" },
      yourAccess: "write",
      canManage: false,
      youAreGuest: true,
      ownerName: "Faisal",
      workspaceName: null,
      personal: true,
      sharedBy: "Faisal",
      people: [{ profileId: "prof_9", displayName: "Lee", email: null, role: "editor", guest: true, isYou: true, canChange: false }],
      inherited: [],
      pendingInvites: [],
      noteCount: 12,
      blocked: null,
    }),
  }),
  "view.shared.folders": view({
    name: "shared.folders",
    description: "Folders shared with this person.",
    args: {},
    value: {
      rows: [
        sharedFolderRow({ id: "fld_garden", name: "Garden club", color: "moss", role: "editor", sharedBy: "Faisal", sharedAt: NOW - DAY, workspaceName: null, ownerName: "Faisal", noteCount: 12, updatedAt: NOW - 3_600_000, inYourPlace: false }),
        sharedFolderRow({ id: "fld_launch", name: "Launch", color: null, role: "viewer", sharedBy: "Maya", sharedAt: NOW - 6 * DAY, workspaceName: "Airly Studio", ownerName: "Maya", noteCount: 4, updatedAt: NOW - 2 * DAY, inYourPlace: false }),
      ],
    },
  }),
  "view.sharedFolder.open": view({
    name: "sharedFolder.open",
    description: "A shared folder opened like a folder: a subfolder and two notes.",
    args: { id: "fld_garden" },
    value: sharedFolderValue("fld_garden", {
      folder: { id: "fld_garden", name: "Garden club", color: "moss" },
      access: "write",
      inYourPlace: false,
      role: "editor",
      roleLabel: "Can edit",
      sharedBy: "Faisal",
      sharedFolderId: "fld_garden",
      ownerName: "Faisal",
      workspaceName: null,
      path: [],
      subfolders: [{ id: "fld_seeds", name: "Seeds", color: null, noteCount: 3 }],
      notes: [
        { id: "doc_g1", title: "Seed list", icon: null, kind: "document", excerpt: "Tomatoes, basil, beans.", updatedAt: NOW - 3_600_000, access: "write" },
        { id: "doc_g2", title: "Plot map", icon: "🗺️", kind: "document", excerpt: "", updatedAt: NOW - DAY, access: "write" },
      ],
    }),
  }),
  "view.sharedFolder.open.gone": view({ name: "sharedFolder.open", description: "A folder that was unshared or deleted.", args: { id: "fld_gone" }, value: sharedFolderValue("fld_gone", null) }),
  "view.notes.moveCheck": view({
    name: "notes.moveCheck",
    description: "Moving a note out of a shared folder: ask first.",
    args: { ids: ["doc_g1"], folderId: null },
    value: moveCheckValue({ gainCount: 0, loseCount: 1, gains: [], loses: ["Lee"] }, 1, "Drafts"),
  }),
  "view.notes.moveCheck.none": view({ name: "notes.moveCheck", description: "A move that changes nobody's access: move without asking.", args: { ids: ["doc_00001"], folderId: "fld_trips" }, value: moveCheckValue({ gainCount: 0, loseCount: 0, gains: [], loses: [] }, 1, "Trips") }),
  "command.folderSharing.invite": command({ name: "folderSharing.invite", description: "Share a folder with an existing account.", args: { folderId: "fld_garden", email: "lee@example.com", role: "editor" }, result: { status: "shared" } }),
  "command.folderSharing.invite.email": command({ name: "folderSharing.invite", description: "Share a folder with an address that has no account: an invitation goes out.", args: { folderId: "fld_garden", email: "kim@example.com", role: "viewer" }, result: { status: "invited" } }),
  "command.folderSharing.setRole": command({ name: "folderSharing.setRole", description: "Make someone a commenter on a folder.", args: { folderId: "fld_garden", profileId: "prof_9", role: "commenter" }, result: { ok: true } }),
  "command.folderSharing.revoke": command({ name: "folderSharing.revoke", description: "Remove someone from a folder (their own id: leave it).", args: { folderId: "fld_garden", profileId: "prof_9" }, result: { ok: true } }),
  "command.folderSharing.cancelInvite": command({ name: "folderSharing.cancelInvite", description: "Cancel a folder invitation.", args: { inviteId: "finv_2" }, result: { ok: true } }),
  "command.folderInvite.accept": command({ name: "folderInvite.accept", description: "Accept a folder invitation from the bell and open the folder.", args: { inviteId: "finv_1" }, result: { folderId: "fld_recipes" } }),
  "view.graph": view({
    name: "graph",
    description: "Three notes, two of them linked, and a person one mentions, laid out by the web's force layout.",
    args: {},
    value: graphValue(
      {
        full: true,
        note: null,
        upgrade: false,
        truncated: false,
        nodes: [
          { id: "doc_00001", kind: "note", label: "Kyoto in November", folderId: "fld_trips", tagIds: ["tag_travel"], createdAt: 1792000000000, updatedAt: 1792828800000 },
          { id: "doc_00002", kind: "note", label: "Packing list", folderId: "fld_trips", tagIds: [], createdAt: 1792100000000, updatedAt: 1792700000000 },
          { id: "doc_00003", kind: "note", label: "Reading list", folderId: null, tagIds: [], createdAt: 1791000000000, updatedAt: 1791500000000 },
          { id: "ent_sam", kind: "person", label: "Sam" },
        ],
        edges: [
          { source: "doc_00001", target: "doc_00002", kind: "link", inferred: false, createdAt: 1792200000000 },
          { source: "doc_00001", target: "ent_sam", kind: "mention", inferred: true },
        ],
        folders: [{ id: "fld_trips", name: "Trips", color: "blue" }],
        tags: [{ id: "tag_travel", name: "travel", color: "green" }],
        suggested: [{ source: "doc_00002", target: "doc_00003", entities: ["Sam", "Kyoto"] }],
        duplicates: [],
      },
      layOut(
        [
          { id: "doc_00001", kind: "note", label: "Kyoto in November" },
          { id: "doc_00002", kind: "note", label: "Packing list" },
          { id: "doc_00003", kind: "note", label: "Reading list" },
          { id: "ent_sam", kind: "person", label: "Sam" },
        ],
        [
          { source: "doc_00001", target: "doc_00002", kind: "link", inferred: false },
          { source: "doc_00001", target: "ent_sam", kind: "mention", inferred: true },
        ],
      ),
      [{ id: "gv_1", name: "Trips only", settings: '{"filter":{"folders":["fld_trips"]},"colorBy":"folder"}' }],
    ),
  }),
  "view.graph.views": view({ name: "graph.views", description: "One saved Foli DNA view, for the sidebar (revision 28).", args: {}, value: { views: [{ id: "gv_1", name: "Trips only", settings: '{"filter":{"folders":["fld_trips"]},"colorBy":"folder"}' }] } }),
  "view.reviews": view({
    name: "reviews",
    description: "One new flashcard due now, everywhere.",
    args: {},
    value: reviewsValue({
      cards: [
        { blockId: "blk_card1", kind: "flashcard", documentId: "doc_00001", documentTitle: "Kyoto in November", front: "Where is the moss garden?", back: "Saiho-ji", isNew: true, lastReview: null, intervals: { again: 60_000, hard: 360_000, good: 600_000, easy: 345_600_000 } },
      ],
      counts: { due: 0, new: 1, later: 0 },
      total: 1,
      hasCards: true,
      documentTitle: null,
      newPerDay: 20,
    }),
  }),
  "view.reviews.empty": view({ name: "reviews", description: "Nothing to review and no cards yet.", args: {}, value: reviewsValue({ cards: [], counts: { due: 0, new: 0, later: 0 }, total: 0, hasCards: false, documentTitle: null, newPerDay: 20 }) }),
  "view.recent.viewed": view({ name: "recent.viewed", description: "The notes opened last, for ⌘K's Recent.", args: {}, value: { rows: [{ id: "doc_00001", title: "Kyoto in November", icon: null, updatedAt: 1792828800000 }] } }),
  "command.review.rate": command({ name: "review.rate", description: "A card known well.", args: { blockId: "blk_card1", rating: "good", lastReview: null }, result: { ok: true } }),
  "command.graph.link": command({ name: "graph.link", description: "Link a suggested note from Foli DNA (revision 28): Related: [[Reading list]] goes at the end of Packing list.", args: { noteId: "doc_00002", targetId: "doc_00003" }, result: { ok: true } }),
  "command.graph.saveView": command({ name: "graph.saveView", description: "Save a Foli DNA view (revision 28).", args: { name: "Trips only", settings: '{"filter":{"folders":["fld_trips"]},"colorBy":"folder"}' }, result: { id: "gv_1" } }),
  "command.graph.tag": command({ name: "graph.tag", description: "Tag two notes picked on Foli DNA (revision 28); one already has the tag.", args: { notes: [{ id: "doc_00001", tagIds: ["tag_travel"] }, { id: "doc_00002", tagIds: [] }], tagId: "tag_travel" }, result: { tagged: 1 } }),
  "command.graph.removeView": command({ name: "graph.removeView", description: "Remove a saved Foli DNA view (revision 28).", args: { id: "gv_1" }, result: { ok: true } }),
  "command.review.setNewPerDay": command({ name: "review.setNewPerDay", description: "Ten new cards a day.", args: { value: 10 }, result: { ok: true } }),
  "command.support.send": command({ name: "support.send", description: "Send a support request from the app.", args: { topic: "sync", message: "My notes didn't sync after I came back online." }, result: { number: 1042 } }),
  "command.folder.lock": command({ name: "folder.lock", description: "Make a folder always fully encrypted.", args: { id: "fld_work", locked: true }, result: { ok: true } }),
  "command.ai.generate": command({ name: "ai.generate", description: "A template written by Foli AI.", args: { kind: "template", instruction: "A weekly review with wins, problems and next steps" }, result: { title: "Weekly review", text: "## Wins\n\n- \n\n## Problems\n\n- \n\n## Next steps\n\n- [ ] " } }),
  "command.ai.saveDraft": command({ name: "ai.saveDraft", description: "Save the draft as a template.", args: { kind: "template", title: "Weekly review", text: "## Wins\n\n- " }, result: { id: "doc_00090" } }),
  "command.sharing.cancelInvite": command({ name: "sharing.cancelInvite", description: "Cancel an invitation.", args: { inviteId: "pinv_2" }, result: { ok: true } }),
  "command.sharing.setAccessMode": command({ name: "sharing.setAccessMode", description: "Only the people listed.", args: { noteId: "doc_00002", mode: "restricted" }, result: { ok: true } }),
  "command.publicLink.create": command({ name: "publicLink.create", description: "A public link with the Article look.", args: { noteId: "doc_00002", theme: "article" }, result: { id: "lnk_2", url: "https://app.folevi.com/s/k3XaQ9vY2mP4tR7w" } }),
  "command.publicLink.create.encrypted": command({ name: "publicLink.create", description: "An encrypted note's link (revision 8): its key in the link's fragment, made on this device.", args: { noteId: "doc_sealed" }, result: { id: "lnk_e1", url: "https://app.folevi.com/s/q7Lm2Zx9#k=Vh3bS0eQ" } }),
  "command.publicLink.create.copy": command({ name: "publicLink.create", description: "A readable copy of an encrypted note (after the person confirmed).", args: { noteId: "doc_sealed", plainCopy: true }, result: { id: "lnk_e2", url: "https://app.folevi.com/s/Rt5yW8cK" } }),
  "command.publicLink.setTheme": command({ name: "publicLink.setTheme", description: "Change a link's look.", args: { linkId: "lnk_1", theme: "minimal" }, result: { ok: true } }),
  "command.publicLink.revoke": command({ name: "publicLink.revoke", description: "Turn a link off.", args: { linkId: "lnk_1" }, result: { ok: true } }),
  "command.invite.acceptLink": command({ name: "invite.acceptLink", description: "Accept a page invitation link and open the page.", args: { kind: "page", token: "tok_page" }, result: { noteId: "doc_s2", space: null, folderId: null } }),
  "editor.insert.slash": editor({ name: "insert", description: "Type / at the caret: the slash menu opens.", args: { kind: "slash" }, result: { ok: true } }),
  "editor.web.show.privacy": editor({ name: "web.show", description: "Show Settings > Privacy as a web page.", args: { page: "settings.privacy" }, result: { id: "settings.privacy", ready: true } }),
  "editor.web.show.deleteAccount": editor({ name: "web.show", description: "Show the delete account page.", args: { page: "settings.deleteAccount" }, result: { id: "settings.deleteAccount", ready: true } }),
  "editor.web.show.query": editor({ name: "web.show", description: "Foli DNA around one note (revision 34: the page's query).", args: { page: "graph", query: "note=doc_00002" }, result: { id: "graph", ready: true } }),
  "editor.web.show": editor({ name: "web.show", description: "Show Connected apps (a web page with native bars).", args: { page: "settings.connectedApps" }, result: { id: "settings.connectedApps", ready: true } }),

  // ---- revision 7
  "view.ai.conversations": view({
    name: "ai.conversations",
    description: "Foli AI's conversations: one pinned, two recent, more to load.",
    args: {},
    value: {
      pinned: [conversationRow({ id: "conv_1", title: "Trip planning", pinned: true, context: "folder", lastMessageAt: NOW - 3_600_000, createdAt: NOW - 10 * DAY, shared: false })],
      recent: [
        conversationRow({ id: "conv_2", title: "Summarize Q4 planning", pinned: false, context: "note", lastMessageAt: NOW - DAY, createdAt: NOW - DAY, shared: false }),
        conversationRow({ id: "conv_3", title: "What's due this week?", pinned: false, context: "workspace", lastMessageAt: NOW - 2 * DAY, createdAt: NOW - 2 * DAY, shared: true }),
      ],
      more: true,
    },
  }),
  "view.ai.conversation": view({
    name: "ai.conversation",
    description: "A conversation: a question, a cited answer with a proposed note, and an answer still streaming.",
    args: { conversationId: "conv_1" },
    value: conversationValue({
      conversation: { id: "conv_1", title: "Trip planning", pinned: true, ephemeral: false, scope: { kind: "personal" }, context: { kind: "folder" }, shared: false, canShare: false, createdAt: NOW - 10 * DAY, lastMessageAt: NOW },
      messages: [
        { id: "msg_1", role: "user", text: "What's left to book for Kyoto?", citations: [], webCitations: [], suggestions: [], status: "done", live: false, phase: null, error: null, credits: null, attachments: [], actions: null, actionsOutcome: null, agent: null, memory: null, createdAt: NOW - 120_000 },
        {
          id: "msg_2",
          role: "assistant",
          text: "The rail pass is still open [1]. Want a packing list?",
          citations: [{ n: 1, noteId: "doc_00001", title: "Kyoto in November", blockId: "blk_rail" }],
          webCitations: [],
          suggestions: ["Make a packing list"],
          status: "done",
          live: false,
          phase: null,
          error: null,
          credits: 2,
          attachments: [],
          actions: [{ type: "createNote", title: "Packing list", markdown: "- Passport\n- Rail pass", folderId: "fld_trips", folderName: "Trips" }],
          actionsOutcome: null,
          agent: null,
          memory: { kind: "length", text: "Keeps answers short", status: "proposed" },
          createdAt: NOW - 110_000,
        },
        { id: "msg_3", role: "user", text: "Yes, and what's the weather like?", citations: [], webCitations: [], suggestions: [], status: "done", live: false, phase: null, error: null, credits: null, attachments: [], actions: null, actionsOutcome: null, agent: null, memory: null, createdAt: NOW - 10_000 },
        {
          id: "msg_3b",
          role: "assistant",
          text: "I can add the packing list to Kyoto in November.",
          citations: [],
          webCitations: [],
          suggestions: [],
          status: "done",
          live: false,
          phase: null,
          error: null,
          credits: 3,
          attachments: [],
          actions: null,
          actionsOutcome: null,
          agent: { steps: [{ tool: "read_note", count: 1, ok: true }], more: false, run: { id: "run_1", status: "preview", operations: [{ id: "op_1", kind: "edit_note", summary: "Add a packing list", status: "pending", error: null, noteId: "doc_00001", noteTitle: "Kyoto in November", markdown: null, edits: [{ action: "insert", before: "", after: "- Passport\n- Rail pass" }] }] } },
          memory: null,
          createdAt: NOW - 9_500,
        },
        { id: "msg_4", role: "assistant", text: "", citations: [], webCitations: [], suggestions: [], status: "streaming", live: true, phase: "Searching the web", error: null, credits: null, attachments: [], actions: null, actionsOutcome: null, agent: null, memory: null, createdAt: NOW - 9_000 },
      ],
    }),
  }),
  "view.ai.conversation.missing": view({ name: "ai.conversation", description: "Gone, or new and not sent yet.", args: { conversationId: "conv_gone" }, value: conversationValue(null) }),
  "view.ai.conversation.no-credits": view({
    name: "ai.conversation",
    description: "An answer refused for credits: the refusal is on the answer.",
    args: { conversationId: "conv_2" },
    value: {
      found: true,
      conversation: { id: "conv_2", title: "Summarize Q4 planning", pinned: false, ephemeral: false, space: "personal", context: "note", shared: false, canShare: false, createdAt: NOW - DAY, lastMessageAt: NOW },
      messages: [
        chatMessage({ id: "msg_9", role: "assistant", text: "", citations: [], webCitations: [], suggestions: [], status: "error", live: false, phase: null, error: { code: "out_of_credits", message: "You've used this month's AI credits. They reset on November 1.", action: "buy" }, credits: null, attachments: [], actions: null, actionsOutcome: null, agent: null, memory: null, createdAt: NOW }),
      ],
    },
  }),
  "view.ai.stream": view({ name: "ai.stream", description: "The answer's text so far.", args: { messageId: "msg_4" }, value: { messageId: "msg_4", text: "November in Kyoto is mild, 10 to 18" } }),
  "view.ai.stream.done": view({ name: "ai.stream", description: "Finished: read the message itself.", args: { messageId: "msg_2" }, value: { messageId: "msg_2", text: null } }),
  "view.ai.capabilities": view({
    name: "ai.capabilities",
    description: "What Foli AI can do here, with the credits that apply (R12.7, running low: the chat says how many are left).",
    args: {},
    value: { available: true, vision: true, webResearch: true, attachments: true, history: true, agent: true, unavailable: null, credits: { included: true, available: 8, low: true, resetsAt: 1793491200000, trialing: false, seat: false, canBuy: true } },
  }),
  "view.ai.capabilities.local": view({
    name: "ai.capabilities",
    description: "Local mode with no model on this device yet: nothing to ask, no credits.",
    args: {},
    value: { available: false, vision: false, webResearch: false, attachments: false, history: true, agent: false, unavailable: "setup", credits: null },
  }),
  "command.ai.send": command({ name: "ai.send", description: "A new conversation about a folder (the answer arrives through ai.conversation).", args: { text: "What's left to book?", context: { kind: "folder", ids: ["fld_trips"] } }, result: { conversationId: "01JB7ZC4N5P6Q7R8S9T0V1W2X3", messageId: null } }),
  "command.ai.send.web": command({ name: "ai.send", description: "A question in an existing conversation, searching the web.", args: { conversationId: "conv_1", text: "And the weather?", web: true, mode: "ask" }, result: { conversationId: "conv_1", messageId: null } }),
  "command.ai.stop": command({ name: "ai.stop", description: "Stop the answer being written.", args: { messageId: "msg_4" }, result: { ok: true } }),
  "command.ai.regenerate": command({ name: "ai.regenerate", description: "Write the last answer again.", args: { conversationId: "conv_1" }, result: { conversationId: "conv_1", messageId: null } }),
  "command.ai.edit": command({ name: "ai.edit", description: "Change a question and answer again.", args: { conversationId: "conv_1", messageId: "msg_3", text: "What's the weather in late November?" }, result: { conversationId: "conv_1", messageId: null } }),
  "command.ai.rename": command({ name: "ai.rename", description: "Rename a conversation.", args: { conversationId: "conv_1", title: "Kyoto" }, result: { ok: true } }),
  "command.ai.share": command({ name: "ai.share", description: "Share a conversation with its workspace.", args: { conversationId: "conv_2", shared: true }, result: { ok: true } }),
  "command.ai.exportMarkdown": command({ name: "ai.exportMarkdown", description: "A conversation as the web's Markdown file.", args: { conversationId: "conv_2" }, result: { filename: "Kyoto in three days.md", markdown: "# Kyoto in three days\n\n_Exported from Folevi AI on 2026-10-31._\n\n## You\n\nPlan three days in Kyoto.\n" } }),
  "command.ai.pin": command({ name: "ai.pin", description: "Pin a conversation.", args: { conversationId: "conv_2", pinned: true }, result: { ok: true } }),
  "command.ai.remove": command({ name: "ai.remove", description: "Delete a conversation.", args: { conversationId: "conv_3" }, result: { ok: true } }),
  "command.ai.saveAsNote": command({ name: "ai.saveAsNote", description: "Save an answer as a note.", args: { conversationId: "conv_1", messageId: "msg_2" }, result: { id: "doc_00120" } }),
  "command.ai.actions": command({ name: "ai.actions", description: "Apply an answer's proposed changes.", args: { conversationId: "conv_1", messageId: "msg_2", apply: true }, result: { ok: true } }),
  "command.ai.memory": command({ name: "ai.memory", description: "Remember the preference it offered.", args: { messageId: "msg_2", save: true }, result: { ok: true } }),

  // ---- revision 8
  "view.places.move.preview": view({
    name: "places.move.preview",
    description: "Move or copy notes: the places they can go, and what goes (everything here).",
    args: {},
    value: {
      from: "Personal",
      destinations: [
        { value: "acct:user_2|personal", label: "Faisal (work): Personal", place: "acct:user_2", space: "personal", switches: false },
        { value: "library|personal", label: "On this Mac", place: "library", space: "personal", switches: false },
      ],
      to: { value: "acct:user_2|personal", label: "Faisal (work): Personal", place: "acct:user_2", space: "personal", switches: false },
      folders: 9,
      notes: 412,
      everything: true,
      fits: null,
    },
  }),
  "view.notes.meta": view({
    name: "notes.meta",
    description: "Restored tabs' current titles: one renamed, one gone.",
    args: { ids: ["doc_00001", "doc_gone"] },
    value: { notes: [{ id: "doc_00001", found: true, title: "Kyoto in late November", icon: "🗺️", inTrash: false }, { id: "doc_gone", found: false, title: "", icon: null, inTrash: false }] },
  }),
  "view.ai.research": view({
    name: "ai.research",
    description: "A research job running in a conversation.",
    args: { conversationId: "conv_1" },
    value: {
      jobs: [
        researchJob({
          id: "res_1",
          messageId: "msg_r1",
          question: "Best time to see the autumn leaves in Kyoto",
          status: "running",
          steps: [
            { kind: "plan", label: "Planning", status: "done" },
            { kind: "search", label: "Searching the web", status: "running", count: 4 },
          ],
          sources: [{ n: 1, kind: "web", url: "https://example.com/kyoto-leaves", title: "Kyoto foliage forecast", domain: "example.com" }, { n: 2, kind: "note", id: "doc_00001", title: "Kyoto in November" }],
          noteId: null,
          error: null,
          credits: null,
          createdAt: NOW - 60_000,
          finishedAt: null,
        }),
      ],
    },
  }),
  "event.gate.changed.e2ee-setup": event({
    name: "gate.changed",
    description: "Setting encryption up: the recovery key, shown once, to confirm with groups 3 and 7.",
    data: gateEvent({
      gate: "e2eeSetup",
      title: "This workspace is encrypted",
      e2ee: e2eeInfo({ space: "ws_vault", spaceName: "Vault", view: "needsSetup", methods: [], setupStep: "recovery", recoveryKey: "K7QM-2RTX-9VBN-4HJW-PL3D-8SZC-6YFE-MA5G-UQ2N", methodsAdded: ["passphrase"] }),
      fields: [
        { id: "group3", kind: "code", label: "Group 3", placeholder: "XXXX" },
        { id: "group7", kind: "code", label: "Group 7", placeholder: "XXXX" },
      ],
      actions: [
        { id: "confirmRecovery", label: "Confirm", style: "primary", enabled: true },
        { id: "back", label: "Back", style: "quiet", enabled: true },
      ],
    }),
  }),
  "event.gate.changed.approval": event({
    name: "gate.changed",
    description: "Approving from another device: the code both devices compare.",
    data: gateEvent({
      gate: "e2eeLocked",
      title: "Unlock your encrypted notes",
      e2ee: e2eeInfo({ space: null, spaceName: null, view: "choose", methods: ["device", "passphrase", "recovery"], approval: "compare", approvalCode: "482 913" }),
      actions: [{ id: "cancelApproval", label: "Cancel", style: "quiet", enabled: true }],
    }),
  }),
  "command.note.create.text": command({ name: "note.create", description: "A note from text (Services, Shortcuts): the first line is its title.", args: { text: "Groceries\nMilk\nRice", open: true }, result: { id: "doc_00130" } }),
  "command.notification.act": command({ name: "notification.act", description: "Reply to a comment from a banner.", args: { id: "n1", action: "reply", text: "Friday works", thread: "th_1" }, result: { ok: true } }),
  "command.notification.act.snooze": command({ name: "notification.act", description: "Snooze a reminder until tomorrow morning.", args: { id: "n4", action: "snooze-tomorrow" }, result: { ok: true } }),
  "command.places.move": command({ name: "places.move", description: "Copy two folders to another account (progress as the placeMove gate).", args: { to: "acct:user_2|personal", folders: ["fld_trips", "fld_work"], copy: true }, result: { status: "done", notes: 19, problems: 0 } }),
  "command.places.move.switch": command({ name: "places.move", description: "From the library to an account: the page switches there to run it.", args: { to: "acct:user_1|personal", copy: false, versions: false }, result: { status: "switched", notes: 0, problems: 0 } }),
  "command.ai.send.research": command({ name: "ai.send", description: "Research mode: a report from the web and the notes.", args: { text: "Best time to see the leaves in Kyoto", mode: "research" }, result: { conversationId: "01JB7ZD5P6Q7R8S9T0V1W2X3Y4", messageId: null } }),
  "command.ai.researchCancel": command({ name: "ai.researchCancel", description: "Stop a research job.", args: { researchId: "res_1" }, result: { ok: true } }),
  "command.ai.researchSave": command({ name: "ai.researchSave", description: "Save a report as a note in a folder.", args: { researchId: "res_1", folderId: "fld_trips" }, result: { id: "doc_00131" } }),
  "command.ai.agentApprove": command({ name: "ai.agentApprove", description: "Apply the agent's proposed changes.", args: { runId: "run_1", operationIds: ["op_1"] }, result: { ok: true } }),
  "command.ai.agentDiscard": command({ name: "ai.agentDiscard", description: "Discard them.", args: { runId: "run_1" }, result: { ok: true } }),
  "command.ai.agentUndo": command({ name: "ai.agentUndo", description: "Undo applied changes; a note changed since is named.", args: { runId: "run_1" }, result: { status: "changed", changed: ["Kyoto in November"] } }),
  "command.settings.setAvatar": command({ name: "settings.setAvatar", description: "A new profile picture, POSTed to /_bridge first.", args: { bodyId: "av_1", mimeType: "image/jpeg", name: "me.jpg" }, result: { ok: true } }),
  "command.e2ee.keys.create": command({ name: "e2ee.keys.create", description: "The account's encryption keys, before its ways to unlock are added.", args: {}, result: { ok: true } }),
  "command.e2ee.level.set": command({ name: "e2ee.level.set", description: "Turn encryption off, with the passphrase typed again.", args: { space: "personal", level: "standard", method: "passphrase", secret: "an example passphrase" }, result: { status: "ok", message: null } }),
  "command.e2ee.switches.set": command({ name: "e2ee.switches.set", description: "The features that may read an encrypted space.", args: { space: "personal", switches: { foliAi: "ask", backgroundAi: false, searchEverywhere: true, apps: false, emailToNote: false, webClipper: false, notificationPreviews: false } }, result: { ok: true } }),
  "command.e2ee.recoveryKey.create": command({ name: "e2ee.recoveryKey.create", description: "A new recovery key, shown once; it counts after e2ee.recoveryKey.confirm.", args: {}, result: { key: "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH-JJJJ" } }),
  "command.e2ee.recoveryKey.confirm": command({ name: "e2ee.recoveryKey.confirm", description: "Groups 3 and 7, from the saved key.", args: { group3: "CCCC", group7: "GGGG" }, result: { ok: true } }),
  "command.e2ee.passphrase.set": command({ name: "e2ee.passphrase.set", description: "The encryption passphrase, new or replaced.", args: { passphrase: "an example passphrase" }, result: { ok: true } }),
  "command.e2ee.method.remove": command({ name: "e2ee.method.remove", description: "Remove a way to unlock.", args: { id: "wrap_1" }, result: { ok: true } }),
  "command.e2ee.device.remove": command({ name: "e2ee.device.remove", description: "Remove a device from encryption, keeping the key.", args: { id: "dev_2", changeKey: false }, result: { key: null } }),
  "command.e2ee.member.code": command({ name: "e2ee.member.code", description: "A member's security code (revision 41).", args: { profileId: "prof_2" }, result: { code: "123456789012" } }),
  "command.e2ee.progress.retry": command({ name: "e2ee.progress.retry", description: "Try the notes that failed again.", args: {}, result: { ok: true } }),
  "command.workspace.setLogo": command({ name: "workspace.setLogo", description: "A workspace's logo, sent as the profile picture is.", args: { workspaceId: "ws_studio", bodyId: "logo_1", mimeType: "image/png", name: "logo.png" }, result: { ok: true } }),
  "command.changes.undo": command({ name: "changes.undo", description: "Put back the lines others changed since you last looked.", args: { id: "doc_00002" }, result: { undoVersionId: "ver_9" } }),
  "command.changes.putBack": command({ name: "changes.putBack", description: "Undo the undo.", args: { versionId: "ver_9" }, result: { ok: true } }),
  "command.security.changePassword": command({ name: "security.changePassword", description: "A new password; every other device is signed out.", args: { current: "old password", password: "correct horse battery" }, result: { ok: true } }),
  "command.security.twoFactorStart": command({ name: "security.twoFactorStart", description: "Start two-step verification: the authenticator key and the backup codes, shown once.", args: { password: "correct horse battery" }, result: { totpUri: "otpauth://totp/Folevi:faisal%40example.com?secret=EXAMPLEEXAMPLE22&issuer=Folevi&digits=6&period=30", codes: ["aaaaa-11111", "bbbbb-22222"] } }),
  "command.security.twoFactorConfirm": command({ name: "security.twoFactorConfirm", description: "The first code from the authenticator app turns it on.", args: { code: "123456" }, result: { ok: true } }),
  "command.security.twoFactorOff": command({ name: "security.twoFactorOff", description: "Turn two-step verification off.", args: { password: "correct horse battery" }, result: { ok: true } }),
  "command.security.backupCodes": command({ name: "security.backupCodes", description: "New backup codes; the old ones stop working.", args: { password: "correct horse battery" }, result: { codes: ["ccccc-33333", "ddddd-44444"] } }),
  "command.security.totpKey": command({ name: "security.totpKey", description: "The authenticator key again, to add Folevi to another app.", args: { password: "correct horse battery" }, result: { totpUri: "otpauth://totp/Folevi:faisal%40example.com?secret=EXAMPLEEXAMPLE22&issuer=Folevi&digits=6&period=30" } }),
  "command.security.renamePasskey": command({ name: "security.renamePasskey", description: "Rename a passkey.", args: { id: "pk_1", name: "Work Mac" }, result: { ok: true } }),
  "command.security.removePasskey": command({ name: "security.removePasskey", description: "Remove a passkey.", args: { id: "pk_1" }, result: { ok: true } }),
  "command.security.unlinkMethod": command({ name: "security.unlinkMethod", description: "Stop signing in with Google.", args: { method: "google" }, result: { ok: true } }),
  "command.ai.exportAll": command({ name: "ai.exportAll", description: "Every kept conversation in a .zip.", args: {}, result: { count: 2, filename: "foli-conversations-2026-10-31.zip", data: "UEsFBgAAAAAAAAAAAAAAAAAAAAAAAA==" } }),
  "editor.block.move": editor({ name: "block.move", description: "Move the block up.", args: { dir: "up" }, result: { ok: true } }),
  "editor.block.duplicate": editor({ name: "block.duplicate", description: "Duplicate the block.", args: {}, result: { ok: true } }),
  "editor.focus.toggle": editor({ name: "focus.toggle", description: "Focus Mode on or off (editor.state says which).", args: {}, result: { ok: true } }),
  "editor.note.lock": editor({ name: "note.lock", description: "Lock: the note's Always fully encrypted dialog.", args: {}, result: { ok: true } }),

  // ---- revision 9
  "view.calendar.feed": view({ name: "calendar.feed", description: "A calendar feed link exists (its link was shown once, when made).", args: {}, value: { active: true, url: null, createdAt: NOW - 30 * DAY, lastFetchedAt: NOW - 3_600_000, includeWorkspaces: true } }),
  "view.tasks.unscheduled": view({ name: "tasks.unscheduled", description: "Open tasks with no date, newest first.", args: {}, value: { tasks: [task(7, { dueDate: null }), task(8, { dueDate: null })].map((t) => taskRow(t, TODAY)) } }),
  "view.files.urls": view({
    name: "files.urls",
    description: "A signed link for a notification's export, a note style image with its colours (revision 26), and one that can't be had.",
    args: { ids: ["file_export", "file_cover", "file_gone"] },
    value: {
      urls: {
        file_export: { url: "https://files.folevi.com/signed/abc", filename: "Folevi export.zip", mimeType: "application/zip", size: 48_000_000, sealed: false, palette: null },
        file_cover: { url: "https://files.folevi.com/signed/cover", filename: "Harbour.jpg", mimeType: "image/jpeg", size: 420_000, sealed: false, palette: { paper: "#f4efe6", ink: "#2b2420", paperDark: "#1f1b18", inkDark: "#ece4d8" } },
        file_gone: { url: null, filename: null, mimeType: null, size: null, sealed: false, palette: null },
      },
    },
  }),
  "view.recent": view({
    name: "recent",
    description: "Recent notes across every space, before typing in Search.",
    args: { scope: "everywhere", limit: 3 },
    value: { rows: [{ row: seedRow(0), space: "personal", spaceName: "Personal" }, { row: seedRow(1), space: "ws_studio", spaceName: "Airly Studio" }, { row: seedRow(2), space: "personal", spaceName: "Personal" }] },
  }),
  "command.task.update.repeat": command({ name: "task.update", description: "Repeat a task every 2 weeks on Monday and Thursday (revision 9).", args: { id: "blk_t5", noteId: "doc_00001", repeat: "every 2 weeks on mon,thu" }, result: { ok: true } }),
  "command.task.update.clear": command({ name: "task.update", description: "No date, no reminder, no repeat (null clears).", args: { id: "blk_t5", noteId: "doc_00001", dueDate: null, reminderAt: null, repeat: null }, result: { ok: true } }),
  "command.calendar.feedCreate": command({ name: "calendar.feedCreate", description: "A new calendar feed link, shown once (the old one stops).", args: { includeWorkspaces: true }, result: { url: "https://app.folevi.com/api/calendar/Fq9k2LmZp4Rt7wXy0aBcDeFgHi.ics" } }),
  "command.calendar.feedRevoke": command({ name: "calendar.feedRevoke", description: "Stop the calendar feed.", args: {}, result: { ok: true } }),
  "command.calendar.feedWorkspaces": command({ name: "calendar.feedWorkspaces", description: "Personal's tasks only.", args: { includeWorkspaces: false }, result: { ok: true } }),
  // ---- commands
  "command.space.switch": command({ name: "space.switch", description: "Show the team workspace.", args: { space: "ws_studio" }, result: { space: "ws_studio" } }),
  "command.note.create": command({ name: "note.create", description: "A new note in a folder (works offline).", args: { folderId: "fld_trips", title: "" }, result: { id: "01JB7Z8K3Q4ABCDEF0123456789" } }),
  "command.note.create.template": command({ name: "note.create", description: "A new note from a built-in template, opened in the page at once.", args: { templateId: "builtin:meeting", open: true }, result: { id: "01JB7Z8K3Q4ABCDEF0123456790" } }),
  "command.note.star": command({ name: "note.star", description: "Bookmark two notes.", args: { ids: ["doc_00001", "doc_00002"], starred: true }, result: { done: ["doc_00001", "doc_00002"], skipped: 0, queued: false } }),
  "command.note.move": command({ name: "note.move", description: "Move a note to Drafts while offline: queued.", args: { ids: ["doc_00001"], folderId: null }, result: { done: ["doc_00001"], skipped: 0, queued: true } }),
  "command.note.move.not-found": command({ name: "note.move", description: "A move into a folder that's gone.", args: { ids: ["doc_00001"], folderId: "fld_gone" }, error: { code: "not_found", message: "Folder not found." } }),
  "command.note.archive": command({ name: "note.archive", description: "Archive one note, one skipped (no permission).", args: { ids: ["doc_00001", "doc_00002"], archived: true }, result: { done: ["doc_00001"], skipped: 1, queued: false } }),
  "command.note.trash": command({ name: "note.trash", description: "Move a note to Trash.", args: { ids: ["doc_00004"] }, result: { done: ["doc_00004"], skipped: 0, queued: false } }),
  "command.note.restore": command({ name: "note.restore", description: "Restore a note from Trash.", args: { ids: ["doc_00004"] }, result: { done: ["doc_00004"], skipped: 0, queued: false } }),
  "command.note.hideFromRecent": command({ name: "note.hideFromRecent", description: "Remove a card from Home's recents.", args: { ids: ["doc_00002"] }, result: { hidden: 1 } }),
  "command.folder.create": command({ name: "folder.create", description: "A subfolder (queued in the outbox, works offline).", args: { name: "Kyoto", parentId: "fld_japan", color: null }, result: { id: "01JB7Z9M2W8ABCDEF0123456789" } }),
  "command.catchUp.run": command({ name: "catchUp.run", description: "Make the Catch me up brief.", args: {}, result: CATCH_UP_READY }),
  "command.catchUp.run.no-credits": command({
    name: "catchUp.run",
    description: "Out of AI credits: the server's own code and words.",
    args: { space: "personal" },
    error: { code: "ai_credits_exhausted", message: "You've used this month's AI credits. They reset on November 1." },
  }),
  "command.catchUp.clear": command({ name: "catchUp.clear", description: "Close the brief.", args: {}, result: { ok: true } }),
  "command.gate.act": command({ name: "gate.act", description: "Unlock with the passphrase typed into the gate's field.", args: { action: "passphrase", values: { passphrase: "correct horse battery staple" } }, result: { ok: true } }),
  "command.gate.act.wrong": command({ name: "gate.act", description: "A wrong passphrase (the gate also shows it in its error).", args: { action: "passphrase", values: { passphrase: "nope" } }, error: { code: "wrong_secret", message: "That passphrase isn't right." } }),
  "command.note.style.set": command({ name: "note.style.set", description: "Page colour back to Auto, wide page (revision 22).", args: { id: "doc_00003", sheet: null, width: "wide" }, result: { ok: true } }),
  "command.note.theme.set": command({ name: "note.theme.set", description: "Pick a theme (revision 22).", args: { id: "doc_00003", theme: "art-01" }, result: { ok: true } }),
  "command.note.theme.set.locked": command({ name: "note.theme.set", description: "A theme the plan doesn't include.", args: { id: "doc_00003", theme: "art-60" }, error: { code: "unavailable", message: "Studio light is for Pro plans and up. Change your plan in Settings, under Plan & billing." } }),
  "command.account.signOut": command({ name: "account.signOut", description: "Sign out of the place on screen (revision 23).", args: {}, result: { ok: true } }),
  "command.workspace.create": command({ name: "workspace.create", description: "Make a team workspace and show it (revision 27).", args: { name: "Studio" }, result: { space: "ws_studio" } }),
  "command.home.setLayout": command({ name: "home.setLayout", description: "Customize: Foli DNA taken off Home (revision 38).", args: { layout: { order: ["recent", "bookmarks", "folders", "stats", "dna", "today", "tasks"], hidden: ["dna"] } }, result: { ok: true } }),
  "command.home.setLayout.reset": command({ name: "home.setLayout", description: "Customize's Reset: the default Home again (revision 38).", args: { layout: null }, result: { ok: true } }),
  "command.home.setPinnedNote": command({ name: "home.setPinnedNote", description: "The Pinned note block shows this note (revision 38).", args: { noteId: "doc_00001" }, result: { ok: true } }),
  "command.ai.settingsSearch": command({ name: "ai.settingsSearch", description: "Settings' Ask Foli AI: the settings that turn on dark mode (revision 37).", args: { query: "how do I turn on dark mode", options: [{ key: "appearance/Theme", title: "Theme", section: "Appearance" }, { key: "notifications/Email delivery", title: "Email delivery", section: "Notifications" }] }, result: { keys: ["appearance/Theme"], answer: "Pick Dark under Theme in Appearance." } }),
  "command.inbox.open": command({ name: "inbox.open", description: "The Inbox page to open (folevi://inbox), as the web's /inbox finds it (revision 31).", args: {}, result: { id: "doc_inbox" } }),
  "command.text.layout": command({ name: "text.layout", description: "A card preview's lines as WebKit breaks them (revision 24).", args: { texts: ["Folevi is a quiet place for ideas that keep growing."], family: "sans", pxSize: 6.408, pxLineHeight: 8.9, pxLetterSpacing: -0.096, pxWidth: 142.55, wrap: "pretty", pre: true, clamp: 10 }, result: { lines: [["Folevi is a quiet place for ideas that keep", "growing."]] } }),
  "command.comment.create": command({ name: "comment.create", description: "A comment on the whole note (revision 22).", args: { noteId: "doc_00001", text: "Looks good to me." }, result: { threadId: "thr_9", commentId: "cmt_9" } }),
  "command.comment.reply": command({ name: "comment.reply", description: "A reply.", args: { threadId: "thr_1", text: "Thanks!" }, result: { commentId: "cmt_10" } }),
  "command.comment.resolve": command({ name: "comment.resolve", description: "Resolve a thread.", args: { threadId: "thr_1", resolved: true }, result: { ok: true } }),
  "command.comment.read": command({ name: "comment.read", description: "Mark a thread unread.", args: { threadId: "thr_1", read: false }, result: { ok: true } }),
  "command.comment.deleteThread": command({ name: "comment.deleteThread", description: "Delete a thread.", args: { threadId: "thr_1" }, result: { ok: true } }),
  "command.comment.local": command({ name: "comment.create", description: "Local mode: no comments.", args: { noteId: "doc_00001", text: "Hi" }, error: { code: "unavailable", message: "Comments need a Folevi account." } }),
  "command.toast.action": command({ name: "toast.action", description: "The toast's button was tapped.", args: { id: "t7" }, result: { ok: true } }),
  "command.engine.refresh": command({ name: "engine.refresh", description: "Pull to refresh: send what waits and pull now.", args: {}, result: { ok: true } }),

  // ---- editor commands
  "editor.note.prepare": editor({ name: "note.prepare", description: "Touch-down on a card: render the note hidden.", args: { id: "doc_00001" }, result: { id: "doc_00001", ready: false } }),
  "editor.note.show": editor({ name: "note.show", description: "Show a new note ready to type in.", args: { id: "doc_00001", focus: true }, result: { id: "doc_00001", ready: true } }),
  "editor.note.show.block": editor({ name: "note.show", description: "Show a note at one of its blocks (revision 40).", args: { id: "doc_00001", blockId: "blk_7" }, result: { id: "doc_00001", ready: false } }),
  "editor.note.show.panes": editor({ name: "note.show", description: "Show a note joined side by side with another (revision 20), with the other notes open in tabs.", args: { id: "doc_00002", panes: ["doc_00001", "doc_00002"], sizes: [0.4, 0.6], tabs: [{ id: "doc_00003", title: "Reading list" }] }, result: { id: "doc_00002", ready: false } }),
  "editor.note.close": editor({ name: "note.close", description: "Back on a list screen: the page goes idle.", args: {}, result: { ok: true } }),
  "editor.format.mark": editor({ name: "format", description: "Bold.", args: { mark: "bold" }, result: { ok: true } }),
  "editor.format.block": editor({ name: "format", description: "Turn the line into a to-do (or back into a paragraph).", args: { block: "todo" }, result: { ok: true } }),
  "editor.format.read-only": editor({ name: "format", description: "A note this person can only read.", args: { mark: "italic" }, error: { code: "read_only", message: "You can only read this note." } }),
  "editor.insert": editor({ name: "insert", description: "Insert an image (the editor's photo picker).", args: { kind: "image" }, result: { ok: true } }),
  "editor.insert.tile": editor({ name: "insert", description: "An Insert panel tile by its id (revision 21): a mind map below the line.", args: { kind: "mind-map" }, result: { ok: true } }),
  "editor.insert.quick-table": editor({ name: "insert", description: "A plain 3 by 4 table from the Insert sheet's Quick table (revision 21).", args: { kind: "quick-table-3x4" }, result: { ok: true } }),
  "editor.format.set": editor({ name: "format.set", description: "The line as a Subtitle, centred, its text in moss (revision 21).", args: { textStyle: "subtitle", align: "center", textColor: "moss" }, result: { ok: true } }),
  "editor.format.set.clear": editor({ name: "format.set", description: "Clear formatting and the highlight (revision 21).", args: { clear: true, highlight: null }, result: { ok: true } }),
  "editor.link": editor({ name: "link", description: "Link the selection.", args: { href: "https://folevi.com" }, result: { ok: true } }),
  "editor.undo": editor({ name: "undo", description: "Undo.", args: {}, result: { ok: true } }),
  "editor.redo": editor({ name: "redo", description: "Redo.", args: {}, result: { ok: true } }),
  "editor.indent": editor({ name: "indent", description: "Indent the line.", args: {}, result: { ok: true } }),
  "editor.outdent": editor({ name: "outdent", description: "Outdent the line.", args: {}, result: { ok: true } }),
  "editor.focus": editor({ name: "focus", description: "Put the caret back in the note.", args: {}, result: { ok: true } }),
  "editor.dismissKeyboard": editor({ name: "dismissKeyboard", description: "Put the keyboard away.", args: {}, result: { ok: true } }),
  "editor.panel.open": editor({ name: "panel.open", description: "Open the Style panel.", args: { panel: "style" }, result: { ok: true } }),
  "editor.panel.close": editor({ name: "panel.close", description: "Close the open panel.", args: {}, result: { ok: true } }),
  "editor.ai": editor({ name: "ai", description: "Ask Foli AI about this note.", args: { action: "ask", prompt: "Summarize this note" }, result: { ok: true } }),
  "editor.note.menu": editor({ name: "note.menu", description: "Version history from the note's menu.", args: { action: "history" }, result: { ok: true } }),
  "editor.note.menu.no-note": editor({ name: "note.menu", description: "No note is open.", args: { action: "share" }, error: { code: "no_note", message: "No note is open." } }),
  "editor.scrollToTop": editor({ name: "scrollToTop", description: "A tap on the status bar.", args: {}, result: { ok: true } }),
  "editor.insets": editor({ name: "insets", description: "The native bars' sizes.", args: { top: 96, bottom: 44 }, result: { ok: true } }),
  "editor.state": editor({
    name: "state",
    description: "The editor's state now (also sent as editor.state events).",
    args: {},
    result: {
      noteId: "doc_00001",
      focused: true,
      canEdit: true,
      block: "todo",
      marks: ["bold"],
      link: false,
      undo: true,
      redo: false,
      focus: false,
      locked: false,
      canLock: true,
      selecting: true,
      inText: true,
      linkHref: null,
      format: { textStyle: null, textColor: "moss", highlight: null, align: "left", group: "page", decoration: null, calloutTone: null, codeLanguage: null, blockTools: true },
      menu: { actions: ["share", "move", "duplicate", "export", "history", "present", "print", "find", "delete", "moveToVault", "saveAsTemplate", "showEditors"], related: true, showingEditors: false, readImages: 0, readingImages: false },
    },
  }),

  // ---- events
  "event.engine.ready": event({ name: "engine.ready", description: "The data layer is up.", data: { place: "acct:user_1", protocol: PROTOCOL_VERSION, revision: CONTRACT_REVISION } }),
  "event.gate.changed": event({ name: "gate.changed", description: "Signed in and ready: no gate.", data: gateEvent({ gate: null }) }),
  "event.gate.changed.loading": event({ name: "gate.changed", description: "Starting: checking the session.", data: gateEvent({ gate: "loading", title: "Opening your folio…", busy: true }) }),
  "event.gate.changed.mode-choice": event({
    name: "gate.changed",
    description: "First launch: where should the notes live?",
    data: gateEvent({
      gate: "modeChoice",
      title: "Where should your notes live?",
      actions: [
        { id: "account", label: "Sign in to Folevi", style: "primary", enabled: true },
        { id: "local", label: "Keep notes on my devices", style: "secondary", enabled: true },
      ],
    }),
  }),
  "event.gate.changed.signed-out": event({ name: "gate.changed", description: "No session: native signs in.", data: gateEvent({ gate: "signedOut" }) }),
  "event.gate.changed.device-limit": event({
    name: "gate.changed",
    description: "Too many devices on this plan.",
    data: gateEvent({ gate: "deviceLimit", title: "This plan works on 3 devices", deviceLimit: { limit: 3, devices: [{ id: "sess_a", label: "MacBook Air", lastSeenAt: NOW - DAY }] }, actions: [{ id: "signOut:sess_a", label: "Sign out MacBook Air", style: "secondary", enabled: true }] }),
  }),
  "event.gate.changed.librarySetup": event({
    name: "gate.changed",
    description: "Where the library should live; native shows the places (Choose a folder opens the system picker).",
    data: gateEvent({
      gate: "librarySetup",
      title: "Where should your library live?",
      actions: [
        { id: "place:icloud", label: "Sync with iCloud", style: "secondary", enabled: true },
        { id: "place:folder", label: "Choose a folder", style: "secondary", enabled: true },
        { id: "place:device", label: "This device only", style: "secondary", enabled: true },
        { id: "back", label: "Back", style: "quiet", enabled: true },
      ],
    }),
  }),
  "event.gate.changed.libraryReady": event({
    name: "gate.changed",
    description: "A new library is ready; an optional passphrase, then Open Folevi.",
    data: gateEvent({
      gate: "librarySetup",
      title: "Your library is ready",
      message: "Folevi keeps your notes as files in iCloud Drive › Folevi.",
      fields: [{ id: "passphrase", kind: "secret", label: "Passphrase (optional)", placeholder: "" }],
      actions: [
        { id: "open", label: "Open Folevi", style: "primary", enabled: true },
        { id: "elsewhere", label: "Choose another place", style: "quiet", enabled: true },
      ],
    }),
  }),
  "event.gate.changed.onboarding": event({ name: "gate.changed", description: "Onboarding isn't finished.", data: gateEvent({ gate: "onboarding", onboarding: onboardingInfo({ step: "uses", index: 1, useCaseOptions: [{ id: "work", label: "Work" }, { id: "study", label: "Study" }], noteStyleOptions: ["art-03", "art-39"] }) }) }),
  "event.gate.changed.migration": event({
    name: "gate.changed",
    description: "Signed in from a library: move the notes into the account, or keep them separate.",
    data: gateEvent({
      gate: "migration",
      title: "Move your notes to Folevi",
      message: "Your library folder stays as it is either way.",
      migration: { direction: "upload", phase: "ready", notes: 412, folders: 9, tags: 4, files: 37, fileBytes: 182_000_000, availableBytes: 10_000_000_000, fits: true, existingNotes: 0, writable: true, versions: true },
      actions: [
        { id: "move", label: "Move my notes into this account", style: "primary", enabled: true },
        { id: "keep", label: "Keep them separate on this iPhone", style: "secondary", enabled: true },
        { id: "back", label: "Back to my library", style: "quiet", enabled: true },
      ],
    }),
  }),
  "event.gate.changed.migration-moving": event({
    name: "gate.changed",
    description: "The move is running.",
    data: gateEvent({
      gate: "migration",
      title: "Moving your notes to Folevi",
      busy: true,
      progress: { done: 120, total: 412, label: "Moving notes" },
      migration: { direction: "upload", phase: "moving", notes: 412, folders: 9, tags: 4, files: 37, fileBytes: 182_000_000, availableBytes: 10_000_000_000, fits: true, existingNotes: 0, writable: true, versions: true },
      actions: [{ id: "stop", label: "Stop", style: "secondary", enabled: true }],
    }),
  }),
  "event.gate.changed.locked": event({
    name: "gate.changed",
    description: "The encrypted space needs unlocking: with the passphrase or the recovery key.",
    data: gateEvent({
      gate: "e2eeLocked",
      title: "Unlock your encrypted notes",
      e2ee: e2eeInfo({ space: "ws_vault", spaceName: "Vault", view: "choose", methods: ["device", "passphrase", "recovery"] }),
      fields: [
        { id: "passphrase", kind: "secret", label: "Passphrase", placeholder: "" },
        { id: "recoveryKey", kind: "recoveryKey", label: "Recovery key", placeholder: "XXXX-XXXX-XXXX-XXXX" },
      ],
      actions: [
        { id: "passphrase", label: "Unlock with passphrase", style: "primary", enabled: true },
        { id: "recovery", label: "Use recovery key", style: "secondary", enabled: true },
        { id: "personal", label: "Switch to Personal", style: "quiet", enabled: true },
      ],
    }),
  }),
  "event.gate.changed.wrong-passphrase": event({
    name: "gate.changed",
    description: "After a wrong passphrase: the same screen with the error.",
    data: gateEvent({
      gate: "e2eeLocked",
      title: "Unlock your encrypted notes",
      e2ee: e2eeInfo({ space: "personal", spaceName: "Personal", view: "passphrase", methods: ["passphrase", "recovery"] }),
      fields: [{ id: "passphrase", kind: "secret", label: "Passphrase", placeholder: "" }],
      actions: [{ id: "passphrase", label: "Unlock", style: "primary", enabled: true }],
      error: { code: "wrong_secret", message: "That passphrase isn't right." },
    }),
  }),
  "event.sync.status": event({ name: "sync.status", description: "Saving.", data: { ...SYNC_SAVED, state: "saving", label: "Saving…", pending: 1 } }),
  "event.place.changed": event({ name: "place.changed", description: "The space changed.", data: { place: "acct:user_1", space: "ws_studio" } }),
  "event.toast": event({ name: "toast", description: "A toast with Undo.", data: { message: "Moved to Trips", tone: "info", undo: { command: "note.move", args: { ids: ["doc_00001"], folderId: null } }, action: null } }),
  "event.toast.action": event({ name: "toast", description: "A toast from the note page with its own button (revision 2).", data: { message: "Link copied", tone: "success", undo: null, action: { id: "t7", label: "Open" } } }),
  "event.toast.error": event({ name: "toast", description: "An error toast.", data: { message: "1 note couldn’t be changed. You may not have permission.", tone: "error", undo: null, action: null } }),
  "event.navigate.request": event({ name: "navigate.request", description: "A page link inside a note.", data: { route: "/d/doc_00002", noteId: "doc_00002", external: false, newTab: false } }),
  "event.panes.change": event({ name: "panes.change", description: "Joined notes changed on the page (revision 20): a note joins on the right.", data: { action: "join", note: "doc_00002" } }),
  "event.panes.change.sizes": event({ name: "panes.change", description: "Joined notes resized on the page (revision 20): the panes' shares.", data: { action: "sizes", sizes: [0.4, 0.6] } }),
  "event.navigate.request.new-tab": event({ name: "navigate.request", description: "A page link opened in a new tab (revision 3).", data: { route: "/d/doc_00002", noteId: "doc_00002", external: false, newTab: true } }),
  "event.navigate.request.external": event({ name: "navigate.request", description: "A web link inside a note.", data: { route: "https://example.com/article", noteId: null, external: true, newTab: true } }),
  "event.note.ready": event({ name: "note.ready", description: "The note's first frame is drawn.", data: { id: "doc_00001", title: "Kyoto in November" } }),
  "event.note.meta": event({
    name: "note.meta",
    description: "The open note's title changed.",
    data: {
      id: "doc_00001",
      found: true,
      title: "Kyoto in late November",
      icon: "🗺️",
      kind: "document",
      space: "personal",
      folder: { id: "fld_trips", name: "Trips", color: "moss" },
      breadcrumbs: [],
      starred: false,
      access: "full",
      canEdit: true,
      encrypted: false,
      archived: false,
      inTrash: false,
      cover: { kind: "theme", value: "art-03" },
      style: STYLE,
      sync: "waiting",
    },
  }),
  "event.editor.state": event({ name: "editor.state", description: "The caret moved into a heading.", data: { noteId: "doc_00001", focused: true, canEdit: true, block: "heading2", marks: [], link: false, undo: true, redo: true, focus: true, locked: false, canLock: false, format: { textStyle: "subtitle", textColor: null, highlight: null, align: "center", group: "card", decoration: null, calloutTone: null, codeLanguage: null, blockTools: true }, menu: null, selecting: false, inText: true, linkHref: null } }),
  "event.editor.panel": event({ name: "editor.panel", description: "The Format panel opened.", data: { panel: "format" } }),
  "event.editor.panel.closed": event({ name: "editor.panel", description: "The panel closed.", data: { panel: null } }),
  "event.memory.relieved": event({ name: "memory.relieved", description: "Memory was short: the editor and caches were dropped.", data: { dropped: ["editor", "caches"] } }),

  // ---- revision 14: the note page's own sidebar
  "event.note.tools": event({
    name: "note.tools",
    description: "What the note's sidebar shows: where it lives, its outline (the second heading in view), tasks, attachments, links and comments.",
    data: {
      noteId: "doc_00001",
      title: "Kyoto in November",
      trail: [
        { href: "/folders/fld_travel", label: "Travel" },
        { href: "/folders/fld_japan", label: "Japan" },
      ],
      outline: [
        { kind: "heading", id: "blk_h1", text: "Temples", level: 1, documentId: null },
        { kind: "heading", id: "blk_h2", text: "Saiho-ji", level: 2, documentId: null },
        { kind: "page", id: "blk_p1", text: "Where to eat", level: 0, documentId: "doc_00002" },
      ],
      current: "blk_h2",
      tasks: [
        { id: "blk_t1", text: "Book the moss garden", checked: false },
        { id: "blk_t2", text: "Buy a rail pass", checked: true },
      ],
      attachments: [{ id: "blk_i1", kind: "image", name: "Saiho-ji in autumn", uploading: false }],
      links: [
        { key: "blk_b1-bm", blockId: "blk_b1", label: "Nishiki Market", href: "https://www.kyoto-nishiki.or.jp/", internal: false },
        { key: "blk_x1-0", blockId: "blk_x1", label: "Where to eat", href: "/d/doc_00002", internal: true },
      ],
      comments: {
        available: true,
        loaded: true,
        canComment: true,
        threads: [
          {
            id: "thr_1",
            blockId: "blk_h2",
            anchor: "“Saiho-ji”",
            author: "Mira",
            avatarUrl: null,
            text: "Reservations open two months ahead.",
            deleted: false,
            replies: 1,
            status: "open",
            resolvedBy: null,
            unread: true,
            lastActivityAt: 1761600000000,
            waiting: null,
            comments: [
              { id: "cmt_1", author: "Mira", avatarUrl: null, text: "Reservations open two months ahead.", deleted: false, createdAt: 1761500000000 },
              { id: "cmt_2", author: "Sam", avatarUrl: null, text: "@Mira booked for the 14th.", deleted: false, createdAt: 1761600000000 },
            ],
            canResolve: true,
            canDelete: false,
          },
        ],
      },
      pages: [
        { id: "doc_00001", title: "Kyoto in November", depth: 0 },
        { id: "doc_00002", title: "Where to eat", depth: 1 },
      ],
      pagesTruncated: false,
      readOnly: false,
    },
  }),
  "event.note.tools.local": event({
    name: "note.tools",
    description: "A note in local mode with nothing in it yet: no comments (they need an account), Drafts as its place.",
    data: { noteId: "doc_00003", title: "Untitled", trail: [{ href: "/drafts", label: "Drafts" }], outline: [], current: null, tasks: [], attachments: [], links: [], comments: { available: false, loaded: true, canComment: false, threads: [] }, pages: [], pagesTruncated: false, readOnly: false },
  }),
  "editor.block.jump": editor({ name: "block.jump", description: "Scroll the note to a heading (the outline's click).", args: { blockId: "blk_h2" }, result: { ok: true } }),
  "editor.task.toggle": editor({ name: "task.toggle", description: "Check a to-do from the Tasks tab.", args: { blockId: "blk_t1" }, result: { ok: true } }),
  "editor.thread.open": editor({ name: "thread.open", description: "Open a comment thread in the note.", args: { threadId: "thr_1" }, result: { ok: true } }),
  "editor.find": editor({
    name: "find",
    description: "Find text and show the second match.",
    args: { query: "the", index: 1 },
    result: {
      query: "the",
      count: 2,
      current: 1,
      truncated: false,
      matches: [
        { before: "Temples to see, ", hit: "the", after: " moss garden at Saiho-ji, and where to eat near…" },
        { before: "…and where to eat near ", hit: "the", after: " market." },
      ],
    },
  }),
  "editor.find.none": editor({ name: "find", description: "Find text that isn't in the note.", args: { query: "zebra" }, result: { query: "zebra", count: 0, current: -1, truncated: false, matches: [] } }),
  "editor.find.clear": editor({ name: "find.clear", description: "Stop finding: the matches lose their highlight.", args: {}, result: { ok: true } }),
  "editor.study.items": editor({ name: "study.items", description: "The note's flashcards and quiz questions.", args: { all: true }, result: { items: [{ kind: "card", id: "blk_1", question: "When do the maples peak?", answer: "Late November" }, { kind: "quiz", id: "blk_2", question: "Which temple is gold?", answer: "It's covered in gold leaf.", options: ["Ginkaku-ji", "Kinkaku-ji"], correct: 1 }], others: 0 } }),
  "editor.selection.get": editor({ name: "selection.get", description: "The text selected in the note.", args: {}, result: { text: "Book the ryokan", from: 12, to: 27 } }),
  "editor.markdown.insert": editor({ name: "markdown.insert", description: "Put what Foli AI wrote after the block with the caret.", args: { markdown: "## Packing\n\n- [ ] Umbrella", at: "cursor" }, result: { replaced: false } }),
  "editor.markdown.insert.replace": editor({ name: "markdown.insert", description: "Replace the selected text with its revision.", args: { markdown: "Reserve the ryokan", at: "replace", from: 12, to: 27, original: "Book the ryokan" }, result: { replaced: true } }),
  "editor.note.tool": editor({ name: "note.tool", description: "Find to-dos in the note.", args: { tool: "findTodos" }, result: { ok: true } }),
  "editor.translation.apply": editor({ name: "translation.apply", description: "Replace the note's text with its translation.", args: { translations: '[{"id":"blk_1","text":[{"type":"text","text":"Hola"}]}]' }, result: { changed: 1, skipped: 0 } }),
  "editor.ai.pending": editor({ name: "ai.pending", description: "A change to the note asked for in its text.", args: {}, result: { ask: "Fix the headings" } }),
  "editor.title.set": editor({ name: "title.set", description: "Use the title Foli AI suggested.", args: { title: "Three days in Kyoto" }, result: { ok: true } }),
  "command.ai.write": command({ name: "ai.write", description: "Revise the selected text.", args: { noteId: "doc_00001", task: "prompt", text: "Book the ryokan", instruction: "Rewrite this more formally", streamId: "st_1" }, result: { task: "refine", text: "Reserve the ryokan", mindmap: null, changes: [{ kind: "removed", text: "Book" }, { kind: "added", text: "Reserve" }, { kind: "same", text: " the ryokan" }], todos: false, people: null } }),
  "command.ai.write.agent": command({ name: "ai.write", description: "A change to the whole note: the chat's agent makes it.", args: { noteId: "doc_00001", task: "prompt", instruction: "Fix the headings" }, result: { task: "agent", text: "", mindmap: null, changes: null, todos: false, people: null } }),
  "command.ai.attach": command({ name: "ai.attach", description: "Attach a file to the next message.", args: { name: "kyoto.pdf", mimeType: "application/pdf", size: 11, attached: [{ kind: "image", size: 2048 }], data: "JVBERi0xLjcK" }, result: { fileId: "file_31", kind: "pdf", problem: null } }),
  "command.ai.attach.refused": command({ name: "ai.attach", description: "A file Foli AI can't read, checked before it's read.", args: { name: "kyoto.mov", mimeType: "video/quicktime", size: 90000000 }, result: { fileId: null, kind: null, problem: "“kyoto.mov” isn't supported yet. Foli AI reads PDFs, images, Word documents, text, Markdown, CSV, HTML and JSON." } }),
  "command.note.theme.image": command({ name: "note.theme.image", description: "Your own picture as the note's theme.", args: { id: "doc_00003", data: "iVBORw0KGgo=", mimeType: "image/png", name: "maples.png" }, result: { ok: true } }),
  "command.ai.translate": command({ name: "ai.translate", description: "Translate a note into a new note.", args: { noteId: "doc_00001", language: "Spanish", output: "note" }, result: { noteId: "doc_00091", title: "Kioto (Spanish)", preview: null, translations: null, untranslated: 0 } }),
  // ---- revision 18: the Vault (fixtures/vault.ts)
  ...VAULT_FIXTURES,
  ...E2EE_FIXTURES,
};
