"use client";

import { useConvex, useConvexConnectionState } from "convex/react";
import { useQuery } from "@/lib/convex/queries";
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { localDate, scopeIdKey, type WireScope } from "@folevi/editor-schema";
import { FoleviLoader } from "@/components/brand/FoleviLoader";
import { api } from "@/lib/convex/api";
import { SyncEngine } from "@/lib/sync/engine";
import { Outbox } from "@/lib/sync/outbox";
import { deviceId as loadDeviceId, memoryLocalDbIfPublic } from "@/lib/sync/db";
import { Uploader, onUploadAbandoned } from "@/lib/sync/uploads";
import { localApiOf } from "@/lib/convex/client";
import { outboxSealing } from "@/lib/sync/outboxSealing";
import { saveToDownloads } from "@/lib/files/saveToDownloads";
import { useAuthPhase, useBackendAuthed } from "@/lib/convex/provider";
import { useEngineSelector } from "@/lib/hooks/useEngine";
import { activeRouter, onActiveRouter } from "@/lib/e2ee/router/active";
import { useBackendMode } from "@/lib/mode";
import { saveAccountSnapshot } from "./offlineSnapshot";
import { NativeGate, type NativeGateProps } from "@/lib/engine/NativeGate";
import { useSystemTheme } from "@/components/app/ModeChoice";
import { SpellingSync } from "@/components/editor/SpellingSync";

export type Profile = NonNullable<Extract<NonNullable<ReturnType<typeof useMeQuery>>, { state: "ready" }>["profile"]>;
/** A team workspace you belong to (`workspaces.mine`). Personal is never one of these. */
export type Workspace = NonNullable<ReturnType<typeof useWorkspacesQuery>>[number];
export type WorkspaceRole = Workspace["role"];

/**
 * Where you're working: your own Personal, or one of your team workspaces. Personal is not a workspace
 * and has no id; the server knows it as `{ kind: "personal" }` (always the caller's own).
 */
export type ActiveContext = { kind: "personal" } | { kind: "workspace"; workspaceId: string; name: string; role: WorkspaceRole; workspace: Workspace };

function useMeQuery() {
  return useQuery(api.users.me, {});
}
function useWorkspacesQuery(enabled: boolean) {
  return useQuery(api.workspaces.mine, enabled ? {} : "skip");
}

const CONTEXT_KEY = "folevi:context";
/** Older builds remembered a workspace id here, possibly the old personal workspace's. */
const LEGACY_WORKSPACE_KEY = "folevi:workspace";

/** The context as remembered on this device (a workspace id may no longer be one of yours). */
export type StoredContext = { kind: "personal" } | { kind: "workspace"; workspaceId: string };

export function parseStoredContext(raw: string | null, legacyWorkspaceId: string | null): StoredContext | null {
  if (raw === "personal") return { kind: "personal" };
  if (raw?.startsWith("workspace:") && raw.length > "workspace:".length) return { kind: "workspace", workspaceId: raw.slice("workspace:".length) };
  // A legacy value only opens a workspace if it's one of your team workspaces (resolveContext); the old
  // personal workspace isn't, so it opens Personal.
  return legacyWorkspaceId ? { kind: "workspace", workspaceId: legacyWorkspaceId } : null;
}

export function serializeContext(scope: WireScope): string {
  return scope.kind === "personal" ? "personal" : `workspace:${scope.workspaceId}`;
}

/** The context to open: the remembered workspace if you still belong to it, else Personal (the default). */
export function resolveContext(stored: StoredContext | null, workspaces: readonly Workspace[]): ActiveContext {
  if (stored?.kind === "workspace") {
    const w = workspaces.find((x) => x.id === stored.workspaceId);
    if (w) return { kind: "workspace", workspaceId: w.id, name: w.name, role: w.role, workspace: w };
  }
  return { kind: "personal" };
}

/**
 * Each account remembers its own context (`folevi:context:<profileId>`; several accounts in one browser,
 * docs/MULTI_ACCOUNT_PLAN.md §4). The browser-wide key from before is read once, by the first account to open.
 */
export const contextKey = (profileId: string) => `${CONTEXT_KEY}:${profileId}`;

function readStoredContext(profileId: string): { stored: StoredContext | null; legacy: boolean } {
  try {
    const own = localStorage.getItem(contextKey(profileId));
    if (own !== null) return { stored: parseStoredContext(own, null), legacy: false };
    const raw = localStorage.getItem(CONTEXT_KEY);
    const legacy = raw === null ? localStorage.getItem(LEGACY_WORKSPACE_KEY) : null;
    return { stored: parseStoredContext(raw, legacy), legacy: legacy !== null || raw !== null };
  } catch {
    return { stored: null, legacy: false };
  }
}

function writeStoredContext(profileId: string, scope: WireScope) {
  try {
    localStorage.setItem(contextKey(profileId), serializeContext(scope));
    localStorage.removeItem(CONTEXT_KEY);
    localStorage.removeItem(LEGACY_WORKSPACE_KEY);
  } catch {
    /* storage unavailable */
  }
}

export interface AppState {
  profile: Profile;
  /** Your team workspaces, by name. May be empty: Personal always works on its own. */
  workspaces: Workspace[];
  context: ActiveContext;
  /** The current context as the server's `scope` argument (stable between renders). */
  scope: WireScope;
  /** `scopeIdKey(scope)`: "personal" or the workspace id, for local caches, deterministic ids and React keys. */
  scopeKey: string;
  /** The current team workspace, or null in Personal. */
  workspace: Workspace | null;
  /** Your role in the current context: "owner" in your Personal (you manage all of it), else your workspace role (owner, admin or member). */
  role: WorkspaceRole;
  /** Whether you can add and change pages, folders and tags here (always in Personal, except for a Folevi Server guest; members who can only comment or view can't). The server checks again. */
  canEdit: boolean;
  /** Owner or admin of the current workspace (settings, members, guests, export). False in Personal. */
  canManage: boolean;
  setContext: (scope: WireScope) => void;
  engine: SyncEngine | null;
  /** Folder, comment and collection changes waiting to be sent (see outbox.ts). */
  outbox: Outbox | null;
  uploader: Uploader | null;
  deviceId: string | null;
  online: boolean;
  today: string;
  timeZone: string;
  appearance: "system" | "light" | "dark";
  setAppearance: (a: "system" | "light" | "dark") => void;
}

const AppStateContext = createContext<AppState | null>(null);

/**
 * A fixed app state, for the editor on the public site (its demo note has no account, engine or server):
 * the editor's menus read the day and the context from here.
 */
export function StaticAppStateProvider({ value, children }: { value: AppState; children: ReactNode }) {
  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

/** The app state, or null outside the signed-in app (an editor in a test or on the website). */
export function useMaybeAppState(): AppState | null {
  return useContext(AppStateContext);
}

export function useAppState(): AppState {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error("useAppState outside AppStateProvider");
  return ctx;
}

export function applyAppearance(appearance: "system" | "light" | "dark") {
  try {
    localStorage.setItem("folevi:appearance", appearance);
  } catch {
    /* storage unavailable */
  }
  const dark = appearance === "dark" || (appearance === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

function useOnline(): boolean {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener("online", cb);
      window.addEventListener("offline", cb);
      return () => {
        window.removeEventListener("online", cb);
        window.removeEventListener("offline", cb);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

/** Today's local date, refreshed at midnight. */
function useToday(timeZone: string): string {
  const [today, setToday] = useState(() => localDate(Date.now(), timeZone));
  useEffect(() => {
    const tick = () => setToday(localDate(Date.now(), timeZone));
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [timeZone]);
  return today;
}

/**
 * `offlineWorkspaces` is the last-known workspace list, used for an offline cold start (the server
 * can't be reached and nothing has loaded yet); live data replaces it as soon as it arrives.
 */
export function AppStateProvider({ profile, offlineWorkspaces, children }: { profile: Profile; offlineWorkspaces?: Workspace[]; children: ReactNode }) {
  const convex = useConvex();
  // Local mode: the backend is on this device (lib/local), so it's always reachable and there's no session.
  const local = useBackendMode() === "local";
  const liveWorkspaces = useWorkspacesQuery(true);
  const workspaces = liveWorkspaces ?? offlineWorkspaces;

  // Keep the snapshot fresh while online so the next offline start opens the same folio.
  useEffect(() => {
    if (liveWorkspaces && !offlineWorkspaces && !local) void saveAccountSnapshot(profile, liveWorkspaces);
  }, [profile, liveWorkspaces, offlineWorkspaces, local]);
  const [initial] = useState(() => readStoredContext(profile.id));
  const [selected, setSelected] = useState<StoredContext | null>(initial.stored);
  const context = useMemo(() => (workspaces ? resolveContext(selected, workspaces) : null), [workspaces, selected]);
  const contextWorkspaceId = context?.kind === "workspace" ? context.workspaceId : null;
  const scope = useMemo<WireScope>(() => (contextWorkspaceId ? { kind: "workspace", workspaceId: contextWorkspaceId } : { kind: "personal" }), [contextWorkspaceId]);

  // An older build's remembered workspace becomes the new setting once your workspaces are known (the
  // old personal workspace isn't one of them, so it becomes Personal).
  const migrated = useRef(!initial.legacy);
  useEffect(() => {
    if (migrated.current || !liveWorkspaces) return;
    migrated.current = true;
    writeStoredContext(profile.id, scope);
  }, [liveWorkspaces, scope, profile.id]);

  const [engine, setEngine] = useState<SyncEngine | null>(null);
  const [outbox, setOutbox] = useState<Outbox | null>(null);
  const [uploader, setUploader] = useState<Uploader | null>(null);
  const [device, setDevice] = useState<string | null>(null);
  const online = useOnline();
  const connection = useConvexConnectionState();
  const authPhase = useAuthPhase();
  const authed = useBackendAuthed();
  // Offline too when the server can't be reached while the device has a network: the session check got no
  // answer, or the backend never connected and keeps retrying (a cold start against an unreachable server).
  // Not online either until the backend has taken the sign-in: after an offline start or a reconnect the socket
  // is back before the token is, and what's sent before then is refused as "unauthenticated" (which used to
  // park the queue until the person signed in again, so notes written offline never reached the server). Once
  // it has, the backend is reachable whatever the session check last said (it may not ask again until the page
  // is next focused).
  // In local mode the engine and outbox drain to the library on this device, network or not.
  const effectivelyOnline =
    local || (online && authed && (authPhase !== "offline" || connection.isWebSocketConnected) && (connection.isWebSocketConnected || (!connection.hasEverConnected && connection.connectionRetries === 0)));
  const onlineRef = useRef(effectivelyOnline);
  onlineRef.current = effectivelyOnline;
  const timeZone = profile.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const today = useToday(timeZone);
  const [appearance, setAppearanceState] = useState(profile.appearance);

  // One sync engine per account (docs/SYNC_PROTOCOL.md §Routing): switching between Personal and workspaces
  // only changes where new top-level pages go, so edits to pages from any scope share the same durable queue.
  const scopeRef = useRef(scope);
  useEffect(() => {
    scopeRef.current = scope;
    engine?.setScope(scope);
  }, [engine, scope]);
  // End-to-end encryption (docs/E2EE_DESIGN.md §6.4): when the account's client is the router, it learns the
  // current place (calls naming nothing else concern it) and the engine (composers queue through it, the
  // replica shows its unsent edits). Standard accounts have no router: nothing happens.
  useEffect(() => {
    const router = activeRouter();
    if (!router || (router as unknown) !== convex) return;
    router.setScope(scope);
  }, [convex, scope]);
  useEffect(() => {
    const router = activeRouter();
    if (!router || (router as unknown) !== convex || !engine) return;
    router.setEngine(engine);
    // Changes to encrypted notes wait for the unlock, and for their space to be here: they go then.
    const go = () => {
      if (engine.state.sealedNotes && engine.pendingCount()) engine.scheduleFlush(200);
      outbox?.scheduleFlush(200);
    };
    const offs = [router.onRoutesChanged(go), router.replicas.subscribe(go)];
    return () => {
      for (const off of offs) off();
      router.setEngine(null);
    };
  }, [convex, engine, outbox]);
  const teamIdsRef = useRef<string[]>([]);
  teamIdsRef.current = workspaces?.map((w) => w.id) ?? [];
  // The workspaces as the server last listed them (not the ones remembered for an offline start).
  const workspacesRef = useRef<ReadonlySet<string> | null>(null);
  workspacesRef.current = liveWorkspaces ? new Set(liveWorkspaces.map((w) => w.id)) : null;
  const workspaceIds = liveWorkspaces?.map((w) => w.id).join() ?? null;
  useEffect(() => {
    engine?.setWorkspaces(workspacesRef.current && [...workspacesRef.current]);
    outbox?.scheduleFlush(0);
  }, [engine, outbox, workspaceIds]);
  // The encryption router comes up, or the account turns out to have none: what waits for that is looked at again.
  useEffect(() => (outbox ? onActiveRouter(() => outbox.scheduleFlush(0)) : undefined), [outbox]);
  const ready = context !== null;
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    let opened: SyncEngine | null = null;
    let queue: Outbox | null = null;
    let unwatch: (() => void) | null = null;
    let uploading: Uploader | null = null;
    (async () => {
      // A public computer (end-to-end encryption, §6.10) keeps the account's queue and cache in memory.
      await memoryLocalDbIfPublic();
      const id = await loadDeviceId(profile.id);
      // Your workspaces let page creates queued by an older build find their scope (engine.ts adoptLegacyCreates).
      const e = await SyncEngine.open(convex, profile.id, scopeRef.current, id, teamIdsRef.current);
      opened = e;
      const o = await Outbox.open(convex, profile.id);
      queue = o;
      if (cancelled) {
        e.dispose();
        o.dispose();
        return;
      }
      // The two queues wait for each other where one names what the other creates: a comment on a line
      // typed offline goes after the line; a note filed in a folder made offline goes after the folder.
      o.setWaits((after) => e.waitsToSync(after.documentId, after.blockId));
      e.setHold((op) => o.holds(op));
      // Before anything goes: the router asks the engine which notes are encrypted.
      const router = activeRouter();
      if (router && (router as unknown) === convex) router.setEngine(e);
      o.onReleased = () => e.scheduleFlush(0);
      unwatch = e.subscribe((ev) => {
        if (ev.type === "state" && o.waitsForPages()) o.scheduleFlush(200);
      });
      setDevice(id);
      setEngine(e);
      setOutbox(o);
      o.setSealing(localApiOf(convex) ? null : outboxSealing(convex, () => workspacesRef.current));
      e.setWorkspaces(workspacesRef.current && [...workspacesRef.current]);
      const up = new Uploader(convex, profile.id, e, (message) => window.dispatchEvent(new CustomEvent("folevi:error", { detail: message })));
      uploading = up;
      setUploader(up);
      // The engine opens as the device's network says; what the backend says decides (before anything queued is
      // sent: an offline start must not push into a socket that isn't signed in yet).
      e.setOnline(onlineRef.current);
      o.setOnline(onlineRef.current);
      e.scheduleFlush(0);
      up.kick(500);
    })();
    return () => {
      cancelled = true;
      // Replaced (another account) or unmounted: it stops listening to the page, and its uploader stops
      // retrying (its timer would otherwise keep running uploads for an engine nobody uses).
      opened?.dispose();
      unwatch?.();
      queue?.dispose();
      uploading?.stop();
    };
  }, [convex, profile.id, ready]);

  useEffect(() => {
    engine?.setOnline(effectivelyOnline);
    outbox?.setOnline(effectivelyOnline);
    // (Back online: uploads that were waiting out a retry delay go now, not minutes later.)
    if (effectivelyOnline) uploader?.retryNow();
  }, [engine, outbox, uploader, effectivelyOnline]);

  // A change refused for want of a sign-in (sent in the moment before the backend had the token again, or as
  // the token ran out) while the backend now has it: what waits goes again by itself, a little later each time
  // it's refused again, instead of waiting for the person to press Retry (the iPhone and iPad had no Retry).
  const engineAuth = useEngineSelector(engine, (st) => st.authRequired);
  const outboxAuth = useSyncExternalStore(
    (cb) => (outbox ? outbox.subscribe(cb) : () => undefined),
    () => outbox?.authRequired ?? false,
    () => false,
  );
  const authRetry = useRef(0);
  useEffect(() => {
    if (local || !effectivelyOnline) return;
    if (!engineAuth && !outboxAuth) {
      authRetry.current = 0;
      return;
    }
    const delay = Math.min(2000 * 2 ** authRetry.current, 60_000);
    const timer = setTimeout(() => {
      authRetry.current++;
      if (engine?.state.authRequired) engine.authRefreshed();
      if (outbox?.authRequired) outbox.authRefreshed();
    }, delay);
    return () => clearTimeout(timer);
  }, [engine, outbox, engineAuth, outboxAuth, effectivelyOnline, local]);

  // A file the server won't take is offered back before its copy here goes. One whose note is gone went with the
  // note, except a recording: it can't be made again.
  useEffect(
    () =>
      onUploadAbandoned((f) => {
        if (f.gone && f.kind !== "audio") return false;
        saveToDownloads(f.blob, f.filename);
        return true;
      }),
    [],
  );

  // New attachments (Editor.insertFiles) start uploading right away, not on the next reload/reconnect.
  useEffect(() => {
    if (!uploader) return;
    const onUploads = () => uploader.kick(0);
    window.addEventListener("folevi:uploads-changed", onUploads);
    return () => window.removeEventListener("folevi:uploads-changed", onUploads);
  }, [uploader]);

  useEffect(() => {
    setAppearanceState(profile.appearance);
    applyAppearance(profile.appearance);
  }, [profile.appearance]);

  useEffect(() => {
    if (appearance !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyAppearance("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [appearance]);

  const registered = useRef(false);
  const registerSession = useMutationSafe();
  useEffect(() => {
    // A local library has no sessions or devices list to register with.
    if (registered.current || !device || local) return;
    registered.current = true;
    void registerSession(device);
  }, [device, registerSession, local]);

  const value = useMemo<AppState | null>(() => {
    if (!context || !workspaces) return null;
    return {
      profile,
      workspaces,
      context,
      scope,
      scopeKey: scopeIdKey(scope),
      workspace: context.kind === "workspace" ? context.workspace : null,
      role: context.kind === "workspace" ? context.role : "owner",
      // A Folevi Server guest's Personal is read-only (they use only what's shared with them).
      canEdit: context.kind === "workspace" ? context.workspace.canEdit !== false : profile.serverGuest !== true,
      canManage: context.kind === "workspace" ? context.workspace.canManage === true : false,
      setContext: (next: WireScope) => {
        writeStoredContext(profile.id, next);
        setSelected(next.kind === "personal" ? { kind: "personal" } : { kind: "workspace", workspaceId: next.workspaceId });
      },
      engine,
      outbox,
      uploader,
      deviceId: device,
      online: effectivelyOnline,
      today,
      timeZone,
      appearance,
      setAppearance: (a) => {
        setAppearanceState(a);
        applyAppearance(a);
      },
    };
  }, [profile, workspaces, context, scope, engine, outbox, uploader, device, effectivelyOnline, today, timeZone, appearance]);

  if (!value) {
    return <FullPageMessage title="Opening your folio…" busy />;
  }
  return (
    <AppStateContext.Provider value={value}>
      <SpellingSync />
      {children}
    </AppStateContext.Provider>
  );
}

function useMutationSafe() {
  const convex = useConvex();
  return useMemo(
    () => async (deviceId: string) => {
      try {
        await convex.mutation(api.users.registerSession, { client: "web", label: browserLabel(), userAgent: navigator.userAgent, deviceId });
        await convex.mutation(api.users.heartbeat, {});
      } catch {
        /* offline or revoked: surfaced elsewhere */
      }
    },
    [convex],
  );
}

function browserLabel(): string {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

/** After this long on the loading screen, it offers a reload; after LOADING_RELOAD_MS it reloads by itself (once). */
export const LOADING_SLOW_MS = 12_000;
/** How long the loading screen stays blank (the app's background) before the loader shows. */
export const LOADING_QUIET_MS = 500;
export const LOADING_RELOAD_MS = 30_000;
const AUTO_RELOAD_KEY = "folevi:loading-reload-at";

/**
 * The loading screen: the F writing itself. Loading normally takes a second or two; one that's still going
 * after 12 seconds (a request that will never answer, after sleep or a network change) offers Reload, and
 * at 30 seconds the page reloads by itself, at most once every five minutes, so it can't loop.
 */
function LoadingScreen({ title, body }: { title: string; body?: ReactNode }) {
  const [slow, setSlow] = useState(false);
  // A load that finishes quickly (most do) never shows the loader: for its first moments the screen is only
  // the app's background, as the iPhone and iPad app's launch screen is, so nothing flashes in between.
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const show = setTimeout(() => setShown(true), LOADING_QUIET_MS);
    return () => clearTimeout(show);
  }, []);
  useEffect(() => {
    const offer = setTimeout(() => setSlow(true), LOADING_SLOW_MS);
    const reload = setTimeout(() => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      try {
        const last = Number(sessionStorage.getItem(AUTO_RELOAD_KEY) ?? 0);
        if (Date.now() - last < 5 * 60_000) return;
        sessionStorage.setItem(AUTO_RELOAD_KEY, String(Date.now()));
      } catch {
        return;
      }
      window.location.reload();
    }, LOADING_RELOAD_MS);
    return () => {
      clearTimeout(offer);
      clearTimeout(reload);
    };
  }, []);
  return (
    <main id="main" tabIndex={-1} className="ui-neutral-chrome grid min-h-dvh place-items-center bg-canvas px-6" aria-busy>
      <h1 className="sr-only">{title}</h1>
      <div className={`grid justify-items-center gap-3 ${shown ? "animate-[iphone-fade-in_200ms_ease-out]" : "invisible"}`}>
        <div aria-hidden className="grid justify-items-center gap-3">
          <FoleviLoader title={title} />
          {body ? <div className="max-w-sm text-center text-body text-muted">{body}</div> : null}
        </div>
        {slow ? (
          <div role="status" className="mt-2 grid justify-items-center gap-3 text-center text-body text-muted">
            This is taking longer than usual.
            <button type="button" className="ui-btn ui-btn-secondary h-control px-4 text-body" onClick={() => window.location.reload()}>
              Reload
            </button>
          </div>
        ) : null}
      </div>
    </main>
  );
}

export function FullPageMessage({ title, body, busy, children, gate, ...native }: { title: string; body?: ReactNode; busy?: boolean; children?: ReactNode } & NativeGateExtras) {
  // Shown before the app (and its neutral chrome) is up, starting with the server's first paint: it carries
  // the neutral chrome itself (globals.css), so loading looks like the app, not the warmer marketing palette.
  // While something loads it's the F writing itself (FoleviLoader); a message that needs reading is a card.
  // The native apps show their own screen for it (native chrome mode: NativeGate tells them which).
  // Before the app is up nothing else follows the Mac's light or dark look as it changes (as ModeChoice does).
  useSystemTheme();
  const report = <NativeGate {...native} gate={gate ?? (busy ? "loading" : "error")} title={title} message={typeof body === "string" ? body : ""} busy={Boolean(busy)} />;
  if (busy && !children)
    return (
      <>
        <LoadingScreen title={title} body={body} />
        {report}
      </>
    );
  return (
    <>
    {report}
    <main id="main" tabIndex={-1} className="ui-neutral-chrome grid min-h-dvh place-items-center bg-canvas px-6">
      <div className="w-full max-w-md rounded-chip border border-line bg-surface p-8 shadow-[var(--shadow-resting)]" aria-busy={busy || undefined}>
        <h1 className="font-display text-large-title leading-tight text-ink">{title}</h1>
        {body ? <div className="mt-3 text-muted">{body}</div> : null}
        {busy ? <div className="mt-6 h-1 overflow-hidden rounded-tiny bg-sunken"><div className="h-full w-1/3 animate-[folio-progress_1.2s_ease-in-out_infinite] rounded-chip bg-accent" /></div> : null}
        {children ? <div className="mt-6">{children}</div> : null}
      </div>
    </main>
    </>
  );
}

/** What a FullPageMessage tells the native apps about itself (lib/engine/NativeGate.tsx). */
type NativeGateExtras = Omit<NativeGateProps, "gate" | "title" | "message" | "busy"> & {
  /** The gate name (default "loading" while busy, else "error"). */
  gate?: string;
};

export { useMeQuery, useWorkspacesQuery };
