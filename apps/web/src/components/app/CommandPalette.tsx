"use client";

import { useAction } from "convex/react";
import { useQuery } from "@/lib/convex/queries";
import { useLocalSearch } from "@/lib/hooks/useLocalNotes";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AiIcon } from "@/components/ai/AiIcon";
import { ArrowRight, CalendarDays, SquareCheckBig, FileDiff, FileText, House as Home, Layers, Moon, Plus, Search, Settings, Sun, Trash2, Waypoints } from "lucide-react";
import { fileTextLabel, flattenFolders, type FileTextSource } from "@folevi/editor-schema";
import { api } from "@/lib/convex/api";
import { useCanCall } from "@/lib/mode";
import { useFolderTree } from "@/lib/app/folders";
import { startPointerDrag } from "@/lib/app/dragSession";
import { openNextInNewTab } from "@/lib/app/tabs";
import { useAppState } from "@/lib/app/state";
import { useGuestReadOnly } from "@/lib/app/guest";
import { useAppRouter } from "@/lib/app/router";
import { Kbd } from "@/components/ui/Button";
import { useCreateDocument } from "./useCreateDocument";
import { afterKeyboardGoes } from "@/lib/native/ui";
import { useShell } from "./Shell";
import { useAiEnabled } from "@/components/ai/useAi";
import { Highlight } from "./Highlight";
import { formatRelative } from "@/lib/format";
import { t } from "@/i18n";
import { Select } from "@/components/ui/Select";
import { ContextMenu, type MenuItem } from "@/components/ui/Menu";
import { floatMenuItems } from "./floatMenu";
import { useIphoneApp, sideInsets } from "@/lib/iphone";
import { useFold } from "@/lib/platform";
import { IphoneScopes } from "@/components/iphone/lazy";
import { useKeyLabels } from "@/lib/shortcuts";
import { fadeOut, type Closing } from "@/components/ui/closing";

/** A group's heading in the iPhone's search: caption caps (13/18 600, uppercase) at the 20 pt inset. */
const IPHONE_CAPS = "px-5 pb-1.5 pt-6 text-footnote font-semibold uppercase leading-[18px] tracking-[0.04em] text-muted";

type Item =
  | { kind: "action"; id: string; label: string; hint?: string; icon: React.ReactNode; run: () => void }
  | { kind: "doc"; id: string; title: string; icon: string | null; snippet?: string; updatedAt?: number; place?: string; meaning?: boolean; match?: { source: FileTextSource; page: number | null; blockId: string } | null };

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** ⌘K palette: recent documents, full-text search with highlighted matches, and actions (combobox pattern). */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const keys = useKeyLabels();
  const { scope, workspace, appearance, setAppearance } = useAppState();
  const { navigate } = useAppRouter();
  const createDocument = useCreateDocument();
  // A Folevi Server guest makes no notes of their own in their Personal.
  const guest = useGuestReadOnly();
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query.trim(), 120);
  const [active, setActive] = useState(0);
  // Still drawn while it fades out after closing.
  const [visible, setVisible] = useState(false);
  const live = open || visible;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const listId = useId();
  // A note's right-click in the results: Open, and Float this note where a note can float (lib/app/float.ts).
  const [docMenu, setDocMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [filters, setFilters] = useState<{ folderId?: string; tagId?: string; creatorId?: string; updated?: "7" | "30" | "365" }>({});
  // Search, recents and filters follow the current context (Personal or a workspace).
  const org = useFolderTree(live ? scope : "skip");
  // Personal has no members: everything in it is yours, so the "Created by" filter is for workspaces.
  const members = useQuery(api.workspaces.members, open && workspace ? { workspaceId: workspace.id } : "skip");
  const recent = useQuery(api.documents.recent, live ? { scope, limit: 8 } : "skip");
  // Coarse "updated after" so the query stays cacheable.
  const updatedAfter = filters.updated ? Math.floor((Date.now() - Number(filters.updated) * 86_400_000) / 3_600_000) * 3_600_000 : undefined;
  // "All places": Personal and every workspace at once (no folder, tag or person filters: they belong to one place).
  const [everywhere, setEverywhere] = useState(false);
  const workspaces = useQuery(api.workspaces.mine, live ? {} : "skip");
  const manyPlaces = (workspaces?.length ?? 0) > 0;
  const allPlaces = everywhere && manyPlaces;
  const here = useQuery(
    api.search.documents,
    open && debounced && !allPlaces ? { scope, query: debounced, limit: 20, folderId: filters.folderId, tagId: filters.tagId, creatorId: filters.creatorId, updatedAfter } : "skip",
  );
  const all = useQuery(api.search.everywhere, open && debounced && allPlaces ? { query: debounced, limit: 24 } : "skip");
  const results = allPlaces ? all : here;
  const onDevice = useLocalSearch(live ? debounced : "");
  // Search by meaning (plans with the notes index): extra notes about what was typed, after a pause.
  const meaningOn = useQuery(api.search.meaningAvailable, live ? { scope } : "skip");
  const byMeaning = useAction(api.search.byMeaning);
  const slow = useDebounced(query.trim(), 450);
  const [meaning, setMeaning] = useState<{ q: string; notes: { id: string; title: string; snippet: string }[] } | null>(null);
  useEffect(() => {
    if (!open || !meaningOn || allPlaces || slow.length < 3) return;
    let live = true;
    byMeaning({ scope, query: slow }).then(
      (notes) => live && setMeaning({ q: slow, notes }),
      () => live && setMeaning({ q: slow, notes: [] }),
    );
    return () => {
      live = false;
    };
  }, [open, meaningOn, allPlaces, slow, scope, byMeaning]);

  // Opened in the same pass as the ⌘K that asked for it, the field focused before the next key arrives: every
  // key typed right after ⌘K lands in the search, none in the note underneath (QA audit F04).
  const inputRef = useRef<HTMLInputElement>(null);
  const closing = useRef<Closing | null>(null);
  const openRef = useRef(open);
  useLayoutEffect(() => {
    openRef.current = open;
    const d = dialogRef.current;
    if (!d) return;
    if (open) {
      closing.current?.cancel();
      closing.current = null;
      setVisible(true);
    }
    if (open && !d.open) {
      setQuery("");
      setActive(0);
      d.showModal();
      inputRef.current?.focus();
    }
    // Closing: the keyboard goes before the palette does (the page drawn under it first), then the palette fades
    // out with its results still drawn (ui/closing.ts) and closes.
    if (!open && d.open) {
      afterKeyboardGoes(d, () => {
        if (openRef.current || !d.open) return;
        // Without the Web Animations API `done` runs at once, before `fade` is set: then it just closes.
        let fade: Closing | null = null;
        fade = fadeOut(d, () => {
          if (fade && closing.current !== fade) return;
          closing.current = null;
          d.close();
          setVisible(false);
        });
        closing.current = fade;
      });
    }
  }, [open]);

  // A note found here can be dragged onto a folder in the sidebar. The browser's own drag can't leave the
  // palette (the window behind it is inert while it's open), so the drop layer carries it and the palette closes.
  const dragOut = (e: React.DragEvent<HTMLElement>, id: string) => {
    e.preventDefault();
    startPointerDrag({ payload: { kind: "notes", ids: [id] }, face: e.currentTarget, x: e.clientX, y: e.clientY });
    onClose();
  };

  const { openAsk } = useShell();
  const aiOn = useAiEnabled();
  // Foli DNA (/graph), where this backend has it (Sidebar.tsx).
  const graph = useCanCall(api.aiGraph.graph);
  const actions: Item[] = useMemo(
    () => [
      ...(guest ? [] : [{ kind: "action" as const, id: "new", label: "New note", hint: "⌘⌥N", icon: <Plus size={16} />, run: () => void createDocument({}) }]),
      { kind: "action", id: "tasks", label: "Go to Tasks · Today", icon: <SquareCheckBig size={16} />, run: () => navigate("/tasks/today") },
      { kind: "action", id: "calendar", label: "Go to Calendar", icon: <CalendarDays size={16} />, run: () => navigate("/calendar") },
      { kind: "action", id: "review", label: "Go to Reviews", icon: <Layers size={16} />, run: () => navigate("/review") },
      { kind: "action", id: "changes", label: "Go to Changes", icon: <FileDiff size={16} />, run: () => navigate("/changes") },
      ...(graph ? [{ kind: "action" as const, id: "graph", label: "Go to Foli DNA", icon: <Waypoints size={16} />, run: () => navigate("/graph") }] : []),
      { kind: "action", id: "all", label: "Go to Home", icon: <Home size={16} />, run: () => navigate("/documents") },
      { kind: "action", id: "trash", label: "Open Trash", icon: <Trash2 size={16} />, run: () => navigate("/trash") },
      { kind: "action", id: "settings", label: "Open Settings", icon: <Settings size={16} />, run: () => navigate("/settings/account") },
      {
        kind: "action",
        id: "theme",
        label: appearance === "dark" ? "Switch to light appearance" : "Switch to dark appearance",
        icon: appearance === "dark" ? <Sun size={16} /> : <Moon size={16} />,
        run: () => setAppearance(appearance === "dark" ? "light" : "dark"),
      },
    ],
    [createDocument, navigate, appearance, setAppearance, graph, guest],
  );

  const q = query.trim().toLowerCase();
  const items: Item[] = useMemo(() => {
    const matchingActions = q ? actions.filter((a) => a.kind === "action" && a.label.toLowerCase().includes(q)) : actions.slice(0, 4);
    const docs: Item[] = debounced
      ? (results ?? []).map((r) => ({ kind: "doc" as const, id: r.id, title: r.title, icon: r.icon, snippet: r.snippet, updatedAt: r.updatedAt, place: "place" in r ? (r.place as { name: string }).name : undefined, match: r.match }))
      : (recent ?? []).map((r) => ({ kind: "doc" as const, id: r.id, title: r.title, icon: r.icon, updatedAt: r.updatedAt }));
    // Notes on this device the server's search can't know yet (made offline), or can't be asked about (offline).
    if (debounced && !allPlaces) {
      const found = new Set(docs.map((d) => d.id));
      docs.unshift(...onDevice.filter((h) => !found.has(h.id)).map((h) => ({ kind: "doc" as const, id: h.id, title: h.title, icon: h.icon, snippet: h.snippet, updatedAt: h.updatedAt })));
    }
    // By meaning: only notes the keyword search didn't already find, for what's typed now.
    const seen = new Set(docs.map((d) => d.id));
    const extra: Item[] =
      debounced && meaning && meaning.q === debounced && !allPlaces
        ? meaning.notes.filter((n) => !seen.has(n.id)).map((n) => ({ kind: "doc" as const, id: n.id, title: n.title, icon: null, snippet: n.snippet, meaning: true }))
        : [];
    docs.push(...extra);
    // Ask AI: with a query typed, "Ask AI: …" sends it straight to the assistant.
    const askAi: Item = {
      kind: "action",
      id: "ask-ai",
      label: query.trim() ? `Ask Foli AI: “${query.trim()}”` : "Ask Foli AI about your notes",
      hint: "⌘J",
      icon: <AiIcon size={16} />,
      run: () => openAsk(query.trim() || undefined),
    };
    return [...docs, ...(aiOn ? [askAi] : []), ...matchingActions];
  }, [q, query, actions, debounced, results, recent, openAsk, aiOn, meaning, allPlaces, onDevice]);

  useEffect(() => setActive(0), [debounced]);

  const run = (item: Item) => {
    onClose();
    if (item.kind === "action") item.run();
    else {
      openNextInNewTab();
      // Found in a PDF, an image or handwriting: the note opens at that block.
      navigate(`/d/${item.id}${item.match ? `#block-${item.match.blockId}` : ""}`);
    }
  };

  // Enter pressed while the search for what was typed is still in flight opens the top result once
  // it arrives (fast typists shouldn't get a stale "recent" document or nothing at all).
  const settled = !query.trim() || (debounced === query.trim() && (results !== undefined || onDevice.length > 0));
  const [pendingEnter, setPendingEnter] = useState(false);
  useEffect(() => {
    if (!pendingEnter || !settled) return;
    setPendingEnter(false);
    if (items[0]) run(items[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingEnter, settled, items]);

  const docCount = items.filter((i) => i.kind === "doc").length;
  // The iPhone app: a full-screen search, the field at the top with Cancel, results as list rows.
  const iphone = useIphoneApp();
  // An iPhone Duo or a foldable partly open: in the part past the fold, 16 px clear of it (nothing interactive
  // on the fold), right of a fold down the middle (centred there) or below one across.
  const fold = useFold();
  const past = fold ? fold.start + fold.size + 16 : 0;
  const folded: CSSProperties | undefined = iphone || !fold ? undefined : fold.orientation === "vertical" ? { left: past, right: 16 + sideInsets().right, width: `calc(100% - ${past + 16 + sideInsets().right}px)` } : { top: past, bottom: 16, marginTop: 0, maxHeight: `calc(100dvh - ${past + 16}px)` };

  return (
    <dialog
      ref={dialogRef}
      aria-label="Search and commands"
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className={
        iphone
          ? "fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-canvas p-0 pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] text-ink backdrop:bg-transparent open:animate-[iphone-fade-in_180ms_ease-out]"
          : "m-auto mt-[12vh] w-[calc(100%-2rem)] max-w-xl overflow-hidden ui-pop ui-modal ui-modal-light rounded-panel p-0 text-ink shadow-[var(--glass-edge),var(--shadow-overlay)] open:animate-[folio-rise_160ms_var(--ease-folio)]"
      }
      style={folded}
    >
      {live ? (
        // (Folded across, the dialog is shorter than the list wants: a column, so the list scrolls in what's left.)
        <div className={iphone ? "flex h-full flex-col" : undefined} style={folded?.maxHeight ? { display: "flex", flexDirection: "column", maxHeight: folded.maxHeight } : undefined}>
          <div className={iphone ? "flex items-center gap-2 px-4 pb-2 pt-2" : "flex items-center gap-3 px-5 shadow-[inset_0_-1px_0_var(--color-line)]"}>
            <span className={iphone ? "flex h-11 min-w-0 flex-1 items-center gap-2 rounded-panel bg-[color-mix(in_oklab,var(--color-ink)_6.5%,transparent)] px-3" : "contents"}>
            <Search size={iphone ? 19 : 18} className={iphone ? "flex-none text-faint" : "text-heading"} aria-hidden />
            <input
              ref={inputRef}
              autoFocus
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={items[active] ? `${listId}-${active}` : undefined}
              aria-autocomplete="list"
              aria-label="Search notes or type a command"
              placeholder={iphone ? "Search notes" : "Search notes or type a command…"}
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((a) => Math.min(items.length - 1, a + 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((a) => Math.max(0, a - 1));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (!settled) setPendingEnter(true);
                  else if (items[active]) run(items[active]!);
                }
              }}
              className={iphone ? "h-full min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-[var(--color-ink-faint)]" : "h-14 flex-1 bg-transparent text-body outline-none placeholder:text-[var(--color-ink-faint)]"}
            />
            </span>
            {iphone ? (
              <button type="button" onClick={onClose} className="h-11 flex-none px-1 text-body text-heading hover:opacity-70">
                Cancel
              </button>
            ) : (
              <Kbd>Esc</Kbd>
            )}
          </div>
          {iphone ? (
            <IphoneScopes
              folders={flattenFolders(org?.folders ?? []).map(({ folder: f, depth }) => ({ id: f.id, label: `${"\u00a0\u00a0\u00a0".repeat(depth)}${f.name}`, name: f.name }))}
              tags={(org?.tags ?? []).map((t) => ({ id: t.id, label: `#${t.name}`, name: `#${t.name}` }))}
              people={workspace ? (members?.members ?? []).map((m) => ({ id: m.profileId, label: m.isYou ? "Me" : m.displayName, name: m.isYou ? "Me" : m.displayName })) : null}
              filters={filters}
              onFilters={setFilters}
              place={manyPlaces ? { here: workspace ? workspace.name : "Personal", all: allPlaces, onAll: setEverywhere } : null}
            />
          ) : (
          <div className="flex flex-wrap items-center gap-1.5 px-5 py-2.5 text-footnote shadow-[inset_0_-1px_0_var(--color-line)]" role="group" aria-label="Search filters">
            <Select aria-label="Folder" disabled={allPlaces} value={filters.folderId ?? ""} onChange={(e) => setFilters({ ...filters, folderId: e.target.value || undefined })} className="ui-well h-7 rounded-chip px-2.5 text-muted">
              <option value="">Any folder</option>
              {flattenFolders(org?.folders ?? []).map(({ folder: f, depth }) => (
                <option key={f.id} value={f.id}>
                  {"\u00a0\u00a0\u00a0".repeat(depth)}
                  {f.name}
                </option>
              ))}
            </Select>
            <Select aria-label="Tag" disabled={allPlaces} value={filters.tagId ?? ""} onChange={(e) => setFilters({ ...filters, tagId: e.target.value || undefined })} className="ui-well h-7 rounded-chip px-2.5 text-muted">
              <option value="">Any tag</option>
              {org?.tags.map((t) => (
                <option key={t.id} value={t.id}>
                  #{t.name}
                </option>
              ))}
            </Select>
            {workspace ? (
              <Select aria-label="Created by" disabled={allPlaces} value={filters.creatorId ?? ""} onChange={(e) => setFilters({ ...filters, creatorId: e.target.value || undefined })} className="ui-well h-7 rounded-chip px-2.5 text-muted">
                <option value="">Anyone</option>
                {members?.members.map((m) => (
                  <option key={m.profileId} value={m.profileId}>
                    {m.isYou ? "Me" : m.displayName}
                  </option>
                ))}
              </Select>
            ) : null}
            <Select aria-label="Updated" value={filters.updated ?? ""} onChange={(e) => setFilters({ ...filters, updated: (e.target.value || undefined) as typeof filters.updated })} className="ui-well h-7 rounded-chip px-2.5 text-muted">
              <option value="">Any time</option>
              <option value="7">Past week</option>
              <option value="30">Past month</option>
              <option value="365">Past year</option>
            </Select>
            {manyPlaces ? (
              <Select aria-label="Where" value={allPlaces ? "all" : "here"} onChange={(e) => setEverywhere(e.target.value === "all")} className="ui-well ml-auto h-7 rounded-chip px-2.5 text-muted">
                <option value="here">{workspace ? workspace.name : "Personal"}</option>
                <option value="all">All places</option>
              </Select>
            ) : (
              <span className="ml-auto text-faint">{workspace ? workspace.name : "Personal"}</span>
            )}
          </div>
          )}
          <div className={iphone ? "min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom)+16px)]" : "max-h-[55vh] min-h-0 overflow-y-auto p-2"}>
            {debounced && results === undefined ? <p className={iphone ? "px-5 py-3 text-subheadline text-muted" : "px-3 py-2 text-subheadline text-muted"}>Searching…</p> : null}
            {debounced && results?.length === 0 && onDevice.length === 0 ? <p className={iphone ? "px-5 py-3 text-subheadline text-muted" : "px-3 py-2 text-subheadline text-muted"}>No notes match “{debounced}”.</p> : null}
            {/* Its heading only over notes it has (no empty "Recent" right above Actions). */}
            {docCount ? <p className={iphone ? IPHONE_CAPS.replace("pt-6", "pt-3") : "ui-caps px-3 pb-1.5 pt-2"}>{debounced ? "Notes" : "Recent"}</p> : null}
            <ul id={listId} role="listbox" aria-label="Results">
              {items.map((item, i) => {
                const selected = i === active;
                // The iPhone: full-width list rows (one or two lines, 52 or 64 pt), hairlines inset to the text.
                const cls = iphone
                  ? "flex cursor-pointer items-center gap-3 pl-5 pr-4 transition-colors active:bg-[var(--liquid-press)] [&_.text-subheadline]:text-body [&_.text-subheadline]:font-normal [&_.text-footnote]:text-subheadline [&_.text-footnote]:mt-0.5"
                  : `flex cursor-pointer items-start gap-3 rounded-chip px-3 py-2.5 transition-colors ${selected ? "bg-accent-soft text-heading shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--color-accent)_18%,transparent)]" : ""}`;
                const prev = items[i - 1];
                const headCls = iphone ? IPHONE_CAPS : "ui-caps px-3 pb-1.5 pt-3";
                const header =
                  i === docCount && item.kind === "action" ? (
                    <li role="presentation" className={headCls}>
                      Actions
                    </li>
                  ) : item.kind === "doc" && item.meaning && !(prev?.kind === "doc" && prev.meaning) ? (
                    <li role="presentation" className={headCls}>
                      By meaning
                    </li>
                  ) : null;
                return (
                  <FragmentWithHeader key={`${item.kind}-${item.id}`} header={header}>
                    <li
                      id={`${listId}-${i}`}
                      role="option"
                      aria-selected={selected}
                      aria-label={paletteOptionLabel(item)}
                      aria-description={paletteOptionDetail(item.kind === "action" && item.hint ? { ...item, hint: keys(item.hint) } : item)}
                      className={cls}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => run(item)}
                      onContextMenu={
                        item.kind === "doc" && !allPlaces
                          ? (e: React.MouseEvent<HTMLElement>) => {
                              const items = floatMenuItems({ id: item.id, title: item.title });
                              if (!items.length) return;
                              e.preventDefault();
                              setDocMenu({ x: e.clientX, y: e.clientY, items: [{ label: "Open", icon: <ArrowRight size={14} />, onSelect: () => run(item) }, ...items.map((it) => ({ ...it, onSelect: () => (it.onSelect(), onClose()) }))] });
                            }
                          : undefined
                      }
                      {...(item.kind === "doc" && !allPlaces && !iphone ? { draggable: true, onDragStart: (e: React.DragEvent<HTMLElement>) => dragOut(e, item.id) } : {})}
                    >
                      {item.kind === "doc" ? (
                        <>
                          <span className={iphone ? "grid w-7 flex-none place-items-center text-muted" : "mt-0.5 w-5 flex-none text-center"} aria-hidden>
                            <FileText size={iphone ? 22 : 16} strokeWidth={iphone ? 1.8 : 2} className={iphone ? "" : "inline text-muted"} />
                          </span>
                          <span className={iphone ? "ui-row-sep flex min-h-16 min-w-0 flex-1 flex-col justify-center py-2.5" : "min-w-0 flex-1"}>
                            <span className="block truncate text-subheadline font-medium">
                              <Highlight text={item.title || "Untitled"} query={debounced} />
                            </span>
                            {item.snippet ? (
                              <span className="line-clamp-2 block text-footnote text-muted">
                                {item.place ? <span className={selected ? "text-muted" : "text-faint"}>{item.place} · </span> : null}
                                {item.match ? <span className={selected ? "text-muted" : "text-faint"}>{fileTextLabel(item.match.source, item.match.page)} · </span> : null}
                                <Highlight text={iphone ? snippetFromWord(item.snippet, debounced) : item.snippet} query={debounced} />
                              </span>
                            ) : item.updatedAt ? (
                              <span className={`block text-footnote ${selected ? "text-muted" : "text-faint"}`}>
                                {item.place ? `${item.place} · ` : ""}Edited {formatRelative(item.updatedAt)}
                              </span>
                            ) : null}
                          </span>
                          {selected && !iphone ? <ArrowRight size={14} className="mt-1" aria-hidden /> : null}
                        </>
                      ) : (
                        <>
                          <span className={iphone ? "grid w-7 flex-none place-items-center text-muted [&_svg]:h-[22px] [&_svg]:w-[22px]" : "mt-0.5 text-muted"} aria-hidden>
                            {item.icon}
                          </span>
                          <span className={iphone ? "ui-row-sep flex min-h-[52px] min-w-0 flex-1 items-center text-body leading-[22px] text-ink" : "flex-1 text-subheadline"}>{item.label}</span>
                          {item.hint && !iphone ? <span className={`text-footnote ${selected ? "text-muted" : "text-faint"}`}>{keys(item.hint)}</span> : null}
                        </>
                      )}
                    </li>
                  </FragmentWithHeader>
                );
              })}
            </ul>
          </div>
          <p className="sr-only" aria-live="polite">
            {debounced && results ? t("palette.results", { count: results.length }) : ""}
          </p>
        </div>
      ) : null}
      {docMenu && dialogRef.current ? <ContextMenu at={docMenu} label="Note actions" items={docMenu.items} host={dialogRef.current} onClose={() => setDocMenu(null)} /> : null}
    </dialog>
  );
}

/** A result's name for assistive tech (QA audit F05): its title, then what it is. */
export function paletteOptionLabel(item: { kind: "action"; label: string } | { kind: "doc"; title: string; meaning?: boolean }): string {
  if (item.kind === "action") return `${item.label}, command`;
  return `${item.title || "Untitled"}, ${item.meaning ? "note found by meaning" : "note"}`;
}

/**
 * A snippet cut from the middle of a note, starting at a word: "...ast, leaving on Friday" reads "...leaving on Friday".
 * Only how it's shown; left as it is when the cut word is what was searched for, or nothing near is a word's start.
 */
export function snippetFromWord(snippet: string, query: string): string {
  const cut = /^(…|\.\.\.)(\S{1,24})\s+(?=\S)/.exec(snippet);
  if (!cut) return snippet;
  const word = cut[2]!.toLocaleLowerCase();
  if (query.toLocaleLowerCase().split(/\s+/).some((q) => q && word.includes(q))) return snippet;
  return cut[1]! + snippet.slice(cut[0].length);
}

/** What follows the name: the snippet, the place, or when it was edited; a command's shortcut. */
export function paletteOptionDetail(item: { kind: "action"; hint?: string } | { kind: "doc"; snippet?: string; updatedAt?: number; place?: string }): string | undefined {
  if (item.kind === "action") return item.hint ? `Shortcut ${item.hint}` : undefined;
  const place = item.place ? `${item.place}, ` : "";
  if (item.snippet) return place + item.snippet;
  if (item.updatedAt) return `${place}Edited ${formatRelative(item.updatedAt)}`;
  return item.place;
}

function FragmentWithHeader({ header, children }: { header: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      {header}
      {children}
    </>
  );
}
