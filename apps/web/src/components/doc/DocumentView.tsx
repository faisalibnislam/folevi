"use client";

import { useMutation } from "convex/react";
import { useQuery } from "@/lib/convex/queries";
import type { FunctionReturnType } from "convex/server";
import { Fragment, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Editor as TiptapEditor } from "@tiptap/react";
import { AiIcon } from "@/components/ai/AiIcon";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRightLeft,
  ChevronRight,
  Copy,
  CopyPlus,
  Download,
  FileText,
  Folder,
  FolderInput,
  History,
  LayoutTemplate,
  Info,
  Layers,
  Link2,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Presentation,
  ScanText,
  Search,
  Share,
  Trash2,
  Undo2,
  Users,
  Waypoints,
  House as Home,
} from "lucide-react";
import { Bookmark, BookmarkOff } from "lucide-react";
import { DEFAULT_COVER, DEFAULT_DOCUMENT_STYLE, folderAncestors, rankForPosition, type DocumentStyle, type WireBlock } from "@folevi/editor-schema";
import { api } from "@/lib/convex/api";
import { placesAvailable, usePlaces } from "@/lib/places";
import { openMovePlaces } from "@/components/places/MovePlaces";
import { useFolderTree } from "@/lib/app/folders";
import { useOfflineQuery, useOutboxSelect } from "@/lib/sync/queryCache";
import { pendingNoteFolders, waitingRowPage } from "@/lib/sync/overlays";
import { formatRelative } from "@/lib/format";
import { Avatar } from "@/components/ui/Avatar";
import { useDuplicateNote } from "@/lib/hooks/useDuplicateNote";
import { useAppState } from "@/lib/app/state";
import { documentScope, inCurrentScope, type DocumentHome } from "@/lib/app/scope";
import { AppLink, useAppRouter } from "@/lib/app/router";
import { cardCount, useReviewWindow } from "@/components/study/review";
import { NoteSuggestions } from "./NoteSuggestions";
import { sameItems, useEngineSelector, useLocalStorage } from "@/lib/hooks/useEngine";
import { useMediaQuery } from "@/lib/hooks/useMediaQuery";
import { useOpenedOnce } from "@/lib/hooks/useOpenedOnce";
import { useIdleSnapshot } from "@/lib/hooks/useIdleSnapshot";
import { localDb } from "@/lib/sync/db";
import { isSealedDocument } from "@/lib/e2ee/router/hooks";
import { MoveToVaultDialog } from "@/components/vault/MoveToVaultDialog";
import { Button } from "@/components/ui/Button";
import { SyncedRedirect } from "@/components/editor/synced/SyncedRedirect";
import { MenuButton, type MenuItem } from "@/components/ui/Menu";
import { flattenMenu, noteMenuEntries, type NoteMenuParts } from "./noteMenu";
import { useToast, errorMessage } from "@/components/ui/Toast";
import { ViewChrome, useShell } from "@/components/app/Shell";
import { useFloating } from "@/lib/app/floatContext";
import { setBlockHighlight } from "@/components/editor/blockHighlight";
import { usePageBreakMask } from "./usePageBreakMask";
import { Editor, type EditorHandle } from "@/components/editor/Editor";
import { focusEndOfNote } from "@/components/editor/commands";
import { AI_FOCUS_EVENT, leaveNoteAiFix, noteAiAsked, noteAiOpensQuietly } from "@/components/ai/chat/events";
import type { DecorationInputs } from "@/components/editor/plugins";
import { coverArtOf, coverArtThumbUrl, coverBackground, pageBackdrop, sheetProps, styleColorsOf } from "@/lib/cover";
import { themeFontVars } from "@/lib/themes";
import { useThemesVersion } from "@/lib/useThemes";
import { BlurredBackdrop } from "./BlurredBackdrop";
import { NotePaletteProvider } from "@/components/editor/notePalette";
import { useCoverImage } from "@/lib/app/coverImage";
import { archivedSet, restored, starSet, trashed, useOptimisticMutation } from "@/lib/convex/optimistic";
import { PermanentDeleteDialog } from "@/components/views/DocumentBrowser";
import { Inspector, type InspectorTab } from "./Inspector";
import { BlockThread, useCommentThreads, useNoteNotifyItems } from "./Comments";
import { AI_OPEN_EVENT, AI_RUN_EVENT, NoteAiContext, useAi, useAiEnabled, type AiRunDetail, type NoteAi } from "@/components/ai/useAi";
import { DocumentSidebar, type Crumb, type DocSidebarTab } from "./DocumentSidebar";
import { useDocTab } from "@/lib/app/tabs";
import { localTitle as queuedLocalTitle } from "@/lib/sync/localNotes";
import { ShareDialog } from "./ShareDialog";
import { useCanCall, useCapabilities } from "@/lib/mode";
import { Popover } from "@/components/ui/Popover";
import { SignInToCollaborate } from "@/components/app/SignInToCollaborate";
import { TitleAi, TitleAiPill, type TitleRange } from "./TitleAi";
import { VersionHistory } from "./VersionHistory";
import { NoteFrame } from "@/components/editor/notices/ChangedElsewhere";
import { LiveCarets } from "./LiveCarets";
import { AwayBanner, awayMarks } from "./AwayBanner";
import { MoveNoteDialog } from "./MoveNoteDialog";
import { MOVE_OR_COPY_LABEL, MoveOrCopyDialog, useCanCopyElsewhere } from "@/components/views/MoveOrCopyDialog";
import { ExportDialog } from "./ExportDialog";
import { FindBar } from "./FindBar";
import { useNoteActions } from "@/components/views/noteActions";
import { PageDock } from "./PageDock";
import { isIpadLayout, isIphoneApp, useIpadNativeWide, useIphoneApp, useNativeSideTools } from "@/lib/iphone";
import { nativeChrome } from "@/lib/nativeApp";
import { useNativeNote } from "@/lib/engine/editorCommands";
import { NativeNoteTools } from "@/lib/engine/noteTools";
import { requestNavigation } from "@/lib/engine/navigation";
import { nativeToast } from "@/lib/engine/toasts";
import { NoteBars, NotePlaceChip, NoteSyncTrailing, NoteTrailing, ToolSheet } from "@/components/iphone/lazy";

/** Native chrome mode (the native apps draw the note's bars): fixed for the page's life. */
const nativeChromeMode = typeof window !== "undefined" && nativeChrome() !== null;
// Folevi for Mac's native frame draws the window, sidebar and tabs; the note's own tools (the floating dock and
// the panels it opens) are part of the note page, as on the web (docs/MAC_REBUILD_PLAN.md: only the note stays web).
const macNativeFrame = typeof window !== "undefined" && nativeChrome()?.platform === "macos";
import { useKeyboardInset } from "@/lib/hooks/useVisualViewport";
import { rideKeyboard } from "@/lib/native/ui";
import "@/components/editor/editor.css";
import "@/components/editor/insert-blocks.css";
import "@/components/editor/flowchart/flowchart.css";
import "@/components/editor/canvas/canvas.css";
import "@/components/editor/mindmap/mindmap.css";
import "@/components/editor/stickies/stickies.css";
import "@/components/editor/chart/chart.css";
import "@/components/editor/wireframe/wireframe.css";
import { Select } from "@/components/ui/Select";
import { useFileText } from "./useFileText";
import { useMacNoteCommands } from "@/components/app/MacCommands";
import { saveNoteView, useNoteViewState } from "@/lib/app/noteViewState";
import { applyNoteCarry, CARRY_MS, keepNoteCarry, takeNoteCarry, type NoteCarry } from "@/lib/app/noteCarry";
import { useLockMenuItem } from "@/components/e2ee/LockDialog";
import { usePane } from "@/lib/app/panes";
import { noteFolderIdOf, shareIndicatorLabel, shareIndicatorOf } from "./noteStatus";
import { TrashBanner } from "./TrashBanner";
import { PANEL_DEFAULT, PANEL_MAX, PANEL_MIN, clampPanelWidth, narrowWindowQuery, panelCoversAtOpen, toolsPanelOverlays } from "./panelLayout";
import { useElementWidth } from "@/lib/hooks/useElementWidth";

// Only a collection's row pages have properties; the collection code loads for those alone.
// Presenting the note as slides (⌘⌥P, "Present" in its … menu): loaded the first time it's used.
const NotePresentation = lazy(() => import("@/components/present/NotePresentation"));
const CollectionRowProperties = lazy(() => import("@/components/editor/CollectionEmbed").then((m) => ({ default: m.CollectionRowProperties })));

type NoteBlocks = NonNullable<FunctionReturnType<typeof api.blocks.list>>;
/** Changes held on top of the loaded copy before it's folded in and the subscription restarts from there. */
const REBASE_AFTER = 100;

/**
 * The note's blocks as the server has them: loaded once (blocks.list), then only what changed since
 * (blocks.changes), merged here. Each save re-reads the blocks it changed, not the whole note. undefined
 * while loading; null when the note isn't there or can't be opened.
 */
function useNoteBlocks(documentId: string): NoteBlocks | null | undefined {
  const [base, setBase] = useState<{ documentId: string; note: NoteBlocks } | null>(null);
  const held = base?.documentId === documentId ? base.note : null;
  const listed = useQuery(api.blocks.list, held ? "skip" : { documentId });
  const changes = useQuery(api.blocks.changes, held ? { documentId, since: held.head } : "skip");
  useEffect(() => {
    if (!held && listed) setBase({ documentId, note: listed });
  }, [held, listed, documentId]);
  const merged = useMemo(() => {
    if (!held || !changes) return held;
    if (!changes.blocks.length && !changes.deleted.length && changes.revision === held.revision && changes.contentSeq === held.contentSeq) return held;
    const byId = new Map(held.blocks.map((b) => [b.id, b]));
    for (const id of changes.deleted) byId.delete(id);
    for (const b of changes.blocks) byId.set(b.id, b);
    return { documentId: held.documentId, revision: changes.revision, contentSeq: changes.contentSeq, head: changes.head, blocks: [...byId.values()] };
  }, [held, changes]);
  // Too many changes to send each time (or more than one call returns): fold them in, or load again.
  useEffect(() => {
    if (!held || !changes || !merged) return;
    if (changes.more) setBase(null);
    else if (changes.blocks.length + changes.deleted.length > REBASE_AFTER) setBase({ documentId, note: merged });
  }, [held, changes, merged, documentId]);
  if (!held) return listed;
  if (changes === null) return null;
  return merged;
}

/** When the pointer last went down (to tell a panel opened by mouse from one opened by keyboard). */
let lastPointerDown = 0;

/**
 * Whether the tool in the panel was picked by the person (a dock button, a shortcut, a tab in the panel) rather than
 * come up with a note, for as long as the panel stays open. Such a tool stays from note to note; a note only opens
 * on Foli AI (or Insert) by itself. It outlives each note's view (one per note, keyed by its id).
 */
let toolPicked = false;

export function DocumentView({ documentId }: { documentId: string }) {
  const { engine, outbox, profile, online, scopeKey } = useAppState();
  const meta = useQuery(api.documents.get, { documentId });
  const server = useNoteBlocks(documentId);
  const settings = useQuery(api.settings.status, {});
  // Local mode has no sharing, presence, comments or Changes (docs/LOCAL_MODE_PLAN.md §5.2).
  const caps = useCapabilities();
  // Related notes come to local mode later (lib/local/registry.ts LOCAL_PLANNED).
  const canRelate = useCanCall(api.aiGraph.related);
  // Who else can open it (the bar's Share button says "Shared"); once the server knows the note.
  const sharing = useQuery(api.sharing.get, meta && caps.sharing ? { documentId } : "skip");
  const editorRef = useRef<EditorHandle>(null);
  const [editor, setEditor] = useState<TiptapEditor | null>(null);
  const [cacheLoaded, setCacheLoaded] = useState(false);
  const [reconciled, setReconciled] = useState(false);
  // A floating note's window (lib/app/float.ts): only the title and the text, no dock, links or suggestions.
  const floating = useFloating() !== null;
  const { inspectorOpen: inspectorWanted, setInspectorOpen: setInspectorWanted, sidebarSlot, sidebarOpen, toggleSidebar, drawerMode, docSidebarMode, setDocSidebarMode, setNoteAi } = useShell();
  // A note opens with its tools panel (Foli AI, or Insert with Foli AI off) until the panel is closed, which is
  // remembered (the owner, 2026-11-18). Where the panel would lie over the note (a narrow window), a note doesn't
  // open it by itself: `narrowHold` keeps it shut until it's asked for.
  const [narrowHold, setNarrowHold] = useState(false);
  // Whether the panel that shows was asked for on this note (a button, a shortcut), not just come up with it.
  const panelAsked = useRef(false);
  const setInspectorOpen = useCallback(
    (open: boolean) => {
      if (open) {
        panelAsked.current = true;
        toolPicked = true;
        setNarrowHold(false);
        // Asked for: Foli AI's composer may take the keyboard (it doesn't when the panel came up with the note).
        noteAiAsked();
      } else toolPicked = false;
      setInspectorWanted(open);
    },
    [setInspectorWanted],
  );
  // Joined notes: only the pane with focus answers the keyboard shortcuts and Foli AI's requests.
  const pane = usePane();
  const primary = pane.primary;
  const primaryRef = useRef(primary);
  primaryRef.current = primary;
  const joinedRef = useRef(false);
  joinedRef.current = Boolean(pane.joined);
  // The iPhone app: the note fills the screen under a glass bar, its tools in floating bars and sheets.
  const iphone = useIphoneApp();
  // The native iPad's wide layout: its frame draws no note tools, so the page keeps the floating dock (IPAD-11).
  const ipadNativeWide = useIpadNativeWide();
  // iPhone Duo open across: the note's tools are iOS's toolbar items in the column at the side, not the dock.
  const nativeSideTools = useNativeSideTools();
  const sidebarOpenRef = useRef(sidebarOpen);
  sidebarOpenRef.current = sidebarOpen;
  const toggleSidebarRef = useRef(toggleSidebar);
  toggleSidebarRef.current = toggleSidebar;
  // The page dock and its panels sit above the on-screen keyboard.
  useKeyboardInset();
  const sidebarModeRef = useRef({ mode: docSidebarMode, set: setDocSidebarMode });
  sidebarModeRef.current = { mode: docSidebarMode, set: setDocSidebarMode };
  // The tools panel (right sidebar) keeps what it showed and its width from note to note.
  const [inspectorTab, setInspectorTab] = useLocalStorage<InspectorTab>("folevi:inspector-tab", "format");
  // Foli DNA opens a note on its Related notes (a likely duplicate, a suggested link): `?panel=related`.
  const { search: pageSearch } = useAppRouter();
  const wantsRelated = pageSearch.get("panel") === "related";
  useEffect(() => {
    if (!wantsRelated || !canRelate) return;
    setInspectorTab("related");
    setInspectorOpen(true);
  }, [wantsRelated, canRelate, documentId, setInspectorTab, setInspectorOpen]);
  const [panelWidth, setPanelWidth] = useLocalStorage<number>("folevi:inspector-width", PANEL_DEFAULT);
  // (The iPad's wide layout is the Mac's: the page is only the card beside the native sidebar.)
  const narrowWindow = useMediaQuery(narrowWindowQuery(macNativeFrame || ipadNativeWide));
  // The note and its tools panel side by side: the panel slides over the note when the note would get too
  // narrow to write in beside it (a joined note, a narrow window; QA audit F02).
  const [noteRow, setNoteRow] = useState<HTMLDivElement | null>(null);
  const noteRowEl = useRef<HTMLDivElement | null>(null);
  const attachNoteRow = useCallback((el: HTMLDivElement | null) => {
    noteRowEl.current = el;
    setNoteRow(el);
  }, []);
  const noteRowWidth = useElementWidth(noteRow);
  const panelOverlays = toolsPanelOverlays({ narrowWindow, rowWidth: noteRowWidth, panelWidth });
  const inspectorOpen = inspectorWanted && !narrowHold;
  // Each note asks again whether there's room (before it draws, so the panel never flashes over the note).
  // (What the hooks above know, or what the window says right now: on a note's first draw they know nothing yet.)
  const holdRef = useRef<() => boolean>(() => false);
  holdRef.current = () => panelOverlays || drawerMode || panelCoversAtOpen({ macNativeFrame: macNativeFrame || ipadNativeWide, row: noteRowEl.current, panelWidth });
  useLayoutEffect(() => {
    panelAsked.current = false;
    setNarrowHold(holdRef.current());
    // (The panel that shows as this note opens leaves the keyboard alone: components/ai/chat/events.ts.)
    noteAiOpensQuietly(documentId);
  }, [documentId]);
  // A panel that only came up with the note gives way when the window gets too narrow for both (a browser
  // window dragged narrower, an iPad turned or split), and comes back when there's room again: it used to stay
  // and cover the whole note. One that was asked for stays where it was put.
  useEffect(() => {
    if (!panelAsked.current) setNarrowHold(holdRef.current());
  }, [panelOverlays, drawerMode]);
  // The iPad's wide layout hands the page to the note's card only as the note shows, so its first size can be a
  // passing one: it asks again once the card has laid it out.
  useEffect(() => {
    if (!ipadNativeWide) return;
    const t = window.setTimeout(() => !panelAsked.current && setNarrowHold(holdRef.current()), 300);
    return () => window.clearTimeout(t);
  }, [documentId, ipadNativeWide]);
  // The comment thread floating under a block (threadId null: the block's latest open thread, or a new one).
  const [openThread, setOpenThread] = useState<{ blockId: string; threadId: string | null } | null>(null);
  // A thread to open inside the Comments panel (on the whole note or a deleted block).
  const [focusThreadId, setFocusThreadId] = useState<string | null>(null);
  // Opening comments switches the page sidebar to its Comments tab (showing the sidebar first if it's hidden).
  const [sidebarRequest, setSidebarRequest] = useState<{ tab: DocSidebarTab; at: number } | null>(null);
  const showCommentsTab = useCallback(
    (threadId: string | null) => {
      setFocusThreadId(threadId);
      // The iPhone app has no page sidebar: the comments open in the tools sheet.
      if (isIphoneApp()) {
        setInspectorTab("comments");
        setInspectorOpen(true);
        return;
      }
      // The left sidebar may be showing folders: switch it back to the page's own (which opens it too).
      if (sidebarModeRef.current.mode === "folders") sidebarModeRef.current.set("document");
      else if (!sidebarOpenRef.current) toggleSidebarRef.current();
      setSidebarRequest({ tab: "comments", at: Date.now() });
    },
    [setInspectorTab, setInspectorOpen],
  );
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  // Coming back to the note's tab shows it where it was left (scroll, caret, keyboard): its page went meanwhile.
  useNoteViewState(documentId, scrollEl, editor, reconciled || cacheLoaded);
  const [shareOpen, setShareOpen] = useState(false);
  const shareButton = useRef<HTMLButtonElement>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  // Local mode: the version a "Changed on another device" notice opened history at.
  const [historyVersion, setHistoryVersion] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [vaultMoveOpen, setVaultMoveOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const canCopy = useCanCopyElsewhere();
  const [exportOpen, setExportOpen] = useState(false);
  // Its dialogs are drawn once each first opens (useOpenedOnce): not mounted closed with every note, nor drawn
  // again with each save.
  const shareDrawn = useOpenedOnce(shareOpen);
  const deleteDrawn = useOpenedOnce(deleteOpen);
  const moveDrawn = useOpenedOnce(moveOpen);
  const exportDrawn = useOpenedOnce(exportOpen);
  // The note shown as slides: its blocks when presenting started (null when not presenting).
  const [presenting, setPresenting] = useState<WireBlock[] | null>(null);
  // The find & replace bar: open with or without the replace row; `key` bumps on every ⌘F to refocus it.
  const [findBar, setFindBar] = useState<{ replace: boolean; key: number } | null>(null);
  const noteRef = useRef<HTMLDivElement>(null);
  const notes = useNoteActions();
  const inspectorRef = useRef<HTMLDivElement>(null);
  // Below 1200px the inspector folds into an icon rail on the note, and opens as a floating panel.
  const dockButtons = useRef<Partial<Record<InspectorTab, HTMLButtonElement | null>>>({});
  const recordView = useMutation(api.documents.recordView);
  const createSnapshot = useMutation(api.documents.createSnapshot);
  const heartbeat = useMutation(api.presence.heartbeat);
  const leave = useMutation(api.presence.leave);
  const sessionId = useMemo(() => Math.random().toString(36).slice(2), []);

  // Only what this view shows of the sync state, so a change elsewhere in the account doesn't re-render the note.
  // A queued create never changes, but a flush hands back a copy of it: the same op id is the same create.
  const pendingCreateOp = useEngineSelector(
    engine,
    (s) => s.pending.find((op) => op.kind === "document.create" && op.document.id === documentId) ?? s.inflight.find((op) => op.kind === "document.create" && op.document.id === documentId),
    (a, b) => a?.opId === b?.opId,
  );
  // Remember a page created on this device until the server has it, so the view never flashes "unavailable".
  const localCreate = useRef<typeof pendingCreateOp>(undefined);
  if (pendingCreateOp) localCreate.current = pendingCreateOp;
  if (meta) localCreate.current = undefined;
  const pendingCreate = pendingCreateOp ?? localCreate.current;

  // The note as this device holds it (the device copy, docs/NATIVE_APP_PLAN.md §11, or the last time it was
  // open): shown at once and reconciled when the server's answer arrives. With nothing on the device, the view
  // waits for the server as before (offline: shows that there's nothing).
  const [copied, setCopied] = useState<unknown>(null);
  useEffect(() => {
    if (!engine || server !== undefined || cacheLoaded) return;
    let live = true;
    let t: ReturnType<typeof setTimeout> | null = null;
    const started = Date.now();
    void (async () => {
      const db = await localDb(profile.id);
      const [cached, row] = await Promise.all([db.get("blocks", documentId).catch(() => undefined), db.get("documents", documentId).catch(() => undefined)]);
      if (!live) return;
      if (row?.summary) setCopied(row.summary);
      if (cached) {
        if (!engine.documentBlocks(documentId).length) engine.reconcileDocument(documentId, cached.blocks, { saved: true });
        setCacheLoaded(true);
        return;
      }
      t = setTimeout(() => live && setCacheLoaded(true), Math.max(0, (online ? 1500 : 0) - (Date.now() - started)));
    })();
    return () => {
      live = false;
      if (t) clearTimeout(t);
    };
  }, [engine, server, cacheLoaded, profile.id, documentId, online]);

  // Server → engine → editor. Local keystrokes are flushed into the durable queue first so a remote
  // update can never overwrite unsent typing (the server decides conflicts on base revisions).
  // A result whose page counters and block revisions are all unchanged (the query re-ran for something
  // else) has nothing new for the engine. Block revisions count too: renaming a linked page relabels
  // blocks here without touching this page's own counters.
  const reconciledAt = useRef<{ engine: unknown; at: string } | null>(null);
  const cacheWrite = useRef<{ timer: ReturnType<typeof setTimeout>; run: () => void } | null>(null);
  useEffect(() => {
    if (!engine || !server) return;
    let revisions = 0;
    let sealed = false;
    for (const b of server.blocks) {
      revisions += b.revision ?? 0;
      // (An encrypted note's lines, opened once it's unlocked, have the revisions they had.)
      if ((b.type as string) === "sealed") sealed = true;
    }
    // (`head` rises with every block change, deleted blocks included: a line cut and pasted elsewhere, both at
    // revision 1, leaves the count and the sum of revisions as they were, and that change was skipped.)
    const at = `${server.revision}:${server.contentSeq}:${server.head}:${server.blocks.length}:${revisions}:${sealed}`;
    if (reconciledAt.current?.engine === engine && reconciledAt.current.at === at) return;
    reconciledAt.current = { engine, at };
    editorRef.current?.flush();
    engine.reconcileDocument(documentId, server.blocks);
    editorRef.current?.applyFromEngine();
    setReconciled(true);
    // The offline copy is the whole note: written once typing (and its echoes) settles, not per save.
    const blocks = server.blocks;
    const head = server.head;
    const accountKey = profile.id;
    const run = () => {
      cacheWrite.current = null;
      // An end-to-end encrypted note is never written here readable: its space's replica keeps it, sealed.
      if (isSealedDocument(documentId)) return;
      void (async () => {
        const db = await localDb(accountKey);
        const prev = await db.get("blocks", documentId);
        // `head` (live blocks only) may trail the device copy's; the higher one stays, as does who wrote it.
        await db.put("blocks", { ...prev, documentId, blocks, cachedAt: Date.now(), head: Math.max(head, prev?.head ?? 0), by: prev?.by ?? "view" });
      })();
    };
    if (cacheWrite.current) clearTimeout(cacheWrite.current.timer);
    cacheWrite.current = { timer: setTimeout(run, 2000), run };
  }, [engine, server, documentId, profile.id]);
  // Leaving the note writes the copy still waiting.
  useEffect(
    () => () => {
      const pending = cacheWrite.current;
      if (!pending) return;
      clearTimeout(pending.timer);
      pending.run();
    },
    [],
  );

  // Opening the note is seeing it (Changes); "Since you were away" is asked for once that's recorded, so it
  // compares with the visit before this one.
  const [viewRecorded, setViewRecorded] = useState(false);
  useEffect(() => {
    if (meta) void recordView({ documentId }).then(() => setViewRecorded(true), () => undefined);
  }, [meta?.document.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Presence heartbeat with the focused block (never leaves the authorization boundary: server-checked).
  // The block the caret is in is kept in a ref, never in state: as state it drew the whole note page again
  // (this component, the editor's menus, every panel) each time the caret entered another line, on every Enter
  // and arrow key, only to restart the timer below.
  const focusedRef = useRef<string | null>(null);
  const sentFocus = useRef<string | null | undefined>(undefined);
  const beat = () => {
    sentFocus.current = focusedRef.current;
    void heartbeat({ documentId, sessionId, focusedBlockId: focusedRef.current }).catch(() => undefined);
  };
  const beatRef = useRef(beat);
  beatRef.current = beat;
  const presenceOn = useRef(false);
  presenceOn.current = Boolean(meta && online && caps.presence);
  const beatLater = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Moving through the note tells others where the caret is once it rests, not at every block it passes.
  const onFocusBlock = useCallback((id: string | null) => {
    if (id === focusedRef.current) return;
    focusedRef.current = id;
    if (beatLater.current) clearTimeout(beatLater.current);
    beatLater.current = null;
    if (!presenceOn.current || id === sentFocus.current) return;
    beatLater.current = setTimeout(() => {
      beatLater.current = null;
      if (presenceOn.current) beatRef.current();
    }, 1500);
  }, []);
  useEffect(
    () => () => {
      if (beatLater.current) clearTimeout(beatLater.current);
    },
    [],
  );
  useEffect(() => {
    if (!meta || !online || !caps.presence) return;
    beat();
    const id = setInterval(beat, 20_000);
    return () => clearInterval(id);
  }, [meta?.document.id, online]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => void (caps.presence ? leave({ documentId, sessionId }).catch(() => undefined) : undefined), []); // eslint-disable-line react-hooks/exhaustive-deps
  const presenceNow = Math.floor(Date.now() / 15_000) * 15_000;
  const livePresence = useQuery(api.presence.list, meta && caps.presence ? { documentId, now: presenceNow } : "skip");
  // Every 15 seconds `now` moves on and the query starts again from nothing: keep showing the last answer
  // meanwhile, so presence doesn't blink off and on.
  const lastPresence = useRef(livePresence);
  if (livePresence !== undefined) lastPresence.current = livePresence;
  const presence = meta ? (livePresence ?? lastPresence.current) : undefined;
  // With someone else in the note, block edits go out within a moment so they see the typing.
  const company = (presence?.length ?? 0) > 0;
  useEffect(() => {
    if (!engine) return;
    engine.setShared(documentId, company);
    return () => engine.setShared(documentId, false);
  }, [engine, documentId, company]);

  // Idle and close snapshots: meaningful versions, never one per keystroke.
  const lastEditAt = useRef<number | null>(null);
  useIdleSnapshot(engine, documentId, Boolean(meta && meta.access !== "read" && meta.access !== "comment"), meta, createSnapshot, lastEditAt);
  useEffect(() => {
    const onHide = () => {
      if (lastEditAt.current && document.visibilityState === "hidden") void createSnapshot({ documentId, reason: "close" }).catch(() => undefined);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [createSnapshot, documentId]);

  // Leaving the page inside the app (another page, Home…) also saves a "close" version, after the
  // page's queued edits have reached the server, so the version includes them. Then the note counts as seen
  // as it is (Changes): what others change from here on is new.
  const canSnapshot = Boolean(meta && meta.access !== "read" && meta.access !== "comment");
  const canSnapshotRef = useRef(canSnapshot);
  canSnapshotRef.current = canSnapshot;
  const markSeen = useMutation(api.changes.markSeen);
  const seenOnServer = useRef(false);
  if (meta) seenOnServer.current = true;
  const hasChanges = caps.changes;
  useEffect(() => {
    return () => {
      const edited = Boolean(lastEditAt.current && canSnapshotRef.current);
      lastEditAt.current = null;
      if (!edited && !seenOnServer.current) return;
      const seen = () => void (hasChanges ? markSeen({ documentIds: [documentId], leaving: true }).catch(() => undefined) : undefined);
      const snap = () => {
        if (!edited) return seen();
        void createSnapshot({ documentId, reason: "close" }).then(seen, seen);
      };
      // Let the editor flush its last keystrokes into the queue first (its cleanup may run after ours).
      setTimeout(() => {
        if (!engine || !engine.hasLocalWork(documentId)) return snap();
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          unsubscribe();
          clearTimeout(timer);
          snap();
        };
        const unsubscribe = engine.subscribe(() => {
          if (!engine.hasLocalWork(documentId)) finish();
        });
        const timer = setTimeout(finish, 30_000);
      }, 0);
    };
  }, [documentId, engine, createSnapshot, markSeen, hasChanges]);

  const threads = useCommentThreads(documentId, meta === null);
  const openBlockThread = useCallback((blockId: string, threadId: string | null = null) => setOpenThread({ blockId, threadId }), []);
  // The note's conflicted blocks, kept as the same array while they don't change, so the editor's
  // decorations aren't re-sent on every render of this view.
  const conflictBlockIds = useEngineSelector(engine, (s) => s.conflicts.filter((c) => c.documentId === documentId).map((c) => c.blockId), sameItems);
  // "Show editors": who last changed each block, in their colour (people who can edit the page only, like
  // version history).
  const canEditPage = meta?.access === "write" || meta?.access === "manage";
  const [showEditors, setShowEditors] = useState(false);
  const blockAuthors = useQuery(api.documents.blockAuthors, showEditors && canEditPage ? { documentId } : "skip");
  const authorMarks = useMemo(() => {
    if (!blockAuthors) return undefined;
    const marks = new Map<string, { color: string; label: string }>();
    for (const [blockId, key, at] of blockAuthors.authors) {
      const who = blockAuthors.people[key];
      marks.set(blockId, { color: who?.color ?? "ink-muted", label: `${who?.name ?? "Someone"} · ${formatRelative(at)}` });
    }
    return marks;
  }, [blockAuthors]);
  // "Since you were away": who else changed the note between the last visit and this one; "Show changes" marks
  // those lines the way "Show editors" does, washed in each one's colour.
  const away = useQuery(api.changes.away, meta && viewRecorded && caps.changes ? { documentId } : "skip");
  const dismissAway = useMutation(api.changes.dismissAway);
  const [awayShown, setAwayShown] = useState(false);
  const [awayDismissed, setAwayDismissed] = useState(false);
  const awayNow = away && !awayDismissed ? away : null;
  const changeMarks = useMemo(() => (awayNow && awayShown ? awayMarks(awayNow) : undefined), [awayNow, awayShown]);
  const decorations: DecorationInputs = useMemo(
    () => ({
      presence: (presence ?? []).filter((p) => p.focusedBlockId).map((p) => ({ blockId: p.focusedBlockId!, color: p.color, name: p.name })),
      commentBlocks: new Set((threads?.threads ?? []).filter((t) => t.status === "open" && t.blockId).map((t) => t.blockId!)),
      selectedBlocks: new Set<string>(),
      conflictBlocks: new Set(conflictBlockIds),
      commentSummaries: new Map((threads?.blocks ?? []).map((b) => [b.blockId, { count: b.comments, lastActivityAt: b.lastActivityAt, unread: b.unread, authors: b.authors }])),
      onOpenComments: openBlockThread,
      authors: changeMarks ?? authorMarks,
    }),
    [presence, threads, conflictBlockIds, openBlockThread, authorMarks, changeMarks],
  );

  // Deep links: a block (#block-<id>) or a comment thread (#comment-<thread id>). Also re-run when a
  // notification for this note is opened while it's already showing (it dispatches "hashchange").
  const [hashTick, setHashTick] = useState(0);
  useEffect(() => {
    const onHash = () => setHashTick((n) => n + 1);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const handledHash = useRef<string | null>(null);

  // An iPhone Duo folding or unfolding makes this page again in the other layout (Shell.tsx): the old page keeps
  // its place as it goes (lib/app/noteCarry.ts), and the new one takes it back (scroll, caret, keyboard) as soon as
  // its content is in, before that shows.
  const noteLayout = iphone ? "phone" : "tablet";
  const scrollElRef = useRef<HTMLDivElement | null>(null);
  scrollElRef.current = scrollEl;
  const carry = useRef<NoteCarry | null>(null);
  const applyCarry = useCallback(() => {
    const c = carry.current;
    const ed = editorRef.current?.editor;
    const el = scrollElRef.current;
    if (!c || !ed || ed.isDestroyed || !el || !ed.view.dom.isConnected || !el.contains(ed.view.dom)) return false;
    carry.current = null;
    const scrollTop = applyNoteCarry(c, ed, el);
    // The tab's own memory of the place (useNoteViewState) gives back the same, not the old layout's scrollTop.
    saveNoteView(documentId, { scrollTop: Math.round(scrollTop), anchor: c.from, head: c.to, focused: c.focused, at: Date.now() });
    return true;
  }, [documentId]);
  useLayoutEffect(() => {
    const c = takeNoteCarry(documentId, noteLayout);
    carry.current = c;
    if (!c) return;
    // A deep link in the address was followed already: not again over the place being given back.
    handledHash.current = `${documentId}${window.location.hash}:${hashTick}`;
    if (applyCarry()) return;
    // The editor makes its page after this one draws: each frame looks for it, so the place is back before it shows.
    const until = Date.now() + 2 * CARRY_MS;
    let frame = 0;
    const look = () => {
      if (applyCarry() || !carry.current) return;
      if (Date.now() > until) {
        carry.current = null;
        return;
      }
      frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
    // (Only as the page is made, or shows another note.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId]);
  useLayoutEffect(() => {
    if (editor) applyCarry();
  }, [editor, applyCarry]);
  useLayoutEffect(() => {
    if (!editor || !scrollEl) return;
    let blurredAt = 0;
    const onBlur = () => {
      blurredAt = Date.now();
    };
    editor.on("blur", onBlur);
    return () => {
      editor.off("blur", onBlur);
      keepNoteCarry(documentId, noteLayout, editor, scrollEl, blurredAt);
    };
  }, [documentId, noteLayout, editor, scrollEl]);
  useEffect(() => {
    if (!editor) return;
    const hash = window.location.hash;
    const key = `${documentId}${hash}:${hashTick}`;
    if (!hash || handledHash.current === key) return;
    const block = /^#block-(.+)$/.exec(hash);
    if (block) {
      handledHash.current = key;
      setTimeout(() => editorRef.current?.focusBlock(block[1]!), 150);
      return;
    }
    const comment = /^#comment-(.+)$/.exec(hash);
    if (!comment || !threads) return;
    handledHash.current = key;
    const t = threads.threads.find((x) => x.id === comment[1]);
    if (!t) return;
    if (t.blockId && t.blockExists) {
      // The thread scrolls itself (and its block) into view once the block is on screen.
      setOpenThread({ blockId: t.blockId, threadId: t.id });
    } else showCommentsTab(t.id);
  }, [editor, threads, hashTick, documentId, showCommentsTab]);

  // A folder inside other folders shows the folders above it in the breadcrumb too (the nearest two, after
  // "…" when there are more). Read from the note's own scope (it may be open from another context).
  // A move still waiting to be sent (offline) shows where the note is going, and folder names as they'll be.
  // (Each read on its own from the outbox: the note's saves come and go there, and needn't draw the page again.)
  const movedTo = useOutboxSelect(outbox, useCallback((entries) => pendingNoteFolders(entries).get(documentId), [documentId]));
  // A collection row added on this device and not sent yet: its page opens here (empty, like a new note), and
  // what's typed in it waits for the row to reach the server (the engine holds it; see Outbox.holds).
  const noMeta = !meta;
  const waitingRow = useOutboxSelect(outbox, useCallback((entries) => (noMeta ? waitingRowPage(entries, documentId) : undefined), [noMeta, documentId]), sameJson);
  // A note made on this device (in a folder) names that folder at once, not Drafts until the server answers.
  const created = pendingCreate?.kind === "document.create" ? pendingCreate.document : undefined;
  const createdIn = created ? (created.folderId ?? null) : undefined;
  const org = useFolderTree((meta?.folder || movedTo) && meta?.isMember ? documentScope(meta.document) : !meta && createdIn ? (created?.scope ?? (scopeKey === "personal" ? { kind: "personal" } : { kind: "workspace", workspaceId: scopeKey })) : "skip");
  const knownFolderId = noteFolderIdOf({ movedTo, meta, createdIn });
  const folderId = knownFolderId ?? null;
  const folderName = folderId ? (org?.folders.find((f) => f.id === folderId)?.name ?? (meta?.folder?.id === folderId ? meta.folder.name : undefined)) : undefined;
  const folder = folderId ? { id: folderId, name: folderName ?? "Folder" } : null;
  // Nothing says where it is yet (still loading, or its folder's name isn't here yet): no place is shown
  // rather than a guess like "Drafts" (QA audit F13).
  const placeKnown = knownFolderId !== undefined && (!folderId || folderName !== undefined);
  const folderAbove = folder && org ? folderAncestors(org.folders, folder.id) : [];
  const shownAbove = folderAbove.slice(-2);

  const summary = meta?.document ?? null;
  // What the note looks like (title, cover, style) before the server answers: its row in the device copy.
  const look = summary ?? (copied as typeof summary);
  // The latest title given on this device that the server doesn't have yet (a note named offline).
  const queuedTitle = useEngineSelector(engine, (s) => queuedLocalTitle(s, documentId));
  const localTitle = queuedTitle ?? (pendingCreate && pendingCreate.kind === "document.create" ? pendingCreate.document.title : (waitingRow?.title ?? ""));
  const style: DocumentStyle = look?.style ?? DEFAULT_DOCUMENT_STYLE;
  useDocTab(
    documentId,
    queuedTitle || look?.title || localTitle || "",
    meta === undefined ? (pendingCreate?.kind === "document.create" && !pendingCreate.document.parentDocumentId ? null : undefined) : meta?.breadcrumbs[0] ? { id: meta.breadcrumbs[0].id, title: meta.breadcrumbs[0].title || "Untitled" } : null,
  );
  // Page and text colours: the chosen ones, or on Auto, taken from the note's artwork.
  // A note style can be the person's own image: its signed URL comes from the server, and its page and
  // text colours are picked from it.
  const { url: coverImageUrl, palette: coverPalette } = useCoverImage(look?.cover);
  // The note theme (redrawn when an admin changes it) also sets the typefaces behind its font types.
  useThemesVersion();
  const themeFonts = themeFontVars(coverArtOf(look?.cover ?? DEFAULT_COVER)?.fonts);
  const sheetAttrs = sheetProps(style, look?.cover ?? DEFAULT_COVER, coverPalette);
  const blurredBackdrop = style.blur ? pageBackdrop(style, look?.cover ?? DEFAULT_COVER, coverImageUrl) : undefined;
  // The note's style lights the glass chrome around it (a small image: it's heavily blurred anyway).
  const { setAmbient } = useShell();
  const ambientCover = look?.cover ?? DEFAULT_COVER;
  const ambientArt = coverArtOf(ambientCover);
  const ambient = ambientArt
    ? `url(${coverArtThumbUrl(ambientArt.id)}) center / cover no-repeat`
    : ambientCover.kind === "image"
      ? (coverImageUrl ? `url(${JSON.stringify(coverImageUrl)}) center / cover no-repeat` : null)
      : (pageBackdrop(style, ambientCover, coverImageUrl) ?? null);
  // How dark the art reads: the style's own tone, or for a person's image, the one picked from it.
  const ambientTone = ambientArt ? ambientArt.tone : ambientCover.kind === "image" ? (coverPalette?.tone ?? null) : null;
  useEffect(() => {
    setAmbient(ambient, ambientTone);
  }, [ambient, ambientTone, setAmbient]);
  useEffect(() => () => setAmbient(null), [setAmbient]);
  const readOnly = Boolean(meta && (meta.access === "read" || meta.access === "comment" || meta.inTrash)) || Boolean(settings?.readOnly && !profile.platformRole);

  // Move focus from the title into the body synchronously (Tiptap's focus() waits a frame, and keystrokes
  // typed in between would land in the title). If the editor isn't mounted yet, focus it when it is.
  const wantsBodyFocus = useRef(false);
  const everReady = useRef(false);
  const focusEditorStart = useCallback(() => {
    if (!editor) {
      wantsBodyFocus.current = true;
      return;
    }
    editor.view.focus();
    editor.commands.setTextSelection(1);
  }, [editor]);
  useEffect(() => {
    if (editor && wantsBodyFocus.current) {
      wantsBodyFocus.current = false;
      editor.view.focus();
      editor.commands.setTextSelection(1);
    }
  }, [editor]);

  // The page tools open as a floating panel above the bottom dock: focus moves into it when it opens,
  // Escape closes it and returns focus to the dock button that opened it.
  const wasOpen = useRef(inspectorOpen);
  const inspectorOpener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const onDown = () => {
      lastPointerDown = Date.now();
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, []);
  useEffect(() => {
    const opened = inspectorOpen && !wasOpen.current;
    wasOpen.current = inspectorOpen;
    if (opened && document.activeElement instanceof HTMLElement) inspectorOpener.current = document.activeElement;
    if (!opened) return;
    // Opened with the mouse (the dock keeps the caret in the note): focus stays where the person is
    // writing, so the panel's buttons act on the text and typing carries on. From the keyboard, it moves in.
    if (Date.now() - lastPointerDown < 600 && document.activeElement?.closest(".fb-editor")) return;
    const id = requestAnimationFrame(() => {
      const aside = inspectorRef.current;
      if (aside && !aside.contains(document.activeElement)) (aside.querySelector<HTMLElement>("[data-autofocus]") ?? aside.querySelector<HTMLElement>('[role="tab"][aria-selected="true"], button, input, select'))?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [inspectorOpen]);
  // The tools floating over the note (a narrow window) stay above the on-screen keyboard as it moves (PageDock).
  const inspectorFloats = inspectorOpen && drawerMode && !iphone;
  useEffect(() => {
    const el = inspectorRef.current;
    return inspectorFloats && el ? rideKeyboard(el) : undefined;
  }, [inspectorFloats]);
  const closeInspector = useCallback(() => {
    setInspectorOpen(false);
    // Focus that was in the panel goes back to whatever had focus when it opened (the editor after a click,
    // the dock button from the keyboard), or the dock button for this tab. Focus that is somewhere else stays:
    // a click on the dock keeps the caret in the title or the note, and moving it to the dock button sent the
    // next Enter to that button, which opened Foli AI again and the typing went into its box.
    requestAnimationFrame(() => {
      const now = document.activeElement;
      if (now && now !== document.body && !inspectorRef.current?.contains(now)) return;
      const opener = inspectorOpener.current;
      (opener?.isConnected && opener !== document.body && !inspectorRef.current?.contains(opener) ? opener : (dockButtons.current[inspectorTab] ?? dockButtons.current.format))?.focus();
    });
  }, [setInspectorOpen, inspectorTab]);

  // AI on a note lives in its right sidebar (the "AI" tool), about this note. A selection rewrite from the
  // editor's toolbar, "ask AI to write" from the slash menu and ⌘J open it.
  const [aiRun, setAiRun] = useState<(AiRunDetail & { id: number }) | null>(null);
  // AI follows the note's own scope (your Personal: your Personal plan; a team: its workspace plan).
  const aiOn = useAiEnabled(meta?.document);
  // Search in files: the text in this note's PDFs, images and handwriting, found on this device (or by Foli AI when asked).
  const readImages = useFileText({ documentId, engine, canEdit: Boolean(meta && !meta.inTrash && canEditPage && !readOnly), aiOn });
  // The editor's AI (slash commands, ⌘J, the selection toolbar) follows this note too, and a page it writes
  // into an empty note can name it.
  const noteDoc = meta?.document;
  const noteAi = useMemo<NoteAi>(
    () => ({ home: noteDoc ?? null, title: noteDoc?.title ?? "", setTitle: (title) => engine?.updateDocument(documentId, { title }, noteDoc?.revision ?? null) }),
    [noteDoc, engine, documentId],
  );
  // AI in a note is always about this note: its tools open in the sidebar.
  const openAi = useCallback(() => {
    setInspectorTab("ai");
    setInspectorOpen(true);
    // (A composer already on screen, as it is by default, takes the keyboard now that it was asked for.)
    requestAnimationFrame(() => window.dispatchEvent(new Event(AI_FOCUS_EVENT)));
  }, [setInspectorTab, setInspectorOpen]);
  // A tab chosen in the panel is asked for too.
  const pickInspectorTab = useCallback(
    (t: InspectorTab) => {
      panelAsked.current = true;
      toolPicked = true;
      noteAiAsked();
      setInspectorTab(t);
    },
    [setInspectorTab],
  );
  // AI turned off while its tool is open: Insert instead (the default without Foli AI).
  useEffect(() => {
    if (!aiOn && inspectorTab === "ai") setInspectorTab("insert");
  }, [aiOn, inspectorTab, setInspectorTab]);
  // Every note opens on Foli AI, or on Insert where Foli AI is off, unless the person picked the tool that's open
  // (it stays from note to note). Decided before the note first draws, from where the person is, so the panel
  // never shows one tool and switches to another a moment later (a click in between went the wrong way: it closed
  // the panel it meant to open, or opened the one it meant to close). Once the note's details are in, its own
  // answer (a note from a workspace without Foli AI) corrects that guess. Foli DNA's `?panel=related` keeps Related.
  const defaultedFor = useRef<{ id: string; tab: InspectorTab; settled: boolean } | null>(null);
  const keepsTool = () => wantsRelated || panelAsked.current || (toolPicked && inspectorWanted);
  useLayoutEffect(() => {
    if (defaultedFor.current?.id === documentId) return;
    const tab: InspectorTab = aiOn ? "ai" : "insert";
    defaultedFor.current = { id: documentId, tab, settled: Boolean(meta) };
    if (!keepsTool()) setInspectorTab(tab);
    // (Only as the note opens: the rest is below.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId]);
  useEffect(() => {
    const d = defaultedFor.current;
    if (!meta || !d || d.id !== documentId || d.settled) return;
    d.settled = true;
    const tab: InspectorTab = aiOn ? "ai" : "insert";
    // (A tool picked while the note's details were still loading stays.)
    if (tab === d.tab || keepsTool()) return;
    setInspectorTab(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta, documentId, aiOn, setInspectorTab]);
  useEffect(() => {
    if (!aiOn) return;
    setNoteAi(() => openAi());
    return () => setNoteAi(null);
  }, [aiOn, setNoteAi, openAi]);
  useEffect(() => {
    if (!aiOn) return;
    const onRun = (e: Event) => {
      if (!primaryRef.current) return;
      const detail = (e as CustomEvent<AiRunDetail>).detail;
      // (On the Mac a note on its own has the app's Foli AI panel, which takes the request itself.)
      if (detail.fix && macNativeFrame && !joinedRef.current && !floating) leaveNoteAiFix(detail.fix);
      else setAiRun({ ...detail, id: Date.now() });
      openAi();
    };
    const onOpen = () => {
      if (primaryRef.current) openAi();
    };
    window.addEventListener(AI_RUN_EVENT, onRun);
    window.addEventListener(AI_OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener(AI_RUN_EVENT, onRun);
      window.removeEventListener(AI_OPEN_EVENT, onOpen);
    };
  }, [openAi, aiOn]);

  // ⌘F (Ctrl+F on Windows and Linux) opens Find in the page's sidebar, or the find bar when the sidebar
  // shows folders; ⌘⌥F finds and replaces. While focus is in the note, its sidebar, or nowhere in
  // particular; anywhere else the browser's own find still works.
  const openFind = useCallback((replace: boolean) => setFindBar((f) => ({ replace, key: (f?.key ?? 0) + 1 })), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.code !== "KeyF" || !editor || !primaryRef.current) return;
      const active = document.activeElement;
      if (active && active !== document.body && !noteRef.current?.contains(active) && !sidebarSlot?.contains(active)) return;
      e.preventDefault();
      if (!e.altKey && sidebarSlot && !drawerMode) {
        if (!sidebarOpen) toggleSidebar();
        setSidebarRequest({ tab: "find", at: Date.now() });
        requestAnimationFrame(() => window.dispatchEvent(new Event("folevi:focus-find")));
        return;
      }
      openFind(e.altKey);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editor, openFind, sidebarSlot, sidebarOpen, toggleSidebar, drawerMode]);

  // A block: its thread floats under it. Otherwise the Comments panel (every thread in the note).
  const openComments = useCallback(
    (blockId?: string) => {
      if (blockId) {
        openBlockThread(blockId);
        return;
      }
      showCommentsTab(null);
    },
    [showCommentsTab, openBlockThread],
  );
  const closeThread = useCallback(() => setOpenThread(null), []);
  // Page breaks cut the sheet so the note's background shows between pages.
  const [sheetEl, setSheetEl] = useState<HTMLElement | null>(null);
  usePageBreakMask(sheetEl);
  // A resolved thread has no comment line under its block: while it's open, its block is highlighted instead.
  const highlightId =
    openThread?.threadId && threads?.threads.some((t) => t.id === openThread.threadId && t.status === "resolved") ? openThread.blockId : null;
  useEffect(() => {
    if (editor && !editor.isDestroyed) setBlockHighlight(editor.view, highlightId);
  }, [editor, highlightId]);

  // ⌘⌥M: comment on the block with the caret (or open the Comments panel). On a page still on its way to the
  // server (just created here) the comments aren't loaded yet: the line's thread opens as they arrive.
  const mayComment = caps.comments && (threads ? threads.canComment : !readOnly);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || !e.altKey || e.shiftKey || e.code !== "KeyM" || !primaryRef.current) return;
      e.preventDefault();
      const $from = editor?.state.selection.$from;
      const inEditor = Boolean(editor && editor.view.dom.contains(document.activeElement));
      const blockId = inEditor && $from && $from.depth >= 1 ? ($from.node(1).attrs.id as string | null) : null;
      if (blockId && mayComment) openBlockThread(blockId);
      else openComments();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editor, mayComment, openBlockThread, openComments]);

  // ⌘⌥P (Ctrl+Alt+P elsewhere): present the note as slides.
  const present = useCallback(() => {
    if (engine) setPresenting(engine.documentBlocks(documentId));
  }, [engine, documentId]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || !e.altKey || e.shiftKey || e.code !== "KeyP" || e.repeat || !primaryRef.current) return;
      e.preventDefault();
      present();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [present]);

  const noteNotify = useNoteNotifyItems(documentId, Boolean(meta) && caps.notifications);
  // Move…: top-level notes of the current context (Personal or a workspace) can be filed in a folder (nested
  // pages follow their parent page); managers can nest a page under another one.
  const canFile = Boolean(meta && !readOnly && inCurrentScope(meta.document, meta.isMember, scopeKey) && !meta.document.parentDocumentId && meta.document.kind !== "template" && (meta.access === "write" || meta.access === "manage"));
  const canNest = Boolean(meta && !readOnly && (meta.access === "write" || meta.access === "manage"));
  // The note's flashcards in the review queue: "Review 12 cards in this note".
  const reviewWindow = useReviewWindow(5 * 60_000);
  // "Move to the Vault…" for a note of this place that its editor can manage, where there's a Vault (its flag on).
  const vaultHere = useQuery(api.vault.get, caps.sharing && meta && !meta.inTrash && meta.document.kind !== "template" && inCurrentScope(meta.document, meta.isMember, scopeKey) ? { scope: documentScope(meta.document) } : "skip");
  const studyCards = useQuery(api.study.summary, meta && !meta.inTrash ? { documentId, ...reviewWindow } : "skip");
  const docActions = useDocumentActions({
    documentId,
    reviewCards: studyCards?.total ? studyCards.due + studyCards.new : undefined,
    starred: meta?.document.starred ?? false,
    archived: Boolean(meta?.document.archivedAt),
    inTrash: meta?.inTrash ?? false,
    kind: meta?.document.kind ?? "document",
    canManage: meta?.access === "manage" || meta?.access === "write",
    onHistory: canEditPage ? () => setHistoryOpen(true) : undefined,
    onToggleEditors: canEditPage ? () => setShowEditors((on) => !on) : undefined,
    showingEditors: showEditors,
    // The page sidebar has a Comments tab; without it (folders in the sidebar, phones) the menu opens comments.
    onComments: sidebarSlot ? undefined : () => showCommentsTab(null),
    onInfo: () => {
      setInspectorTab("info");
      setInspectorOpen(true);
    },
    onRelated: !canRelate ? undefined : () => {
      setInspectorTab("related");
      setInspectorOpen(true);
    },
    onDelete: () => setDeleteOpen(true),
    onMove: () => setMoveOpen(true),
    onMoveToVault: vaultHere && (meta?.access === "manage" || meta?.access === "write") ? () => setVaultMoveOpen(true) : undefined,
    // A copy in Personal or a workspace (your own places; a page shared with you can be copied into them too).
    onCopyTo: caps.copyTo && meta && !meta.inTrash && (canCopy || !meta.isMember) ? () => setCopyOpen(true) : undefined,
    onFind: editor ? () => openFind(!readOnly) : undefined,
    onExport: () => setExportOpen(true),
    onPresent: present,
    canMove: canFile || canNest,
    readImages,
  });
  // Plus following or muting this note's comment notifications.
  // End-to-end encryption: "Always fully encrypted" for a note of yours (docs/E2EE_DESIGN.md §10.8; nothing for Standard accounts).
  const lockItem = useLockMenuItem(meta?.isMember && inCurrentScope(meta.document, meta.isMember, scopeKey) ? { kind: "document", id: documentId, name: summary?.title ?? "", locked: (meta.document as { locked?: boolean }).locked } : null);
  // The "…" menu, grouped into submenus (noteMenu.tsx); Info → Actions and the Mac's menu bar take every item in one list.
  // (Always fully encrypted, a setting that's on or off, shows its check at the end of its row.)
  const actions = noteMenuEntries({ ...docActions, settings: [...noteNotify, ...(lockItem ? [{ ...lockItem, checkAt: "end" as const }] : [])] });
  const flatActions = flattenMenu(actions);
  // Folevi for Mac: the menu bar's Note menu does what these do.
  useMacNoteCommands(flatActions);
  // Someone else's page (shared with them, on its own or through a folder) isn't in their folders or Drafts:
  // it's under Shared with Me.
  const guestHere = meta !== undefined && meta !== null && !meta.isMember;
  const trail: Crumb[] = !placeKnown && !guestHere ? [] : [
    ...(guestHere ? [] : folderAbove.map((f) => ({ href: `/folders/${f.id}`, label: f.name }))),
    guestHere ? { href: "/shared", label: "Shared with Me" } : folder ? { href: `/folders/${folder.id}`, label: folder.name } : { href: "/drafts", label: "Drafts" },
    ...(meta?.breadcrumbs ?? []).map((b) => ({ href: `/d/${b.id}`, label: b.title || "Untitled", icon: null })),
  ];
  // Native chrome mode (the native apps): the note takes the native toolbar's and menus' commands (lib/engine).
  const duplicateNote = useDuplicateNote();
  const restoreFromTrash = useMutation(api.documents.restoreFromTrash);
  const restoreToast = useToast();
  const restoreNote = () =>
    void restoreFromTrash({ documentId }).then(
      () => restoreToast.show("Restored"),
      (e) => restoreToast.show(errorMessage(e), { tone: "error" }),
    );
  useNativeNote({
    documentId,
    primary,
    editor,
    readOnly,
    title: summary?.title || localTitle || "",
    ready: reconciled || cacheLoaded,
    panel: inspectorOpen ? inspectorTab : null,
    openPanel: (t) => {
      if (t === "comments") setFocusThreadId(null);
      setInspectorTab(t);
      setInspectorOpen(true);
    },
    closePanel: () => setInspectorOpen(false),
    menu: {
      share: meta && caps.sharing ? () => setShareOpen(true) : undefined,
      move: canFile || canNest ? () => setMoveOpen(true) : undefined,
      // The copy opens as its own note: native is asked to show it (navigate.request).
      duplicate: meta && !meta.inTrash ? () => void duplicateNote({ documentId }).then((d) => void requestNavigation(`/d/${d.id}`), (e) => void nativeToast(errorMessage(e), { tone: "error" })) : undefined,
      copyTo: caps.copyTo && meta && !meta.inTrash && (canCopy || !meta.isMember) ? () => setCopyOpen(true) : undefined,
      export: () => setExportOpen(true),
      history: canEditPage ? () => setHistoryOpen(true) : undefined,
      present,
      print: () => window.print(),
      find: editor ? () => openFind(!readOnly) : undefined,
      delete: meta && !readOnly ? () => setDeleteOpen(true) : undefined,
      // Revision 31: the rest of the page's own menu, where it offers them (useDocumentActions decides the same).
      moveToVault: vaultHere && (meta?.access === "manage" || meta?.access === "write") ? () => setVaultMoveOpen(true) : undefined,
      saveAsTemplate:
        meta && !meta.inTrash && meta.document.kind !== "template"
          ? () =>
              void duplicateNote({ documentId, asTemplate: true }).then(
                () => void nativeToast("Saved to Templates", { tone: "success" }),
                (e) => void nativeToast(errorMessage(e), { tone: "error" }),
              )
          : undefined,
      showEditors: canEditPage && meta && !meta.inTrash ? () => setShowEditors((on) => !on) : undefined,
      readImages: readImages && !readImages.busy ? readImages.run : undefined,
    },
    setTitle: (title) => void engine?.updateDocument(documentId, { title }, meta?.document.revision ?? null),
    menuState: { related: Boolean(canRelate && meta && !meta.inTrash), showingEditors: showEditors, readImages: readImages?.count ?? 0, readingImages: readImages?.busy ?? false },
    scrollEl,
    locked: Boolean((meta?.document as { locked?: boolean } | undefined)?.locked),
    lock: lockItem?.onSelect ? () => lockItem.onSelect?.() : undefined,
    // The native sidebar (revision 14): what the page sidebar's clicks do.
    jump: (id) => editorRef.current?.focusBlock(id),
    openThread: (threadId) => {
      const t = threads?.threads.find((x) => x.id === threadId);
      if (!t) return false;
      if (t.blockId && t.blockExists !== false) {
        editorRef.current?.focusBlock(t.blockId);
        setOpenThread({ blockId: t.blockId, threadId: t.id });
      } else {
        // On the whole note or a deleted block: the Comments panel opens on it.
        setFocusThreadId(t.id);
        setInspectorTab("comments");
        setInspectorOpen(true);
      }
      return true;
    },
  });
  // ...and what the native sidebar shows (a component of its own, so a save doesn't draw this page again).
  const nativeTools = <NativeNoteTools documentId={documentId} title={summary?.title || localTitle || ""} trail={trail.map((c) => ({ href: c.href, label: c.label }))} readOnly={readOnly} primary={primary} />;
  // Whether this device holds the note's blocks: a yes or no, so their changes don't draw the page again either.
  const holdsBlocks = useEngineSelector(engine, () => (engine?.documentBlocks(documentId).length ?? 0) > 0);

  if (meta === null && !pendingCreate && !waitingRow && (server === null || server === undefined) && (online || cacheLoaded)) {
    if (meta === null && server === null) {
      return (
        <ViewChrome title="Unavailable">
          {nativeTools}
          {sidebarSlot
            ? createPortal(
                <DocumentSidebar documentId={documentId} title="Unavailable page" trail={[{ href: "/documents", label: "Home" }]} editor={null} readOnly onJump={() => undefined} onHide={toggleSidebar} onNavigate={drawerMode ? toggleSidebar : undefined} />,
                sidebarSlot,
              )
            : null}
          <div className="mx-auto max-w-lg px-6 py-24 text-center">
            <h1 className="ui-display text-large-title">This page isn’t available</h1>
            <p className="mt-3 text-muted">It may have been deleted, or you don’t have access. If someone shared it with you, ask them to check the sharing settings.</p>
            <AppLink href="/documents" className="mt-6 inline-block text-accent underline underline-offset-2">
              Back to Home
            </AppLink>
          </div>
        </ViewChrome>
      );
    }
  }

  // Mount the editor only once the engine holds this document's blocks (server, local cache, or a new page).
  // A page created on this device (not from a template) is known to be empty, so it can open immediately.
  const freshLocalPage = Boolean(pendingCreate) && pendingCreate?.kind === "document.create" && !pendingCreate.document.templateId;
  // A note this device already holds (opened before, or synced here) shows at once from that copy, and catches
  // up when the server's arrives: switching tabs never waits on the network.
  const heldHere = Boolean(engine) && !pendingCreate && holdsBlocks;
  const readyNow = Boolean(engine) && (reconciled || heldHere || (cacheLoaded && server === undefined) || freshLocalPage || Boolean(waitingRow) || (Boolean(pendingCreate) && !online));
  // Once mounted, the editor stays mounted: remounting would drop focus and unflushed keystrokes while
  // the page's queries settle (e.g. metadata arriving before its block list right after creation).
  if (readyNow) everReady.current = true;
  const ready = everReady.current;

  const pageTitle = summary?.title || localTitle || "Untitled";
  // Shared once anyone else can open it: a public link, people (or a pending invitation), the whole workspace, or
  // it's someone else's page you were given.
  // Until the server says who can open it the button stays neutral (no lock): its first definite label must
  // match the Share dialog (QA audit F01).
  const shareIndicator = shareIndicatorOf(sharing, { sharingEnabled: caps.sharing, workspaceId: meta?.document.workspaceId });
  const shareState: "link" | "people" | null = shareIndicator === "link" || shareIndicator === "people" ? shareIndicator : null;
  const others = presence ?? [];
  const pageGroup = (
    <div role="group" aria-label="Page" className="flex items-center gap-0.5">
      {/* Who's here, like Google Docs: you and the others, only while someone else has the note open. */}
      {others.length ? (
        <>
          <BarAvatars me={{ name: profile.displayName, avatarUrl: profile.avatarUrl ?? null, color: personColorOf(profile.id) }} others={others} />
          <span aria-hidden className="mx-1 h-6 w-px bg-line" />
        </>
      ) : null}
      {meta ? (
        <button
          ref={shareButton}
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setShareOpen(true)}
          title={shareIndicatorLabel(shareIndicator)}
          aria-busy={shareIndicator === "loading" || undefined}
          data-share-state={shareIndicator}
          className={`inline-flex h-10 items-center gap-2 rounded-control px-3 text-body font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:h-11 ${
            shareState ? "bg-accent-soft text-heading hover:bg-[color-mix(in_oklab,var(--color-accent-soft)_80%,var(--color-ink)_8%)]" : "text-ink hover:bg-accent-soft hover:text-heading"
          }`}
        >
          {shareIndicator === "link" ? <Link2 size={15} aria-hidden /> : shareIndicator === "people" ? <Users size={15} aria-hidden /> : shareIndicator === "private" ? <Lock size={14} aria-hidden /> : <Share size={14} aria-hidden className="opacity-60" />}
          <span className="max-sm:sr-only">{shareState ? "Shared" : "Share"}</span>
        </button>
      ) : null}
      {summary ? (
        <MenuButton
          label="Document actions"
          side="top"
          align="end"
          triggerClassName="grid h-10 w-10 place-items-center rounded-control text-ink pointer-coarse:h-11 pointer-coarse:w-11 transition-colors hover:bg-accent-soft hover:text-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          trigger={<MoreHorizontal size={16} aria-hidden />}
          items={actions}
        />
      ) : null}
    </div>
  );

  return (
    <NotePaletteProvider colors={styleColorsOf(look?.cover ?? DEFAULT_COVER, coverPalette)} active={sheetAttrs["data-palette"] !== undefined}>
    {nativeTools}
    <ViewChrome
      tabTitle={pageTitle}
      iphone={{
        title: pageTitle,
        large: false,
        innerScroll: true,
        edge: "page",
        collapseAt: 96,
        center: meta ? (
          <NotePlaceChip
            parent={meta.breadcrumbs.length ? meta.breadcrumbs[meta.breadcrumbs.length - 1]! : null}
            folder={folder ? { ...folder, color: org?.folders.find((f) => f.id === folder.id)?.color ?? null } : null}
          />
        ) : undefined,
        // A note made on this device that the server doesn't have yet: its bar says so (and nothing else yet).
        trailing: summary ? <NoteTrailing onShare={meta ? () => setShareOpen(true) : undefined} shared={Boolean(shareState)} actions={actions} /> : pendingCreate ? <NoteSyncTrailing /> : undefined,
      }}
      title={
        sidebarOpen ? (
          readOnly ? <span className="ui-chip h-6 bg-sunken text-footnote text-muted">{meta?.inTrash ? "In Trash" : "View only"}</span> : null
        ) : (
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-0.5 text-body">
          {folderAbove.length > shownAbove.length ? (
            <>
              <span className="px-1 text-faint" title={folderAbove.map((f) => f.name).join(" / ")}>
                …
              </span>
              <ChevronRight size={13} className="flex-none text-faint" aria-hidden />
            </>
          ) : null}
          {shownAbove.map((f) => (
            <Fragment key={f.id}>
              <AppLink href={`/folders/${f.id}`} title={f.name} className="flex min-w-0 max-w-[10rem] items-center gap-1.5 truncate rounded-chip px-2 py-1 text-muted transition-colors hover:bg-accent-soft hover:text-heading">
                <Folder size={14} className="flex-none" aria-hidden />
                <span className="truncate">{f.name}</span>
              </AppLink>
              <ChevronRight size={13} className="flex-none text-faint" aria-hidden />
            </Fragment>
          ))}
          {placeKnown ? (
          <>
          <AppLink href={folder ? `/folders/${folder.id}` : "/documents"} title={folder ? folder.name : "Home"} className="flex min-w-0 max-w-[12rem] items-center gap-1.5 truncate rounded-chip px-2 py-1 text-muted transition-colors hover:bg-accent-soft hover:text-heading">
            {folder ? (
              <>
                <Folder size={14} className="flex-none" aria-hidden />
                <span className="truncate">{folder.name}</span>
              </>
            ) : (
              <>
                <Home size={14} className="flex-none" aria-hidden />
                <span className="truncate">Home</span>
              </>
            )}
          </AppLink>
          <ChevronRight size={13} className="flex-none text-faint" aria-hidden />
          </>
          ) : null}
          {meta?.breadcrumbs.map((b) => (
            <span key={b.id} className="flex min-w-0 items-center gap-0.5">
              <AppLink href={`/d/${b.id}`} title={b.title || "Untitled"} className="max-w-[12rem] truncate rounded-chip px-2 py-1 text-muted transition-colors hover:bg-accent-soft hover:text-heading">
                {b.title || "Untitled"}
              </AppLink>
              <ChevronRight size={13} className="flex-none text-faint" aria-hidden />
            </span>
          ))}
          <span className="truncate rounded-chip px-2 py-1 font-semibold text-heading" aria-current="page" title={look?.title || localTitle || "Untitled"}>
            {look?.title || localTitle || "Untitled"}
          </span>
          {readOnly ? <span className="ui-chip ml-1 h-6 flex-none bg-sunken text-footnote text-muted">{meta?.inTrash ? "In Trash" : "View only"}</span> : null}
        </nav>
        )
      }
    >
      {sidebarSlot
        ? createPortal(
            <DocumentSidebar
              documentId={documentId}
              title={pageTitle}
              trail={trail}
              editor={editor}
              readOnly={readOnly}
              onJump={(id) => {
                editorRef.current?.focusBlock(id);
                if (drawerMode) toggleSidebar();
              }}
              onHide={toggleSidebar}
              onNavigate={drawerMode ? toggleSidebar : undefined}
              request={sidebarRequest}
              focusThreadId={focusThreadId}
              onOpenThread={(t) => {
                if (!t.blockId) return;
                if (drawerMode) toggleSidebar();
                editorRef.current?.focusBlock(t.blockId);
                setOpenThread({ blockId: t.blockId, threadId: t.id });
              }}
            />,
            sidebarSlot,
          )
        : null}
      {/* The note floats on its backdrop in a rounded panel; the chrome (sidebars, inspector) sits flat behind.
          Inset like the tab strip above it (inset-x-1), so the page lines up with it. The iPad app's glass bar
          sits 8 points in from the card, so there the page does too, and its shadow keeps room inside the card. */}
      <div ref={attachNoteRow} className={`relative flex h-full min-h-0 ${iphone ? "" : isIpadLayout() ? "px-2 pb-2" : "sm:px-1 sm:pb-1"}`}>
        <div ref={noteRef} data-note-panel="" className={`relative min-w-0 flex-1 ${iphone ? "" : "px-1.5 pb-2 sm:px-0 sm:pb-0"}`}>
        {findBar && editor ? <FindBar editor={editor} withReplace={findBar.replace} focusKey={findBar.key} readOnly={readOnly} onClose={() => setFindBar(null)} /> : null}

        {/* Blur background: the backdrop sits blurred behind the scrolling page, which is then see-through. */}
        {blurredBackdrop && !iphone ? <BlurredBackdrop background={blurredBackdrop} className="inset-x-1.5 bottom-2 top-0 rounded-panel sm:inset-0" /> : null}
        <div
          id="doc-scroll"
          ref={setScrollEl}
          data-sheet-host=""
          data-iphone-scroll={iphone ? "" : undefined}
          data-iphone-plain={iphone && !pageBackdrop(style, look?.cover ?? DEFAULT_COVER, coverImageUrl) ? "" : undefined}
          data-native-chrome={iphone && nativeChromeMode ? "" : undefined}
          className={
            iphone
              ? nativeChromeMode
                ? // Native chrome mode: the page runs under the native bars, as on the web's own phone layout, and
                  // keeps their room (--native-inset-*) inside, so the note's colour reaches the screen's edges
                  // and what scrolls goes under the bars (Shell leaves the holder unpadded for a note). The room at
                  // the foot is the sheet's own (globals.css), so its colour runs down under the bottom bar too.
                  "fb-page relative h-full overflow-y-auto overflow-x-hidden overscroll-contain pt-[var(--native-inset-top,0px)]"
                : `fb-page relative h-full overflow-y-auto overflow-x-hidden overscroll-contain pb-[calc(max(10px,env(safe-area-inset-bottom)-10px)+72px)] ${pageBackdrop(style, look?.cover ?? DEFAULT_COVER, coverImageUrl) ? "pt-[calc(env(safe-area-inset-top)+60px)]" : ""}`
              : `fb-page relative h-full overflow-y-auto rounded-panel px-3 pt-8 shadow-[var(--glass-edge),var(--shadow-resting)] ${inspectorOpen && drawerMode ? "pb-[min(700px,70vh)]" : "pb-28"} sm:px-8`
          }
          data-backdrop={pageBackdrop(style, look?.cover ?? DEFAULT_COVER, coverImageUrl) ? (blurredBackdrop ? "blur" : "on") : undefined}
          data-font={style.font}
          data-width={style.width}
          style={{
            ...themeFonts,
            ["--doc-accent" as string]: style.accent === "accent" ? "var(--color-ember)" : `var(--color-${style.accent})`,
            ["--doc-accent-ink" as string]: style.accent === "accent" ? "var(--color-ember-ink)" : `var(--color-${style.accent}-ink)`,
            ["--doc-accent-soft" as string]: style.accent === "accent" ? "var(--color-ember-soft)" : `var(--color-${style.accent}-soft)`,
            // On the iPhone the note fills the screen's width under the app's neutral bar: no backdrop around it
            // (globals.css, [data-iphone-scroll] > .fb-sheet).
            background: iphone ? "var(--color-canvas)" : blurredBackdrop ? "transparent" : (pageBackdrop(style, look?.cover ?? DEFAULT_COVER, coverImageUrl) ?? "var(--color-surface-sunken)"),
          }}
        >
          {meta?.breadcrumbs.length && !iphone && !floating ? <NestedPath crumbs={meta.breadcrumbs} title={pageTitle} /> : null}
          <article
            ref={setSheetEl}
            // A click or a tap on the empty paper under the note writes there (the paper itself, nothing on it).
            onClick={(e) => {
              const ed = editorRef.current?.editor;
              if (readOnly || !ed || ed.isDestroyed || e.target !== e.currentTarget || e.clientY <= ed.view.dom.getBoundingClientRect().bottom) return;
              focusEndOfNote(ed);
            }}
            className="fb-sheet ui-sheet relative mx-auto animate-[folio-settle_240ms_var(--ease-folio)]"
            data-background={style.background}
            {...sheetAttrs}
            data-separator={style.separator}
            style={{ ...sheetAttrs.style, maxWidth: "calc(var(--editor-width) + 8rem)" }}
          >
            <DocumentHeader
              documentId={documentId}
              note={meta?.document}
              title={look?.title ?? localTitle}
              cover={look?.cover ?? DEFAULT_COVER}
              style={style}
              revision={look?.revision ?? null}
              readOnly={readOnly}
              onEnter={focusEditorStart}
              hasContent={Boolean(look?.excerpt?.trim())}
            />
            {/* In Trash: says so for as long as it is (not only the Undo toast), with Restore (QA audit F22). */}
            {meta?.inTrash ? <TrashBanner canRestore={meta.access === "write" || meta.access === "manage"} onRestore={restoreNote} /> : null}
            {conflictBlockIds.length ? (
              <ConflictBanner
                documentId={documentId}
                onResolvedAll={(blockId) => {
                  editorRef.current?.focusBlock(blockId);
                  if (!editorRef.current?.editor?.isFocused) editorRef.current?.editor?.commands.focus();
                }}
              />
            ) : null}
            {awayNow ? (
              <AwayBanner
                away={awayNow}
                showing={awayShown}
                onToggle={() => setAwayShown((on) => !on)}
                onDismiss={() => {
                  setAwayDismissed(true);
                  setAwayShown(false);
                  void dismissAway({ documentId }).catch(() => undefined);
                }}
              />
            ) : null}
            {showEditors && blockAuthors && !changeMarks ? <EditorsBar authors={blockAuthors} onHide={() => setShowEditors(false)} /> : null}
            <div className={iphone ? "px-[28px] [@media(orientation:landscape)]:px-16" : "px-5 sm:px-16"}>
              {look?.kind === "collectionRow" || waitingRow ? (
                <Suspense fallback={null}>
                  <CollectionRowProperties documentId={documentId} editable={!readOnly} />
                </Suspense>
              ) : null}
              <NoteFrame
                documentId={documentId}
                onOpenVersion={(id) => {
                  setHistoryVersion(id);
                  setHistoryOpen(true);
                }}
              >
                {ready && engine ? (
                  <NoteAiContext.Provider value={noteAi}>
                    <Editor
                      ref={editorRef}
                      documentId={documentId}
                      engine={engine}
                      accountKey={profile.id}
                      editable={!readOnly}
                      label={meta?.inTrash ? "Document body, in Trash: restore the note to edit it" : undefined}
                      decorations={decorations}
                      onFocusBlock={onFocusBlock}
                      onCommentBlock={caps.comments ? (id) => openComments(id) : undefined}
                      onEditorReady={setEditor}
                      onExitTop={() => {
                        // ↑ from the first line goes to the end of the title.
                        const title = document.getElementById(`title-${documentId}`) as HTMLTextAreaElement | null;
                        if (!title || title.readOnly) return false;
                        title.focus();
                        title.setSelectionRange(title.value.length, title.value.length);
                        return true;
                      }}
                    />
                  </NoteAiContext.Provider>
                ) : (
                  <div className="space-y-3 py-6" role="status" aria-busy aria-label="Loading document">
                    {[80, 95, 60, 88].map((w, i) => (
                      <div key={i} className="h-4 animate-pulse rounded-tiny bg-sunken motion-reduce:animate-none" style={{ width: `${w}%` }} />
                    ))}
                  </div>
                )}
              </NoteFrame>
            </div>
            {iphone ? (
              // On the iPhone the note's suggestions and links close the page itself, on its own paper.
              <div className="px-[28px] pb-10 [@media(orientation:landscape)]:px-16">
                {aiOn && meta ? <NoteSuggestions documentId={documentId} editor={editor} readOnly={readOnly} onJump={(id) => editorRef.current?.focusBlock(id)} paper /> : null}
                <Backlinks documentId={documentId} paper />
              </div>
            ) : null}
          </article>
          {/* Where the others' carets are, and ours for them, while someone else is in the note. */}
          {meta && online && caps.presence ? <LiveCarets editor={editor} documentId={documentId} sessionId={sessionId} present={others.map((p) => p.profileId)} /> : null}
          {/* Quiet suggestions (open questions, action items, related notes), found without a model call. */}
          {aiOn && meta && !iphone && !floating ? <NoteSuggestions documentId={documentId} editor={editor} readOnly={readOnly} onJump={(id) => editorRef.current?.focusBlock(id)} /> : null}
          {!iphone && !floating ? <Backlinks documentId={documentId} /> : null}
          {/* Synced content opened as a page: the note showing it opens instead (synced/SyncedRedirect.tsx). */}
          {meta?.document.kind === "synced" ? <SyncedRedirect sourceId={documentId} /> : null}
          {openThread && threads && caps.comments ? (
            <BlockThread
              key={openThread.blockId}
              documentId={documentId}
              data={threads}
              blockId={openThread.blockId}
              threadId={openThread.threadId}
              scrollEl={scrollEl}
              editor={editor}
              onSelect={(threadId) => setOpenThread({ blockId: openThread.blockId, threadId })}
              onClose={closeThread}
              onMissing={() => {
                // The block isn't on screen (deleted or folded away): show the thread in the Comments tab.
                closeThread();
                showCommentsTab(openThread.threadId);
              }}
            />
          ) : null}
        </div>
        {/* The floating bar: AI, Insert, Format and Style, then the note's people, Share and its "…" menu. A tool opens
            in the right sidebar (on a phone, a sheet above the bar); AI opens the assistant on this note. */}
        {floating || (nativeChromeMode && !macNativeFrame && !ipadNativeWide) || (nativeChromeMode && nativeSideTools) ? null : iphone ? (
          <NoteBars
            editor={editor}
            ai={aiOn}
            open={inspectorOpen}
            tab={inspectorTab}
            readOnly={readOnly}
            onPick={(t) => {
              if (inspectorOpen && inspectorTab === t) closeInspector();
              else {
                if (t === "comments") setFocusThreadId(null);
                setInspectorTab(t);
                setInspectorOpen(true);
              }
            }}
          />
        ) : (
        <PageDock
          ai={aiOn}
          tab={inspectorTab}
          open={inspectorOpen}
          onPick={(t) => {
            if (inspectorOpen && inspectorTab === t) closeInspector();
            else {
              setInspectorTab(t);
              setInspectorOpen(true);
            }
          }}
          buttonRef={(t, el) => {
            dockButtons.current[t] = el;
          }}
          extra={pageGroup}
        />
        )}
        {iphone ? (
          <ToolSheet open={inspectorOpen} tab={inspectorTab} onClose={() => setInspectorOpen(false)}>
            <Inspector
              sheet
              hideTabs
              documentId={documentId}
              editor={editor}
              meta={meta ?? null}
              tab={inspectorTab}
              onTab={pickInspectorTab}
              focusThreadId={focusThreadId}
              onOpenThread={(t) => {
                if (!t.blockId) return;
                setInspectorOpen(false);
                editorRef.current?.focusBlock(t.blockId);
                setOpenThread({ blockId: t.blockId, threadId: t.id });
              }}
              onClose={() => setInspectorOpen(false)}
              aiRun={aiRun}
              onAiTitle={(title) => engine?.updateDocument(documentId, { title }, meta?.document.revision ?? null)}
              onHistory={canEditPage ? () => setHistoryOpen(true) : undefined}
              actions={flatActions}
              readOnly={readOnly}
            />
          </ToolSheet>
        ) : null}
        {/* On a phone the tools are a sheet above the dock; elsewhere they're the right sidebar (below). */}
        {inspectorOpen && drawerMode && !iphone ? (
          <div
            ref={inspectorRef}
            id="document-inspector"
            onKeyDown={(e) => {
              if (e.key === "Escape" && !e.defaultPrevented) {
                e.preventDefault();
                closeInspector();
              }
            }}
            className="ui-pop absolute bottom-[calc(84px+var(--kb-inset,0px)+var(--kb-ride,0px))] left-1/2 z-30 flex max-h-[min(640px,calc(100%-112px-var(--kb-inset,0px)-var(--kb-ride,0px)))] w-[min(400px,calc(100%-24px))] -translate-x-1/2 flex-col overflow-hidden rounded-panel animate-[folio-rise_180ms_var(--ease-folio)] motion-reduce:animate-none [&>div]:min-h-0"
          >
            <Inspector
              documentId={documentId}
              editor={editor}
              meta={meta ?? null}
              tab={inspectorTab}
              onTab={pickInspectorTab}
              focusThreadId={focusThreadId}
              onOpenThread={(t) => {
                if (!t.blockId) return;
                // On a phone the panel covers the note: it steps aside so the thread under its block shows.
                if (drawerMode) setInspectorOpen(false);
                editorRef.current?.focusBlock(t.blockId);
                setOpenThread({ blockId: t.blockId, threadId: t.id });
              }}
              onClose={closeInspector}
              aiRun={aiRun}
              onAiTitle={(title) => engine?.updateDocument(documentId, { title }, meta?.document.revision ?? null)}
              onHistory={canEditPage ? () => setHistoryOpen(true) : undefined}
              actions={flatActions}
              readOnly={readOnly}
              hideTabs
            />
          </div>
        ) : null}
        </div>
        {/* The tools (AI, Insert, Format, Style) as a right sidebar: the note makes room for it on wide windows,
            and it slides over the note's edge on narrower ones. It stays open across notes until closed. */}
        {inspectorOpen && !drawerMode && !iphone ? (
          <RightPanel width={panelWidth} onWidth={setPanelWidth} overlay={panelOverlays}>
            <div
              ref={inspectorRef}
              id="document-inspector"
              onKeyDown={(e) => {
                if (e.key === "Escape" && !e.defaultPrevented) {
                  e.preventDefault();
                  closeInspector();
                }
              }}
              className="flex h-full min-h-0 flex-col [&>div]:min-h-0 [&>div]:flex-1"
            >
              <Inspector
                bare={!panelOverlays}
                hideTabs
                documentId={documentId}
                editor={editor}
                meta={meta ?? null}
                tab={inspectorTab}
                onTab={pickInspectorTab}
                focusThreadId={focusThreadId}
                onOpenThread={(t) => {
                  if (!t.blockId) return;
                  // On a phone the panel covers the note: it steps aside so the thread under its block shows.
                  if (drawerMode) setInspectorOpen(false);
                  editorRef.current?.focusBlock(t.blockId);
                  setOpenThread({ blockId: t.blockId, threadId: t.id });
                }}
                onClose={closeInspector}
                aiRun={aiRun}
                onAiTitle={(title) => engine?.updateDocument(documentId, { title }, meta?.document.revision ?? null)}
                onHistory={canEditPage ? () => setHistoryOpen(true) : undefined}
                actions={flatActions}
                readOnly={readOnly}
              />
            </div>
          </RightPanel>
        ) : null}
      </div>
      {meta && !caps.sharing ? (
        <Popover open={shareOpen} onClose={() => setShareOpen(false)} anchor={shareButton} label="Share" align="end">
          <SignInToCollaborate variant="panel" />
        </Popover>
      ) : null}
      {meta && caps.sharing && shareDrawn ? <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} documentId={documentId} title={summary?.title ?? ""} personal={meta.document.workspaceId === null} /> : null}
      {canEditPage ? <VersionHistory open={historyOpen} onClose={() => (setHistoryOpen(false), setHistoryVersion(null))} initialVersion={historyVersion} documentId={documentId} title={summary?.title ?? ""} style={style} cover={summary?.cover ?? DEFAULT_COVER} /> : null}
      {vaultMoveOpen ? <MoveToVaultDialog documentId={documentId} title={summary?.title ?? ""} onClose={() => setVaultMoveOpen(false)} /> : null}
      {deleteDrawn ? <PermanentDeleteDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} documentId={documentId} title={summary?.title ?? ""} /> : null}
      {meta && moveDrawn ? (
        <MoveNoteDialog
          open={moveOpen}
          onClose={() => setMoveOpen(false)}
          documentId={documentId}
          title={summary?.title ?? ""}
          folder={folder}
          parent={meta.breadcrumbs.length ? { id: meta.breadcrumbs[meta.breadcrumbs.length - 1]!.id, title: meta.breadcrumbs[meta.breadcrumbs.length - 1]!.title } : null}
          canFile={canFile}
          canNest={canNest}
          home={meta.isMember ? documentScope(meta.document) : null}
          onPickFolder={(folder) => void notes.moveTo([documentId], folder)}
        />
      ) : null}
      {copyOpen && meta ? <MoveOrCopyDialog open onClose={() => setCopyOpen(false)} documentIds={[documentId]} noteTitle={summary?.title ?? ""} from={meta.isMember ? documentScope(meta.document) : null} canMove={canEditPage} follow /> : null}
      {presenting ? (
        <Suspense fallback={null}>
          <NotePresentation title={look?.title ?? localTitle ?? ""} blocks={presenting} style={style} cover={look?.cover ?? DEFAULT_COVER} coverPalette={coverPalette} onClose={() => setPresenting(null)} />
        </Suspense>
      ) : null}
      {exportDrawn ? <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} title={summary?.title ?? ""} blocks={() => engine?.documentBlocks(documentId) ?? []} /> : null}
    </ViewChrome>
    </NotePaletteProvider>
  );
}

/** The same plain data (a waiting row's page: ids, a title, how it waits). */
const sameJson = <T,>(a: T, b: T) => a === b || JSON.stringify(a) === JSON.stringify(b);


/**
 * The right sidebar the page tools open in. On wide windows the note makes room for it; on narrower ones it
 * slides over the note's right edge. Its inner edge resizes it (drag, or ← / → on it).
 */
function RightPanel({ width, onWidth, overlay, children }: { width: number; onWidth: (w: number) => void; overlay: boolean; children: React.ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  const w = clampPanelWidth(width);
  // Over the note, its bottom stays above the on-screen keyboard as it moves (its top stays put).
  useEffect(() => {
    const el = panel.current;
    return overlay && el ? rideKeyboard(el, { stretch: true }) : undefined;
  }, [overlay]);
  // The floating AI button and chat keep clear of it.
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--tools-panel", `${w + 8}px`);
    return () => {
      root.style.removeProperty("--tools-panel");
    };
  }, [w]);
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    let next = w;
    const move = (ev: PointerEvent) => {
      next = Math.min(PANEL_MAX, Math.max(PANEL_MIN, w + (startX - ev.clientX)));
      if (panel.current) panel.current.style.width = `${next}px`;
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (next !== w) onWidth(next);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  return (
    <aside
      ref={panel}
      aria-label="Page tools"
      style={{ width: w }}
      // Like the left sidebar: straight on the canvas, no card. Over the note (narrower windows) it needs a ground.
      // As an overlay it stops above the floating bar (0.25rem inset + 1.25rem, 3.25rem tall, 0.75rem gap), 0.75rem in from the page's edge.
      // Bookmarks, it runs down to the window's bottom edge (past the page's 4px inset and the shell's 8px), so its
      // list scrolls out of the window rather than stopping short of it.
      className={`flex min-h-0 flex-none flex-col ${overlay ? "ui-pop absolute bottom-[calc(5.5rem+var(--kb-inset,0px)+var(--kb-ride,0px))] right-4 top-3 z-30 max-w-[calc(100%-44px)] overflow-hidden rounded-panel animate-[folio-settle_180ms_var(--ease-folio)] motion-reduce:animate-none" : "relative h-[calc(100%+12px)]"}`}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the tools panel"
        aria-valuemin={PANEL_MIN}
        aria-valuemax={PANEL_MAX}
        aria-valuenow={w}
        tabIndex={0}
        onPointerDown={startResize}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") onWidth(Math.min(PANEL_MAX, w + 16));
          if (e.key === "ArrowRight") onWidth(Math.max(PANEL_MIN, w - 16));
        }}
        className="absolute inset-y-3 -left-[3px] z-10 w-1 cursor-col-resize rounded-chip outline-none transition-colors hover:bg-heading/20 focus-visible:bg-heading/30"
      />
      {children}
    </aside>
  );
}

/** "Show editors" is on: who edited this page (each in their colour), and a way to turn it off. */
function EditorsBar({ authors, onHide }: { authors: { authors: [string, string, number][]; people: Record<string, { name: string; color: string; avatarUrl: string | null }> }; onHide: () => void }) {
  const counts = new Map<string, number>();
  for (const [, key] of authors.authors) counts.set(key, (counts.get(key) ?? 0) + 1);
  const people = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return (
    <div role="status" className="mx-5 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-control bg-[color-mix(in_oklab,var(--color-ink)_5%,transparent)] px-3 py-2 text-footnote text-muted sm:mx-16">
      <span>Each line shows who last edited it.</span>
      {people.map(([key]) => (
        <span key={key} className="inline-flex items-center gap-1.5 text-ink">
          <Avatar name={authors.people[key]?.name ?? "Someone"} url={authors.people[key]?.avatarUrl} size={16} ring={`var(--color-${authors.people[key]?.color ?? "ink-muted"})`} />
          {authors.people[key]?.name ?? "Someone"}
        </span>
      ))}
      <button type="button" onClick={onHide} className="ml-auto rounded-chip px-2 py-0.5 font-medium text-heading hover:bg-accent-soft">
        Hide editors
      </button>
    </div>
  );
}

// A person's colour, as the server picks it (convex/lib/authors.ts personColor): the same everywhere they appear.
const PERSON_COLORS = ["accent", "moss", "marigold", "plum", "coral", "ember"] as const;
const personColorOf = (profileId: string) => PERSON_COLORS[parseInt(profileId.slice(-2), 36) % PERSON_COLORS.length] ?? "accent";

/** You and whoever else has the note open: pictures (or initials) ringed in each person's colour, up to four, then +N. */
function BarAvatars({ me, others }: { me: { name: string; avatarUrl: string | null; color: string }; others: { profileId: string; name: string; color: string; avatarUrl?: string | null }[] }) {
  const people = [{ key: "me", name: `${me.name} (you)`, avatarUrl: me.avatarUrl, color: me.color }, ...others.map((p) => ({ key: p.profileId, name: p.name, avatarUrl: p.avatarUrl ?? null, color: p.color }))];
  const shown = people.slice(0, 4);
  const more = people.length - shown.length;
  return (
    <div role="group" aria-label={`Here now: ${people.map((p) => p.name).join(", ")}`} className="flex items-center px-1.5">
      <div className="flex -space-x-1.5">
        {shown.map((p) => (
          <span key={p.key} title={p.name} className="rounded-chip bg-[var(--color-surface-raised)] p-[1.5px]">
            <Avatar name={p.name} url={p.avatarUrl} size={24} ring={`var(--color-${p.color})`} />
          </span>
        ))}
      </div>
      {more > 0 ? <span className="ml-1.5 text-footnote font-medium text-muted">+{more}</span> : null}
    </div>
  );
}



/**
 * Where a nested page sits, above its sheet: back to the page it's in, then the way down from the top-level
 * note. Each step opens in the same tab.
 */
function NestedPath({ crumbs, title }: { crumbs: { id: string; title: string }[]; title: string }) {
  const parent = crumbs[crumbs.length - 1]!;
  return (
    <nav aria-label="Page path" className="fb-page-path relative mx-auto -mt-5 mb-2.5" style={{ maxWidth: "calc(var(--editor-width) + 8rem)" }}>
      <ol className="ui-glass inline-flex max-w-full min-w-0 items-center gap-0.5 rounded-control p-0.5 text-subheadline">
        <li className="flex-none">
          <AppLink href={`/d/${parent.id}`} aria-label={`Back to ${parent.title || "Untitled"}`} title={`Back to ${parent.title || "Untitled"}`} className="grid h-6 w-6 place-items-center rounded-chip text-muted transition-colors hover:bg-[var(--glass-hover)] hover:text-heading">
            <ArrowLeft size={13} aria-hidden />
          </AppLink>
        </li>
        {crumbs.map((c) => (
          <li key={c.id} className="flex min-w-0 items-center gap-0.5">
            <AppLink href={`/d/${c.id}`} title={c.title || "Untitled"} className="max-w-[14rem] truncate rounded-chip px-1.5 py-0.5 text-muted transition-colors hover:bg-[var(--glass-hover)] hover:text-heading">
              {c.title || "Untitled"}
            </AppLink>
            <ChevronRight size={12} aria-hidden className="flex-none text-faint" />
          </li>
        ))}
        <li aria-current="page" title={title} className="min-w-0 truncate px-1.5 py-0.5 font-semibold text-heading">
          {title}
        </li>
      </ol>
    </nav>
  );
}

/**
 * The layer that tones a cover image under its title, in the theme's own colours: a deep shade of the key
 * colour multiplied in (darker) behind a white title, or the page colour screened in (lighter) behind a dark
 * one. Half strength at the top, three quarters under the title.
 */
function coverTone(tone: "deep" | "light", colors: { paper?: string; ink?: string; accent?: string } | null | undefined): React.CSSProperties {
  const tint = tone === "light" ? (colors?.paper ?? "#ffffff") : `color-mix(in oklab, ${colors?.accent ?? colors?.ink ?? "#000000"} 42%, black)`;
  return { background: `linear-gradient(180deg, color-mix(in oklab, ${tint} 50%, transparent) 0%, color-mix(in oklab, ${tint} 75%, transparent) 100%)`, mixBlendMode: tone === "light" ? "screen" : "multiply" };
}

/** Sizes the title's field to its lines. */
function fitTitle(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

function DocumentHeader({
  documentId,
  note,
  title,
  cover,
  style,
  revision,
  readOnly,
  onEnter,
  hasContent = false,
}: {
  documentId: string;
  /** Where the note lives (decides whether AI is included). */
  note?: DocumentHome;
  /** The note has body text (so the AI has something to title). */
  hasContent?: boolean;
  title: string;
  cover: { kind: string; value?: string };
  style: DocumentStyle;
  revision: number | null;
  readOnly: boolean;
  onEnter: () => void;
}) {
  const iphone = useIphoneApp();
  const { engine } = useAppState();
  const { search } = useAppRouter();
  const [value, setValue] = useState(title);
  // The title we last saved locally; the server value is ignored until it catches up to it.
  const pendingTitle = useRef<string | null>(null);
  /** Titles this page sent, by op, so a refused one can be offered back. */
  const sentTitles = useRef(new Map<string, string>());
  const titleRef = useRef<HTMLTextAreaElement>(null);
  // Every title this field saved. The server's copy can arrive late, and out of order with newer saves: one
  // of these coming back is our own earlier version, never a reason to replace what's being typed.
  const savedTitles = useRef(new Set<string>());
  const titleNow = useRef(title);
  titleNow.current = title;
  useEffect(() => {
    if (pendingTitle.current !== null) {
      if (title !== pendingTitle.current) return;
      pendingTitle.current = null;
    }
    const field = titleRef.current;
    if (field && document.activeElement === field && savedTitles.current.has(title) && title !== field.value) return;
    setValue(title);
  }, [title]);
  // Said here, the refused title leaves the sync status's list (once the answer it came with is taken in).
  const offerTitle = useRef((_opId: string, _mine: string, _base: number | null) => undefined as void);
  offerTitle.current = (opId, mine, base) => {
    setTimeout(() => engine?.clearErrors([opId]), 0);
    toastRef.current?.show("Someone else renamed this page, so your title wasn't saved.", {
      action: {
        label: "Use my title",
        onClick: () => {
          setValue(mine);
          engine?.updateDocument(documentId, { title: mine }, base);
        },
      },
    });
  };
  // If the server refuses our title (e.g. conflict), show what the server has.
  useEffect(() => {
    if (!engine) return;
    // Refused while the page was closed (a title written offline): said now that it's open.
    const refused = engine.state.errors.find((e) => e.code === "title_conflict" && e.documentId === documentId);
    if (refused?.patch?.title !== undefined) offerTitle.current(refused.opId, refused.patch.title, null);
    return engine.subscribe((e) => {
      // A title of an encrypted note, refused for good: what's still being typed is part of it, then the server's shows.
      if (e.type === "settle" && e.documentId === documentId) return flushTitle.current?.();
      if (e.type === "refused" && e.documentId === documentId) {
        if (pendingTitle.current === null) return;
        pendingTitle.current = null;
        savedTitles.current.clear();
        setValue(titleNow.current);
        return;
      }
      if (e.type !== "document-result") return;
      const doc = (e.result as { document?: { id: string; title: string } }).document;
      if (doc?.id === documentId && e.result.status !== "applied" && e.result.status !== "duplicate") {
        pendingTitle.current = null;
        setValue(doc.title);
        // Someone renamed the page while this edit was on its way (or offline): say so, and offer ours back.
        const mine = sentTitles.current.get(e.opId);
        if (e.result.status === "conflict" && mine !== undefined && mine !== doc.title) offerTitle.current(e.opId, mine, e.result.revision ?? null);
      }
      sentTitles.current.delete(e.opId);
    });
  }, [engine, documentId]);
  // Focus the title once for a brand-new page (never again, so it can't steal focus later).
  const focusedOnce = useRef(false);
  const freshTitle = useRef(false);
  useEffect(() => {
    if (focusedOnce.current || search.get("new") !== "1") return;
    focusedOnce.current = true;
    titleRef.current?.focus();
    freshTitle.current = true;
  }, [search]);
  // A new page from a template already has a title: it's selected (typing replaces it), also when it arrives
  // a moment after the page opens. Once the person types or moves the caret, it's theirs.
  useEffect(() => {
    const el = titleRef.current;
    if (!freshTitle.current || !el || document.activeElement !== el || !value) return;
    el.setSelectionRange(0, el.value.length);
  }, [value]);
  // The title grows with its lines: as it changes, as its look does (a theme, a cover), and as its width does
  // (a theme moves it onto the cover, a phone turns), which re-wraps it. Only then: measuring it lays out the
  // whole page, which in a long note costs a frame (docs/IOS_PERFORMANCE.md), so not on every render (each
  // save draws the header again).
  useEffect(() => {
    const el = titleRef.current;
    if (el) fitTitle(el);
  }, [value, style, cover, iphone]);
  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    let width = el.clientWidth;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fitTitle(el);
    }) : null;
    ro?.observe(el);
    // The note's fonts arriving re-wrap it too.
    let live = true;
    void document.fonts?.ready.then(() => live && fitTitle(el));
    return () => {
      live = false;
      ro?.disconnect();
    };
    // (Again if the field is drawn somewhere else: on a cover, in the phone's layout.)
  }, [cover.kind, iphone]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const titleSince = useRef(0);
  const flushTitle = useRef<(() => void) | null>(null);
  const aiOn = useAiEnabled(note);
  const { write } = useAi();
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const [suggesting, setSuggesting] = useState(false);
  // The title's own AI menu (the editor's selection menu doesn't reach this textarea).
  const [titleSel, setTitleSel] = useState<TitleRange | null>(null);
  const [titleAi, setTitleAi] = useState<TitleRange | null>(null);
  const readSel = (): TitleRange => {
    const el = titleRef.current;
    return { start: el?.selectionStart ?? 0, end: el?.selectionEnd ?? 0 };
  };
  const save = (next: string) => {
    // What the server will store (it replaces control characters and keeps 300 characters), so its echo matches.
    pendingTitle.current = next.replace(/[\u0000-\u001F\u007F]/g, " ").slice(0, 300);
    savedTitles.current.add(pendingTitle.current);
    if (timer.current) clearTimeout(timer.current);
    const key = `title:${documentId}`;
    const commit = () => {
      timer.current = null;
      flushTitle.current = null;
      const opId = engine?.updateDocument(documentId, { title: next }, revision);
      if (opId) sentTitles.current.set(opId, next);
      engine?.setEditing(key, false);
    };
    engine?.setEditing(key, true);
    flushTitle.current = commit;
    // Saved 300ms after the last key, and at least once a second while typing.
    if (!titleSince.current) titleSince.current = Date.now();
    timer.current = setTimeout(() => {
      titleSince.current = 0;
      commit();
    }, Math.max(0, Math.min(300, titleSince.current + 1000 - Date.now())));
  };
  // Leaving the page (or the tab) never drops a title still waiting for its debounce.
  useEffect(() => {
    const onHide = () => {
      if (timer.current) clearTimeout(timer.current);
      titleSince.current = 0;
      flushTitle.current?.();
    };
    const onVisibility = () => document.visibilityState === "hidden" && onHide();
    window.addEventListener("pagehide", onHide);
    // (The iPhone and iPad app leaving the front: see Editor.tsx.)
    window.addEventListener("folevi:app-inactive", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("folevi:app-inactive", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
      onHide();
    };
  }, [documentId]);
  const { url: imageUrl, palette } = useCoverImage(cover as never);
  const bg = coverBackground(cover as never, style, imageUrl);
  // With a cover, the title sits on it over a tone in the theme's colours: white on deep covers, its dark ink on
  // light ones, chosen by how light the band behind the title reads (a person's image: white until known).
  const art = coverArtOf(cover as never);
  const onCover = Boolean(bg);
  const ownImage = (cover as { kind?: string }).kind === "image";
  const tone = art ? art.tone : ownImage ? (palette?.tone ?? "deep") : null;
  const whiteTitle = tone === "deep";
  const titleColor = !onCover || !tone ? undefined : whiteTitle ? "#ffffff" : (art?.ink ?? palette?.ink);
  const titleField = (
    <>
      <label htmlFor={`title-${documentId}`} className="sr-only">
        Title
      </label>
      {/* The page title is the page's h1 (content headings start at h2); editing stays a textarea. */}
      <h1 aria-label={value || "Untitled"} className="m-0 p-0 font-[inherit] text-[length:inherit]">
        <textarea
          id={`title-${documentId}`}
          ref={titleRef}
          rows={1}
          dir="auto"
          value={value}
          readOnly={readOnly}
          placeholder="Untitled"
          onChange={(e) => {
            freshTitle.current = false;
            // A pasted line break is a space, so the words on either side don't run together.
            const next = e.target.value.replace(/\s*\n\s*/g, " ");
            setValue(next);
            save(next);
          }}
          onSelect={() => {
            const r = readSel();
            setTitleSel(r.start !== r.end ? r : null);
          }}
          onBlur={() => {
            freshTitle.current = false;
            setTitleSel(null);
          }}
          onMouseDown={() => {
            freshTitle.current = false;
          }}
          onKeyDown={(e) => {
            freshTitle.current = false;
            if (!readOnly && aiOn && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "j") {
              // In the title, ⌘J edits the title (the app-wide ⌘J opens Ask AI).
              e.preventDefault();
              e.stopPropagation();
              setTitleAi(readSel());
              return;
            }
            // Enter that confirms an input method's composition (Chinese, Japanese…) stays in the title.
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === "Enter" || (e.key === "ArrowDown" && titleRef.current?.selectionStart === value.length)) {
              e.preventDefault();
              onEnter();
            }
          }}
          style={titleColor ? { color: titleColor, textShadow: whiteTitle ? "0 1px 14px rgb(0 0 0 / 0.4)" : "0 1px 12px rgb(255 255 255 / 0.5)" } : undefined}
          className={`block w-full resize-none overflow-hidden bg-transparent text-[40px] font-semibold leading-[1.12] outline-none ${titleColor ? "placeholder:text-current placeholder:opacity-55" : "text-heading placeholder:text-[color-mix(in_oklab,var(--color-ink-faint)_70%,transparent)]"} ${onCover ? "" : "mt-4"} ${style.font === "mono" ? "[font-family:var(--note-mono,var(--font-mono))] [font-size-adjust:ex-height_0.55] text-large-title tracking-[-0.02em]" : style.font === "rounded" ? "[font-family:var(--note-soft,var(--font-rounded))] [font-size-adjust:ex-height_0.52] tracking-[-0.02em]" : "[font-family:var(--note-serif,var(--font-serif))] [font-size-adjust:ex-height_0.45] tracking-[-0.012em]"}`}
          aria-describedby={readOnly ? `ro-${documentId}` : undefined}
        />
      </h1>
      {!readOnly && aiOn && titleSel && !titleAi ? <TitleAiPill anchor={titleRef.current} onOpen={() => setTitleAi(titleSel)} /> : null}
      {!readOnly && aiOn && titleAi ? (
        <TitleAi
          anchor={titleRef.current}
          documentId={documentId}
          title={value}
          range={titleAi}
          hasContent={hasContent}
          onClose={() => setTitleAi(null)}
          onApply={(next) => {
            const before = value;
            setTitleAi(null);
            setTitleSel(null);
            if (next === before) return;
            setValue(next);
            save(next);
            titleRef.current?.focus();
            toast.show("Title updated", {
              action: {
                label: "Undo",
                onClick: () => {
                  setValue(before);
                  save(before);
                },
              },
            });
          }}
        />
      ) : null}
      {readOnly ? (
        <p id={`ro-${documentId}`} className="sr-only">
          This document is read-only for you.
        </p>
      ) : null}
      {/* An untitled note with some writing: the AI can name it. */}
      {!readOnly && aiOn && hasContent && !value.trim() ? (
        <button
          type="button"
          disabled={suggesting}
          onClick={async () => {
            setSuggesting(true);
            try {
              const { text } = await write("title", { documentId });
              if (text && !pendingTitle.current?.trim()) {
                setValue(text);
                save(text);
              }
            } catch (e) {
              toast.show(errorMessage(e), { tone: "error" });
            } finally {
              setSuggesting(false);
            }
          }}
          className={`mt-2 inline-flex items-center gap-1.5 rounded-chip px-3 py-1 text-subheadline font-medium backdrop-blur-md transition-colors disabled:opacity-60 ${titleColor ? "bg-black/20 text-white hover:bg-black/30" : "bg-[var(--glass-hover)] text-ink hover:bg-[var(--glass-active)]"}`}
        >
          <AiIcon size={13} aria-hidden className={suggesting ? "animate-pulse motion-reduce:animate-none" : ""} />
          {suggesting ? "Thinking of a title…" : "Suggest a title"}
        </button>
      ) : null}
    </>
  );
  return (
    <header>
      {onCover ? (
        <div data-note-cover className="relative isolate flex min-h-40 items-end overflow-hidden rounded-t-chip border-b border-line/60 px-5 pb-6 pt-14 sm:min-h-48 sm:px-16">
          {/* The theme's image, toned in its own colour under the title so the title reads: darkened (multiply)
              with a deep shade of its key colour where the title is white, lightened (screen) with its page
              colour where the title is dark. */}
          <div aria-hidden data-cover-image="" className="absolute inset-0 -z-10" style={{ background: bg }} />
          {tone ? <div aria-hidden data-cover-tone={tone} className="absolute inset-0 -z-10" style={coverTone(tone, art ?? palette)} /> : null}
          <div className="w-full">{titleField}</div>
        </div>
      ) : (
        <>
          <div className="h-10" aria-hidden />
          <div className={iphone ? "px-[28px] [@media(orientation:landscape)]:px-16" : "px-5 sm:px-16"}>{titleField}</div>
        </>
      )}
      <div className={iphone ? "px-[28px] [@media(orientation:landscape)]:px-16" : "px-5 sm:px-16"}>
        <div className={onCover ? "mb-2 mt-4" : "mb-4 mt-1"} />
      </div>
    </header>
  );
}

function ConflictBanner({ documentId, onResolvedAll }: { documentId: string; /** The last conflict was settled from here: focus goes back to its block. */ onResolvedAll: (blockId: string) => void }) {
  const { engine } = useAppState();
  const conflicts = useEngineSelector(engine, (s) => s.conflicts.filter((c) => c.documentId === documentId), sameItems);
  const [openId, setOpenId] = useState<string | null>(conflicts[0]?.id ?? null);
  const shown = conflicts.find((x) => x.id === openId) ?? conflicts[0];
  // The other version as it is now (it may have been edited again since the conflict began): what
  // "Keep theirs" keeps, and what "Keep mine" replaces.
  const live = useEngineSelector(engine, (s) => (shown ? s.blocks[shown.blockId] : undefined));
  const sectionRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef(false);
  // After settling one of several, focus goes to the next one's heading (not lost to the page).
  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    headingRef.current?.focus();
  }, [shown?.id]);
  if (!shown || !engine) return null;
  const c = shown;
  const theirs = live && !live.deleted ? live.block : c.server;
  const text = (b: WireBlock | null) =>
    b ? (b.text.length ? b.text.map((n) => (n.type === "text" ? n.text : n.type === "mention" ? `@${n.label}` : n.type === "date" ? n.date : n.label)).join("") : `(${b.type} block)`) : "(deleted)";
  const resolve = (choice: "mine" | "theirs" | "both", rank?: string) => {
    const hadFocus = sectionRef.current?.contains(document.activeElement) ?? false;
    engine.resolveConflict(c.id, choice, rank);
    if (!hadFocus) return;
    if (conflicts.length === 1) onResolvedAll(c.blockId);
    else focusNext.current = true;
  };
  const keepBoth = () => {
    const blocks = engine.documentBlocks(documentId);
    const server = blocks.find((b) => b.id === c.blockId) ?? c.server;
    const rank = server ? rankForPosition(blocks, server.parentId, server.id) : undefined;
    resolve("both", rank);
  };
  // Not an alert: the sync status already announces conflicts.
  return (
    <section ref={sectionRef} aria-labelledby={`conflict-${c.id}`} className="mx-5 mb-5 rounded-chip bg-plum-soft p-4 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--color-plum)_30%,transparent)] sm:mx-16">
      <h2 ref={headingRef} id={`conflict-${c.id}`} tabIndex={-1} className="text-subheadline font-semibold text-plum-ink outline-none">
        {conflicts.length === 1 ? "This block was changed in two places" : `${conflicts.length} blocks were changed in two places`}
      </h2>
      <p className="mt-1 text-subheadline text-ink">Both versions are kept. Nothing is lost until you choose.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="ui-card rounded-control p-3">
          <p className="ui-caps">{c.reason === "deleted" ? "Deleted elsewhere" : c.reason === "edited" ? "Edited elsewhere" : "Version from elsewhere"}</p>
          <p className="mt-1 whitespace-pre-wrap text-subheadline">{c.reason === "deleted" ? "Someone deleted this block." : text(theirs)}</p>
        </div>
        <div className="ui-card rounded-control p-3 shadow-[var(--shadow-edge),var(--shadow-resting),0_0_0_2px_color-mix(in_oklab,var(--color-ember)_45%,transparent)]">
          <p className="ui-caps">{c.reason === "edited" ? "You deleted it" : "Your version"}</p>
          <p className={`mt-1 whitespace-pre-wrap text-subheadline ${c.reason === "edited" ? "text-muted line-through" : ""}`}>{text(c.client)}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {c.reason === "edited" ? (
          <>
            <Button variant="primary" onClick={() => resolve("theirs")}>
              Keep it
            </Button>
            <Button onClick={() => resolve("mine")}>
              Delete anyway
            </Button>
          </>
        ) : (
          <>
            <Button variant="primary" onClick={() => resolve("mine")}>
              Keep mine
            </Button>
            <Button onClick={() => resolve("theirs")}>
              Keep theirs
            </Button>
          </>
        )}
        {c.reason !== "deleted" && c.reason !== "edited" ? (
          <Button onClick={keepBoth}>
            Keep both
          </Button>
        ) : null}
        {conflicts.length > 1 ? (
          <Select aria-label="Choose conflict" value={c.id} onChange={(e) => setOpenId(e.target.value)} className="ml-auto h-8 ui-raised rounded-chip px-3 text-footnote">
            {conflicts.map((x, i) => (
              <option key={x.id} value={x.id}>
                Conflict {i + 1}
              </option>
            ))}
          </Select>
        ) : null}
      </div>
    </section>
  );
}

/** A note's links in a note's foot on the iPhone: a full-width row with the other note's title (and a line of it). */
const PAPER_ROW =
  "flex min-h-11 items-center gap-3 border-b border-[color-mix(in_oklab,var(--color-heading)_10%,transparent)] py-2.5 text-ink last:border-b-0 active:opacity-60";

function Backlinks({ documentId, paper = false }: { documentId: string; paper?: boolean }) {
  // The last answer kept on this device draws at once on a revisit, so the list doesn't pop in at the note's end.
  const data = useOfflineQuery(api.documents.backlinks, { documentId });
  if (!data || (!data.linked.length && !data.unlinked.length)) return null;
  if (paper) {
    // On the note's own paper (the iPhone): plain lists in the theme's colours, each row a full-width target.
    const group = (id: string, title: string, rows: { id: string; title: string; excerpt?: string }[]) => (
      <section aria-labelledby={id} className="mt-8">
        <h2 id={id} className="ui-caps pb-1 text-muted">{title}</h2>
        <ul>
          {rows.map((l) => (
            <li key={l.id}>
              <AppLink href={`/d/${l.id}`} className={PAPER_ROW}>
                <FileText size={17} aria-hidden className="flex-none text-muted" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-medium text-heading">{l.title || "Untitled"}</span>
                  {l.excerpt ? <span className="block truncate text-footnote text-muted">{l.excerpt}</span> : null}
                </span>
                <ChevronRight size={16} aria-hidden className="flex-none text-muted" />
              </AppLink>
            </li>
          ))}
        </ul>
      </section>
    );
    return (
      <>
        {data.linked.length ? group("backlinks-title", "Linked from", data.linked) : null}
        {data.unlinked.length ? group("mentions-title", "Mentioned in", data.unlinked) : null}
      </>
    );
  }
  return (
    // A frosted card under the note (like Suggestions), so it reads on any theme's background.
    <section aria-labelledby="backlinks-title" className="ui-pop mx-auto mt-4 max-w-[calc(var(--editor-width)+8rem)] p-2">
      {data.linked.length ? (
        <>
          <h2 id="backlinks-title" className="ui-caps px-1.5 pb-1 pt-1">
            Linked from
          </h2>
          <ul className="mt-2 space-y-1">
            {data.linked.map((l) => (
              <li key={l.id}>
                <AppLink href={`/d/${l.id}`} className="flex items-baseline gap-2 rounded-chip px-2 py-1.5 text-ink hover:bg-[var(--glass-hover)]">
                  <FileText size={14} aria-hidden className="flex-none text-muted" />
                  <span className="font-medium">{l.title || "Untitled"}</span>
                  <span className="truncate text-footnote text-muted">{l.excerpt}</span>
                </AppLink>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {data.unlinked.length ? (
        <>
          <h3 id={data.linked.length ? undefined : "backlinks-title"} className={`ui-caps px-1.5 pb-1 ${data.linked.length ? "mt-3" : "pt-1"}`}>Mentioned in</h3>
          <ul className="mt-2 space-y-1">
            {data.unlinked.map((l) => (
              <li key={l.id}>
                <AppLink href={`/d/${l.id}`} className="flex items-baseline gap-2 rounded-chip px-2 py-1.5 text-ink hover:bg-[var(--glass-hover)]">
                  <FileText size={14} aria-hidden className="flex-none text-muted" />
                  <span className="font-medium">{l.title || "Untitled"}</span>
                </AppLink>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}

/** The page's actions, shown in the "…" menu and in Info → Actions. */
function useDocumentActions({
  documentId,
  starred,
  archived,
  inTrash,
  kind,
  canManage,
  onHistory,
  onToggleEditors,
  showingEditors,
  onComments,
  onInfo,
  onRelated,
  onDelete,
  onMove,
  onMoveToVault,
  onCopyTo,
  onFind,
  onExport,
  onPresent,
  canMove,
  reviewCards,
  readImages,
}: {
  documentId: string;
  /** Cards to review now in this note, when it has any cards (opens Reviews for this note). */
  reviewCards?: number;
  starred: boolean;
  archived: boolean;
  inTrash: boolean;
  kind: string;
  canManage: boolean;
  /** Opens version history (absent for people who can't edit the page). */
  onHistory?: () => void;
  /** Turns "Show editors" on or off (absent for people who can't edit the page). */
  onToggleEditors?: () => void;
  showingEditors?: boolean;
  /** Opens comments (only when the page sidebar, which has a Comments tab, isn't showing). */
  onComments?: () => void;
  /** Opens the page's Info panel (words, dates, backlinks…). */
  onInfo?: () => void;
  /** Opens the page's Related panel (related notes, duplicates, contradictions). */
  onRelated?: () => void;
  onDelete: () => void;
  onMove: () => void;
  /** Opens "Move to the Vault?" (absent where there's no Vault, or for people who can't manage the note). */
  onMoveToVault?: () => void;
  /** Opens Move or copy to workspace (absent when there's nowhere else to take it). */
  onCopyTo?: () => void;
  /** Opens the find & replace bar (absent until the editor is ready). */
  onFind?: () => void;
  /** Opens the Export dialog (Markdown, web page, PDF). */
  onExport: () => void;
  /** Presents the note as slides (absent until the note is ready). */
  onPresent?: () => void;
  /** Whether Move… can do anything here (file it in a folder, or nest it under a page). */
  canMove: boolean;
  /** "Make text in images searchable": Foli AI reads the note's images (useFileText), when there are any to read. */
  readImages?: { count: number; run: () => void; busy: boolean } | null;
}): Omit<NoteMenuParts, "settings"> {
  const setStarred = useOptimisticMutation(api.documents.setStarred, starSet);
  const setArchived = useOptimisticMutation(api.documents.setArchived, archivedSet);
  const trash = useOptimisticMutation(api.documents.moveToTrash, trashed);
  const restore = useOptimisticMutation(api.documents.restoreFromTrash, restored);
  const duplicate = useDuplicateNote();
  const toast = useToast();
  const { navigate } = useAppRouter();
  // Foli DNA of this note, wherever the map is (a library on this device has it without Related notes).
  const canDna = useCanCall(api.aiGraph.graph);
  // Several places (docs/MULTI_ACCOUNT_PLAN.md §7.3): another account, or the library on this device.
  const places = usePlaces();
  const elsewhere = placesAvailable() && places.places.some((p) => p.id !== places.current);
  const act = (p: Promise<unknown>, msg: string, undo?: () => void) =>
    p.then(() => toast.show(msg, undo ? { action: { label: "Undo", onClick: undo } } : undefined), (e) => toast.show(errorMessage(e), { tone: "error" }));
  if (inTrash) {
    return {
      top: [
        { label: "Restore from Trash", icon: <Undo2 size={14} />, onSelect: () => void act(restore({ documentId }), "Restored") },
        { label: "Delete permanently…", icon: <Trash2 size={14} />, danger: true, onSelect: onDelete },
      ],
      connections: [],
      history: [],
      moveCopy: [],
      shareExport: [],
      end: [],
    };
  }
  const item = (on: unknown, it: MenuItem): MenuItem[] => (on ? [it] : []);
  return {
    top: [
      starred
        ? { label: "Remove bookmark", icon: <BookmarkOff size={14} />, onSelect: () => void act(setStarred({ documentId, starred: false }), "Bookmark removed") }
        : { label: "Bookmark", icon: <Bookmark size={14} />, onSelect: () => void act(setStarred({ documentId, starred: true }), "Bookmarked") },
      ...item(onComments, { label: "Comments", icon: <MessageSquare size={14} />, onSelect: () => onComments?.() }),
      ...item(onInfo, { label: "Info", icon: <Info size={14} />, onSelect: () => onInfo?.() }),
      ...item(onFind, { label: canManage ? "Find and replace…" : "Find in note…", icon: <Search size={14} />, shortcut: canManage ? "⌘⌥F" : "⌘F", onSelect: () => onFind?.() }),
      // The note's own extras, where it has them: its flashcards to review, its images for Foli AI to read.
      ...item(reviewCards !== undefined, { label: reviewCards ? `Review ${cardCount(reviewCards)} in this note` : "Review this note’s cards", icon: <Layers size={14} />, onSelect: () => navigate(`/review?note=${documentId}`) }),
      ...(readImages
        ? [{ label: "Make text in images searchable", icon: <ScanText size={14} />, description: `Foli AI reads ${readImages.count === 1 ? "1 image" : `${readImages.count} images`}. Uses AI credits.`, disabled: readImages.busy, onSelect: readImages.run }]
        : []),
    ],
    connections: [
      ...item(onRelated, { label: "Related notes", icon: <Waypoints size={14} />, onSelect: () => onRelated?.() }),
      // Wherever the map is (a library on this device has it without Related notes).
      ...item(canDna && kind !== "template", { label: "Foli DNA", icon: <Waypoints size={14} />, onSelect: () => navigate(`/graph?note=${documentId}`) }),
    ],
    history: [
      ...item(onHistory, { label: "Version history…", icon: <History size={14} />, onSelect: () => onHistory?.() }),
      ...item(onToggleEditors, { label: showingEditors ? "Hide editors" : "Show editors", icon: <Users size={14} />, onSelect: () => onToggleEditors?.() }),
    ],
    moveCopy: [
      { label: "Move…", icon: <FolderInput size={14} />, disabled: !canMove, onSelect: onMove },
      ...item(onCopyTo, { label: MOVE_OR_COPY_LABEL, icon: <CopyPlus size={14} />, onSelect: () => onCopyTo?.() }),
      { label: "Duplicate", icon: <Copy size={14} />, onSelect: () => void duplicate({ documentId }).then((d) => navigate(`/d/${d.id}`), (e) => toast.show(errorMessage(e), { tone: "error" })) },
      ...item(elsewhere, { label: "Move to another place…", icon: <ArrowRightLeft size={14} />, onSelect: () => openMovePlaces({ folders: [], notes: [documentId] }) }),
      ...item(onMoveToVault, { label: "Move to the Vault…", icon: <Lock size={14} />, onSelect: () => onMoveToVault?.() }),
    ],
    shareExport: [
      { label: "Export…", icon: <Download size={14} />, onSelect: onExport },
      ...item(onPresent, { label: "Present", icon: <Presentation size={14} />, shortcut: "⌘⌥P", onSelect: () => onPresent?.() }),
      ...item(kind !== "template", { label: "Save as template", icon: <LayoutTemplate size={14} />, onSelect: () => void act(duplicate({ documentId, asTemplate: true }), "Saved to Templates") }),
    ],
    end: [
      archived
        ? { label: "Unarchive", icon: <ArchiveRestore size={14} />, onSelect: () => void act(setArchived({ documentId, archived: false }), "Moved out of Archive") }
        : { label: "Archive", icon: <Archive size={14} />, disabled: !canManage, onSelect: () => void act(setArchived({ documentId, archived: true }), "Archived", () => void setArchived({ documentId, archived: false })) },
      {
        label: "Move to Trash",
        icon: <Trash2 size={14} />,
        danger: true,
        disabled: !canManage,
        onSelect: () => void act(trash({ documentId }), "Moved to Trash", () => void restore({ documentId })),
      },
    ],
  };
}

