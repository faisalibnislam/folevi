"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useTopLayer } from "@/components/ui/topLayer";
import { POP_IN, popOut } from "@/lib/native/ui";
import { useQueries } from "convex/react";
import { AlertTriangle, Check, Cloud, CloudOff, FileText, GitMerge, ListTodo, Loader2, Paperclip, RefreshCw } from "lucide-react";
import { blocksToMarkdown, plainText, sync, type InlineNode, type SyncStatus as EngineStatus } from "@folevi/editor-schema";
import { api } from "@/lib/convex/api";
import { useAppState } from "@/lib/app/state";
import { AppLink } from "@/lib/app/router";
import { useEngineSelector, useEngineStatus } from "@/lib/hooks/useEngine";
import { usePendingDocs, type PendingDocument } from "@/lib/hooks/usePendingDocs";
import { localDb } from "@/lib/sync/db";
import type { Outbox, OutboxEntry } from "@/lib/sync/outbox";
import type { SyncEngine } from "@/lib/sync/engine";
import { heldBecause, heldText, NOT_KEPT, REFUSED, storageFullText } from "@/lib/sync/trouble";
import { useOutboxEntries } from "@/lib/sync/queryCache";
import { t } from "@/i18n";
import { useToast } from "@/components/ui/Toast";
import { useBackendMode } from "@/lib/mode";
import { SwapIcons } from "@/components/ui/SwapIcons";

/** The sync status's words, the same on every screen (the phone and iPad's SyncStatusTouch reads these too). */
export const SYNC_LABELS = {
  saved: "Saved",
  saving: "Saving…",
  syncing: "Syncing…",
  offline: "Offline",
  conflict: "Conflict",
  error: "Not saved",
} as const;

const LIST_LIMIT = 6;

type RefusedChange = sync.RefusedChange;

/** Whether all that's wrong is changes that are never sent again (to copy, or dismiss): Retry would do nothing. */
export const onlyUnsealed = (errors: readonly RefusedChange[], status: EngineStatus, more: boolean) => status === "error" && !more && errors.length > 0 && errors.every((e) => e.code === sync.UNSEALED);

/**
 * Honest sync status. "Saved" appears only when every change has been acknowledged by the server.
 * Fixed width so state changes never shift the layout; announced politely only on meaningful changes.
 * The details popover lists which pages still have changes waiting on this device.
 */
export function SyncStatus({ documentId, compact = true, align = "end" }: { documentId?: string; /** Icon only (the default). */ compact?: boolean; /** Which edge the details popover lines up with. */ align?: "start" | "end" }) {
  const { engine, outbox, online } = useAppState();
  // A library kept on this person's devices: nothing goes to Folevi, so the details say where it went.
  const local = useBackendMode() === "local";
  // Counts and flags only: it's always on screen, and should re-render when they change, not on every
  // change to the queue. Page edits (the engine) and other changes (the outbox) count together.
  const queued = useEngineSelector(engine, (s) => s.pending.length + s.inflight.length);
  const waiting = useOutboxEntries(outbox).length;
  const pending = queued + waiting;
  const conflicts = useEngineSelector(engine, (s) => (documentId ? s.conflicts.filter((c) => c.documentId === documentId).length : s.conflicts.length));
  const allConflicts = useEngineSelector(engine, (s) => s.conflicts.length);
  const authRequired = useEngineSelector(engine, (s) => s.authRequired);
  const errors = useEngineSelector(engine, (s) => s.errors, sameErrors);
  const { notKept, refusedBecause, storageFull } = useSyncTrouble(engine, outbox);
  const status = combinedStatus(useEngineStatus(engine), useOutboxStatus(outbox), online);
  const [open, setOpen] = useState(false);
  const [announce, setAnnounce] = useState("");
  const last = useRef(status);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // Closing, the details fade out (popOut) as every popover does, rather than vanishing.
  const [leaving, setLeaving] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    setLeaving(!open);
  }
  const panelStyle = useTopLayer(open || leaving, panelRef, buttonRef, { align, gap: 8 });
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!leaving || !el) return;
    return popOut(el, () => setLeaving(false));
  }, [leaving]);
  const panelId = useId();

  useEffect(() => {
    const prev = last.current;
    last.current = status;
    if (status === prev) return;
    if (status === "offline") setAnnounce("You're offline. Changes are saved on this device.");
    else if (status === "conflict") setAnnounce("A change conflicts with an edit made elsewhere. Review it in the document.");
    else if (status === "error") setAnnounce("Some changes could not be saved.");
    else if (status === "saved" && (prev === "offline" || prev === "error" || prev === "conflict")) setAnnounce("All changes saved.");
  }, [status]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const dot =
    status === "saved" ? "bg-moss" :
    status === "offline" ? "bg-[var(--color-ink-faint)]" :
    status === "conflict" || status === "error" ? "bg-coral" :
    "bg-heading animate-pulse motion-reduce:animate-none";
  // One state's icon turns into the next's (SwapIcons) rather than replacing it at once.
  const icon = (
    <SwapIcons
      index={status === "offline" ? 0 : status === "conflict" ? 1 : status === "error" ? 2 : status === "saved" ? 3 : 4}
      icons={[
        <CloudOff key="offline" size={13} />,
        <GitMerge key="conflict" size={13} />,
        <AlertTriangle key="error" size={13} />,
        <Check key="saved" size={13} className="text-moss-ink" />,
        <Loader2 key="busy" size={13} className="animate-spin text-heading motion-reduce:animate-none" />,
      ]}
    />
  );
  const tone =
    status === "offline" ? "text-warning" :
    status === "conflict" ? "text-plum-ink" :
    status === "error" ? "text-danger" : "text-muted";
  const conflictCount = conflicts || allConflicts;

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={t("sync.button.label", { status: SYNC_LABELS[status], pending })}
        title={compact ? SYNC_LABELS[status] : undefined}
        className={
          compact
            ? `ui-hit relative grid h-8 w-8 place-items-center rounded-chip transition-colors hover:bg-accent-soft ${tone}`
            : `ui-well inline-flex h-8 w-[7.75rem] items-center justify-center gap-1.5 rounded-chip px-2.5 text-footnote font-semibold transition-colors hover:text-heading ${tone}`
        }
        data-testid="sync-status"
        data-status={status}
      >
        {compact ? (
          <>
            {status === "saved" ? <Cloud size={16} aria-hidden /> : icon}
            <span className={`absolute bottom-1.5 right-1.5 h-2 w-2 rounded-tiny ring-2 ring-[var(--color-canvas)] ${dot}`} aria-hidden />
            {status === "offline" && pending ? <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-chip bg-heading px-1 text-caption-2 font-bold tabular-nums text-canvas">{pending}</span> : null}
          </>
        ) : (
          <>
            <span className={`h-1.5 w-1.5 flex-none rounded-tiny ${dot}`} aria-hidden />
            {icon}
            <span>{SYNC_LABELS[status]}</span>
            {status === "offline" && pending ? <span className="tabular-nums">· {pending}</span> : null}
          </>
        )}
      </button>
      <span className="sr-only" aria-live="polite">
        {announce}
      </span>
      {open || leaving ? (
        <div ref={panelRef} id={panelId} role="dialog" aria-label="Sync details" popover="manual" style={panelStyle} className={`ui-pop z-[100] border-0 text-ink w-72 max-w-[calc(100vw-2rem)] rounded-panel px-4 py-3.5 text-subheadline leading-snug ${POP_IN}`}>
          <p className="flex items-center gap-2 font-semibold text-heading">
            <span className={`h-2 w-2 flex-none rounded-tiny ${dot}`} aria-hidden />
            {SYNC_LABELS[status]}
          </p>
          <p className="mt-1 pl-4 text-muted">
            {status === "saved" && (local ? "Every change has been saved to your library." : "Every change has been saved to Folevi.")}
            {status === "saving" && !refusedBecause && (local ? "Writing your latest changes to your library." : "Sending your latest changes.")}
            {status === "syncing" && !refusedBecause && (local ? "Finishing writing your changes to your library." : "Waiting for the server to confirm your changes.")}
            {status === "offline" && t("sync.offline.detail", { count: pending })}
            {status === "conflict" && t("sync.conflict.detail", { count: conflictCount })}
            {(status === "saving" || status === "syncing") && refusedBecause}
            {status === "error" &&
              (authRequired ? "Your session needs to be refreshed. Sign in again; your changes are kept on this device." : notKept ? NOT_KEPT : storageFull && !errors.length ? storageFullText(storageFull) : REFUSED)}
          </p>
          <PendingList onNavigate={() => setOpen(false)} />
          <OutboxList />
          {errors.length ? (
            <ul className="mt-2 list-disc pl-5 text-footnote text-muted">
              {errors.slice(-3).map((e) => (
                <li key={e.opId}>{describeError(e)}</li>
              ))}
              {errors.length > 3 ? <li>And {errors.length - 3} more.</li> : null}
            </ul>
          ) : null}
          {status !== "saved" || errors.length ? (
          <div className="mt-3 flex flex-wrap gap-2 pl-4">
            {status !== "saved" && !onlyUnsealed(errors, status, authRequired || waiting > 0) ? (
              <button
                type="button"
                className="ui-btn ui-btn-secondary h-control px-3 text-footnote"
                onClick={() => {
                  // Refused changes whose content was kept are sent again (a refused rank is repaired first).
                  engine?.retryRejected();
                  engine?.authRefreshed();
                  engine?.scheduleFlush(0);
                  outbox?.authRefreshed();
                }}
              >
                <RefreshCw size={12} aria-hidden /> Retry now
              </button>
            ) : null}
            <CopyRefusedText errors={errors} className="ui-btn ui-btn-quiet h-control px-3 text-footnote" />
            {errors.length ? (
              <button type="button" className="ui-btn ui-btn-quiet h-control px-3 text-footnote" onClick={() => engine?.clearErrors()}>
                Dismiss
              </button>
            ) : null}
          </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The status of page edits and of the other changes together: a refused change shows as an error, and
 * anything waiting keeps it from reading "Saved". Exported for tests.
 */
export function combinedStatus(engine: EngineStatus, outbox: ReturnType<Outbox["status"]>, online: boolean): EngineStatus {
  if (engine === "conflict") return "conflict";
  if (engine === "error" || outbox === "failed") return "error";
  if (engine === "offline" || outbox === "idle") return engine;
  if (!online) return "offline";
  if (engine === "syncing" || outbox === "sending") return "syncing";
  return "saving";
}

function useOutboxStatus(outbox: Outbox | null): ReturnType<Outbox["status"]> {
  return useSyncExternalStore(
    (cb) => (outbox ? outbox.subscribe(cb) : () => undefined),
    () => outbox?.status() ?? "idle",
    () => "idle" as const,
  );
}

/**
 * Folder, comment and collection changes waiting on this device, oldest first. One the server refused says
 * why, with Retry and Discard: it's never dropped without the person choosing to.
 */
function OutboxList() {
  const { outbox } = useAppState();
  const entries = useOutboxEntries(outbox);
  if (!entries.length) return null;
  const shown = entries.slice(0, LIST_LIMIT);
  return (
    <div className="mt-3 border-t border-line pt-3" data-testid="sync-outbox-list">
      <p className="text-footnote font-semibold uppercase tracking-[0.08em] text-muted">Other changes</p>
      <ul className="mt-1.5 space-y-1">
        {shown.map((e) => (
          <li key={e.id} className="flex items-start gap-2 py-0.5">
            <ListTodo size={14} aria-hidden className="mt-0.5 flex-none text-muted" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-ink">{e.label}</p>
              {e.failed ? (
                <>
                  <p className="text-footnote text-danger">Not saved: {e.failed.message}</p>
                  <div className="mt-1 flex gap-1.5">
                    {e.failed.code === sync.UNSEALED ? (
                      <CopyWords text={outboxWords(e)} className="ui-btn ui-btn-secondary h-control-sm px-2.5 text-footnote" />
                    ) : (
                      <button type="button" className="ui-btn ui-btn-secondary h-control-sm px-2.5 text-footnote" onClick={() => outbox?.retry(e.id)}>
                        Retry
                      </button>
                    )}
                    <button type="button" className="ui-btn ui-btn-quiet h-control-sm px-2.5 text-footnote" onClick={() => outbox?.discard(e.id)}>
                      Discard
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-footnote text-muted">{outbox?.sending === e.id ? "Sending…" : "Waiting to send"}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
      {entries.length > LIST_LIMIT ? <p className="mt-1 text-footnote text-muted">{t("sync.outbox.more", { count: entries.length - LIST_LIMIT })}</p> : null}
    </div>
  );
}

/** Tells the person, once, when the server refuses a change from the outbox (the sync details keep it). */
export function OutboxRefusals() {
  const { outbox } = useAppState();
  const entries = useOutboxEntries(outbox);
  const toast = useToast();
  const told = useRef(new Set<string>());
  useEffect(() => {
    for (const e of entries) {
      if (!e.failed || told.current.has(e.id)) continue;
      told.current.add(e.id);
      toast.show(`${e.label} wasn’t saved. ${e.failed.message}`, { tone: "error" });
    }
  }, [entries, toast]);
  return null;
}

/** Pages with changes still waiting on this device, with a link to each. */
function PendingList({ onNavigate }: { onNavigate: () => void }) {
  const pending = usePendingDocs();
  const titles = useDocumentTitles(pending);
  if (!pending.length) return null;
  const shown = pending.slice(0, LIST_LIMIT);
  return (
    <div className="mt-3 border-t border-line pt-3" data-testid="sync-pending-list">
      <p className="text-footnote font-semibold uppercase tracking-[0.08em] text-muted">{t("sync.pending.heading")}</p>
      <ul className="mt-1.5 space-y-0.5">
        {shown.map((p) => {
          const title = titles.get(p.documentId) || (p.isNew ? t("sync.pending.newPage") : t("sync.pending.untitled"));
          return (
            <li key={p.documentId}>
              <AppLink
                href={`/d/${p.documentId}`}
                onClick={onNavigate}
                className="-mx-2 flex items-center gap-2 rounded-chip px-2 py-1.5 text-ink transition-colors hover:bg-accent-soft focus-visible:bg-accent-soft"
              >
                <FileText size={14} aria-hidden className="flex-none text-muted" />
                <span className="min-w-0 flex-1 truncate">{title}</span>
                <span className="flex-none text-footnote tabular-nums text-muted">
                  {p.changes ? t("sync.pending.changes", { count: p.changes }) : null}
                  {p.uploads ? (
                    <span className="ml-1.5 inline-flex items-center gap-0.5" title={t("sync.pending.uploads", { count: p.uploads })}>
                      <Paperclip size={11} aria-hidden />
                      <span className="sr-only">{t("sync.pending.uploads", { count: p.uploads })}</span>
                      <span aria-hidden>{p.uploads}</span>
                    </span>
                  ) : null}
                </span>
              </AppLink>
            </li>
          );
        })}
      </ul>
      {pending.length > LIST_LIMIT ? <p className="mt-1 text-footnote text-muted">{t("sync.pending.more", { count: pending.length - LIST_LIMIT })}</p> : null}
    </div>
  );
}

/**
 * Titles for pending documents: the locally queued title first, then the document metadata
 * subscription (shared with an open document view, so it is already answered offline), then the
 * last-known copy cached on this device.
 */
function useDocumentTitles(pending: PendingDocument[]): Map<string, string> {
  const { profile } = useAppState();
  const ids = useMemo(() => pending.slice(0, LIST_LIMIT).filter((p) => !p.isNew).map((p) => p.documentId), [pending]);
  const key = ids.join(",");
  const requests = useMemo(() => Object.fromEntries(key ? key.split(",").map((id) => [id, { query: api.documents.get, args: { documentId: id } }]) : []), [key]);
  const results = useQueries(requests);
  const [cached, setCached] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    (async () => {
      try {
        const db = await localDb(profile.id);
        const out: Record<string, string> = {};
        for (const id of key.split(",")) {
          const doc = await db.get("documents", id);
          if (doc?.title) out[id] = doc.title;
        }
        if (!cancelled) setCached(out);
      } catch {
        // The local cache is optional here: without it the list shows "Untitled".
        if (!cancelled) setCached({});
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key, profile.id]);
  return useMemo(() => {
    const out = new Map<string, string>();
    for (const p of pending) {
      const meta = results[p.documentId];
      const serverTitle = meta && !(meta instanceof Error) ? (meta as { document: { title: string } } | null)?.document.title : undefined;
      const title = p.localTitle || serverTitle || cached[p.documentId];
      if (title) out.set(p.documentId, title);
    }
    return out;
  }, [pending, results, cached]);
}

/** What the status's word can't say: the device can't keep what waits, or the server takes nothing for now (and why). */
export function useSyncTrouble(engine: SyncEngine | null, outbox: Outbox | null): { notKept: boolean; refusedBecause: string | null; storageFull: number } {
  const notKept = useSyncExternalStore(
    (cb) => {
      const offs = [engine?.subscribe(cb), outbox?.subscribe(cb)];
      return () => offs.forEach((off) => off?.());
    },
    () => Boolean(engine?.notKept() || outbox?.notKept()),
    () => false,
  );
  const reason = useSyncExternalStore(
    (cb) => {
      const offs = [engine?.subscribe(cb), outbox?.subscribe(cb)];
      return () => offs.forEach((off) => off?.());
    },
    () => heldBecause(engine, outbox),
    () => null,
  );
  const storageFull = useSyncExternalStore(
    (cb) => (engine ? engine.subscribe(cb) : () => undefined),
    () => engine?.storageFull() ?? 0,
    () => 0,
  );
  return { notKept, storageFull, refusedBecause: reason && heldText(reason) };
}

/** Surfaced errors compare by what they say: the sync state copies them as it changes. */
type SyncError = RefusedChange;

/** The words in what the server refused, to take somewhere else (the note may be gone). */
export function refusedText(errors: readonly SyncError[]): string {
  return errors
    .map((e) => (e.block ? blocksToMarkdown([{ ...e.block, parentId: null }]).trim() : (e.patch?.title ?? e.document?.title ?? "")))
    .filter(Boolean)
    .join("\n\n");
}

/** The words in a change that waits in the outbox: a comment's text, a name, a value. */
export function outboxWords(entry: Pick<OutboxEntry, "args">): string {
  const a = entry.args as Record<string, unknown>;
  if (Array.isArray(a.body)) return plainText(a.body as InlineNode[]);
  const words = a.name ?? a.title ?? a.value;
  return typeof words === "string" ? words : typeof words === "number" ? String(words) : "";
}

export function CopyRefusedText({ errors, className }: { errors: readonly SyncError[]; className: string }) {
  return <CopyWords text={useMemo(() => refusedText(errors), [errors])} className={className} />;
}

export function CopyWords({ text, className }: { text: string; className: string }) {
  const toast = useToast();
  if (!text) return null;
  return (
    <button type="button" className={className} onClick={() => void navigator.clipboard.writeText(text).then(() => toast.show("Text copied"), () => toast.show("Couldn’t copy the text.", { tone: "error" }))}>
      Copy text
    </button>
  );
}

function sameErrors(a: readonly SyncError[], b: readonly SyncError[]): boolean {
  return a.length === b.length && a.every((e, i) => e.opId === b[i]!.opId && e.code === b[i]!.code);
}

/** A block type as people call it ("a table", "a heading"). */
const BLOCK_NAMES: Record<string, string> = { paragraph: "A paragraph", heading: "A heading", bulleted: "A bulleted item", numbered: "A numbered item", todo: "A task", toggle: "A toggle", quote: "A quote", callout: "A callout", code: "A code block", image: "An image", file: "A file", table: "A table", page: "A page link", bookmark: "A bookmark", embed: "An embed", formula: "A formula", whiteboard: "A whiteboard", flowchart: "A flowchart", audio: "A recording" };

export function describeError({ code, message, blockType, patch, document }: SyncError): string {
  if (code === sync.UNSEALED && message) return message;
  if (code === "title_conflict") return `Someone else renamed a page${message ? ` to “${message}”` : ""}. Retry to use your title${patch?.title ? `, “${patch.title}”` : ""}.`;
  // A page's own change: what it was, then the server's reason.
  if (patch || document) {
    const what = document ? `The new note “${document.title || "Untitled"}” wasn't saved.` : patch?.title !== undefined ? `Your title “${patch.title}” wasn't saved.` : "A change to a note wasn't saved.";
    if (code === "exists") return `${what} There's already a daily note for that day.`;
    return message ? `${what} ${message}` : what;
  }
  switch (code) {
    case "invalid_block": {
      const what = (blockType && BLOCK_NAMES[blockType]) || "A block";
      if (message?.includes("unsafe link")) return `${what} has a link Folevi can't store.`;
      if (message?.includes("too long")) return `${what} is longer than Folevi can store. Retry to continue it in more blocks.`;
      if (message?.includes("nested too deeply")) return `${what} is nested too deeply. Move it out a level.`;
      return `${what} had content Folevi couldn't store${message ? ` (${message})` : ""}.`;
    }
    case "forbidden":
      if (message?.includes("from Trash")) return "A change is for a note in Trash. Restore the note, then retry.";
      return "You no longer have permission to edit this document.";
    case "not_found":
      return "The document was deleted.";
    case "limit_exceeded":
      return "The document reached its size limit.";
    case "device_limit":
      return "This device is over your plan's device limit.";
    default:
      return `The server rejected a change (${code}).`;
  }
}
