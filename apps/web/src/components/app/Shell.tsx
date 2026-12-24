"use client";

import { ColumnsCornerButtons } from "./SidebarMenu";
import { useColumnsList, useNoteColumnsActive } from "@/lib/app/useNoteColumns";
import { createContext, Fragment, lazy, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@/lib/convex/queries";
import { useOfflineQuery } from "@/lib/sync/queryCache";
import { ChevronLeft, ChevronRight, GripVertical, PanelLeft, Plus, X } from "lucide-react";
import { usePane } from "@/lib/app/panes";
import { useFloating } from "@/lib/app/floatContext";
import { api } from "@/lib/convex/api";
import { useAppRouter } from "@/lib/app/router";
import { useAppState } from "@/lib/app/state";
import { useGuestReadOnly } from "@/lib/app/guest";
import { NativeTabsProvider, TabsProvider, openNextInNewTab, useViewTab, useWarmTabs } from "@/lib/app/tabs";
import { setFloatOpenMain } from "@/lib/app/float";
import { NotePanes } from "./NotePanes";
import { useLocalStorage } from "@/lib/hooks/useEngine";
import { localDb } from "@/lib/sync/db";
import { TEST_HOOKS } from "@/lib/testHooks";
import { useDocumentTitle } from "@/lib/hooks/useTitle";
import { useMediaQuery } from "@/lib/hooks/useMediaQuery";
import { IconButton } from "@/components/ui/Button";
import { Sidebar } from "./Sidebar";
import { RouteView } from "./RouteView";
import { TabStrip } from "./TabStrip";
import { CommandPalette } from "./CommandPalette";
import { AppContextMenu } from "./AppContextMenu";
import { FolderDropLayer } from "./FolderDropLayer";
import { AskAiChat } from "@/components/ai/AskAiChat";
import { AI_FOCUS_EVENT } from "@/components/ai/chat/events";
import { useAiAccess } from "@/components/ai/useAi";
import { OutboxRefusals, SyncStatus } from "./SyncStatus";
import { useCreateDocument } from "./useCreateDocument";
import { captureTemplateFromUrl, clearPendingTemplate, pendingTemplate } from "@/lib/pendingTemplate";
import { DesktopBridge, DesktopFeeds } from "./DesktopBridge";
import { DesktopCapabilities } from "./DesktopCapabilities";
import { PlaceRunners } from "@/components/places/PlaceRunners";
import { MovePlacesHost } from "@/components/places/MovePlaces";
import { NativeBridge } from "./NativeBridge";
import { DeviceCopyRunner } from "./DeviceCopyRunner";
import { displayCornerRadius, useIpadLayout, useIpadNativeWide, useIphoneApp } from "@/lib/iphone";
import { inAndroidApp, nativeApp, nativeChrome } from "@/lib/nativeApp";
import { NativeGate } from "@/lib/engine/NativeGate";
import { WEB_SETTINGS_SECTIONS } from "@/lib/engine/webSettings";
import { useEditorZoom } from "@/lib/editorZoom";
import { useScrollActivity } from "@/lib/scrollActivity";
import { loadDocumentView, loadedDocumentView } from "@/lib/app/noteView";
import { IphoneShell, IphoneScreen } from "@/components/iphone/lazy";
import { installPlatformMarks, os, useFold, usesCommandKey } from "@/lib/platform";
import { installInputModality } from "@/components/iphone/chrome";
import { MacCommands } from "./MacCommands";
import { installPressRipple } from "@/lib/android/ripple";
import { inMacApp } from "@/lib/desktop/mac";
import type { IphoneScreenOptions } from "@/components/iphone/Screen";

// Quick add (and its plain-words dates, chrono-node, the largest library the first screen would otherwise
// read) loads the first time it's opened, then stays (docs/IOS_PERFORMANCE.md, "Startup").
// The sidebar of a fold's split following the hinge (iPadOS's sidebar curve).
const FOLD_SIDEBAR_TRANSITION = "width 260ms cubic-bezier(0.32, 0.72, 0, 1), margin-right 260ms cubic-bezier(0.32, 0.72, 0, 1)";

const QuickAddTask = lazy(() => import("./QuickAddTask").then((m) => ({ default: m.QuickAddTask })));

export interface ShellValue {
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  inspectorOpen: boolean;
  setInspectorOpen: (open: boolean) => void;
  openPalette: () => void;
  /** Quick add task; `due` starts it on a day (YYYY-MM-DD). Safe to pass as a click handler. */
  openQuickAdd: (opts?: { due?: string }) => void;
  isNarrow: boolean;
  /** The sidebar is a modal drawer (phone widths) rather than a column. */
  drawerMode: boolean;
  /**
   * On a document page the app navigation gives way to the page's own sidebar (contents, tasks,
   * attachments, find). The page renders it into this element with a portal.
   */
  sidebarSlot: HTMLElement | null;
  /** On a page, the left sidebar shows the page's tools ("document", default) or the app folders. */
  docSidebarMode: "document" | "folders";
  setDocSidebarMode: (mode: "document" | "folders") => void;
  /** Focus mode hides both sidebars. */
  focusMode: boolean;
  setFocusMode: (on: boolean) => void;
  /**
   * The ambient light behind the glass chrome: a CSS background (a note's theme image), or null for neutral;
   * `tone` says whether it reads dark ("deep") or light, so the chrome over it stays readable.
   */
  setAmbient: (css: string | null, tone?: "deep" | "light" | null) => void;
  /** Opens Ask AI (⌘J), optionally with a question typed in, or about one folder's notes. */
  openAsk: (question?: string, folder?: { id: string; name: string }) => void;
  /** The open note takes AI requests (⌘J, Ask AI, the palette) into its AI sidebar; null when it leaves. */
  setNoteAi: (open: ((request: { view: "note" | "all"; question?: string }) => void) | null) => void;
}

export const ShellContext = createContext<ShellValue | null>(null);

/** Id of the narrow-screen navigation drawer (referenced by the toggle's aria-controls). */
export const DRAWER_ID = "folevi-nav-drawer";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.closest("[inert]") && el.getClientRects().length > 0);
}

/**
 * Narrow-screen navigation drawer: a modal dialog. Focus moves in on open, Tab/Shift+Tab stay inside,
 * Escape (or the scrim) closes it, and focus returns to whatever opened it.
 */
function NavDrawer({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // The latest onClose, so the effect below runs once per opening: re-running it (a new onClose after a
  // re-render) would record an element inside the drawer as the opener and lose the focus return.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  // A layout effect: it runs before the browser's focus fix-up blurs the opener (the page behind the drawer
  // turns inert in the same commit). A passive effect would see <body> as the opener in production builds.
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const active = document.activeElement;
    const opener = active instanceof HTMLElement && active !== document.body && !root.contains(active) ? active : null;
    (focusables(root)[0] ?? root).focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables(root);
      if (!items.length) {
        e.preventDefault();
        root.focus();
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !root.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !root.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      // Return focus to the opener when it is still on screen, else to the (re-mounted) sidebar toggle,
      // else to the main region.
      const restore = () => {
        const target =
          opener && opener.isConnected && opener.getClientRects().length && !opener.closest("[inert]")
            ? opener
            : (document.querySelector<HTMLElement>("[data-drawer-toggle]") ?? document.getElementById("main"));
        target?.focus({ preventScroll: true });
        return target;
      };
      // The page behind the drawer may still be inert in this commit; try again on the next frame.
      const target = restore();
      requestAnimationFrame(() => {
        if (document.activeElement !== target) restore();
      });
    };
  }, []);
  return (
    <div ref={ref} id={DRAWER_ID} role="dialog" aria-modal="true" aria-label="Navigation" tabIndex={-1} className="fixed inset-0 z-40 flex outline-none">
      <div className="ui-pop ui-drawer-panel h-full w-[min(86vw,320px)] animate-[folio-settle_200ms_var(--ease-folio)] rounded-none motion-reduce:animate-none">
        {children}
      </div>
      <button type="button" aria-label="Close sidebar" className="flex-1 bg-[var(--color-scrim)] backdrop-blur-[2px]" onClick={onClose} />
    </div>
  );
}
export function useShell(): ShellValue {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error("useShell outside Shell");
  return ctx;
}

export function Shell() {
  // The editor's text size on this device, on every page (it used to apply only while Settings > Appearance was open).
  useEditorZoom();
  // Thin scroll bars, the knob shown while an area scrolls (globals.css).
  useScrollActivity();
  // Android's press ripple, inside the Android app (the owner's light Android touches, 2026-11-24).
  useEffect(() => (inAndroidApp() ? installPressRipple() : undefined), []);
  // The native apps draw the frame themselves (docs/NATIVE_APP_PLAN.md section 8): only the note page and the
  // engine. (Fixed for the page's life: the host marks it before the first paint.)
  if (nativeChrome()) return <NativeContentShell />;
  return <WebShell />;
}

// The note page's code, as RouteView loads it (handed over at once when it's already here).
const NativeDocumentView = lazy(() => {
  const ready = loadedDocumentView();
  if (ready) return { then: (resolve: (m: { default: typeof ready }) => void) => resolve({ default: ready }) } as unknown as Promise<{ default: typeof ready }>;
  return loadDocumentView().then((m) => ({ default: m.DocumentView }));
});
const NativeReviewView = lazy(() => import("@/components/views/ReviewView").then((m) => ({ default: m.ReviewView })));
const NativeGraphView = lazy(() => import("@/components/views/GraphView").then((m) => ({ default: m.GraphView })));
// The technical Settings sections (Webhooks, API tokens, Connected apps, AI export, Data) stay web pages.
const NativeSettingsView = lazy(() => import("@/components/views/SettingsView").then((m) => ({ default: m.SettingsView })));
// The bridge host, with every live view and command native can ask for: only native chrome mode runs it, so
// the website never loads it; in the apps its code starts loading with this module, before anything renders.
const loadEngineHost = () => import("@/lib/engine/EngineHost").then((m) => ({ default: m.EngineHost }));
if (typeof window !== "undefined" && nativeChrome()) void loadEngineHost();
const EngineHost = lazy(loadEngineHost);

const noop = () => undefined;

/**
 * Native chrome mode: the providers (above, in ProductApp and the gates), the bridge host (EngineHost) and, only
 * while native shows one, a note, Reviews or Graph, with no sidebar, tab strip, iPhone frame, palette, floating
 * Foli AI or dialogs (the native app has its own). Anything else is the idle state: nothing drawn.
 */
// Fixed for the page's life, as the marker is.
const macFrame = typeof window !== "undefined" && nativeChrome()?.platform === "macos";

function NativeContentShell() {
  const { route } = useAppRouter();
  const { profile, context } = useAppState();
  // The note's tools panel opens with every note until it's closed, and a close is remembered (the owner,
  // 2026-11-18), as the website's Shell keeps it.
  const [inspectorOpen, setInspectorOpen] = useLocalStorage("folevi:inspector-open", true);
  const isNarrow = useMediaQuery("(max-width: 767px)");
  const noteAi = useRef<((request: { view: "note" | "all"; question?: string }) => void) | null>(null);
  const setNoteAi = useCallback((open: ((request: { view: "note" | "all"; question?: string }) => void) | null) => {
    noteAi.current = open;
  }, []);
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-native-chrome", "");
    // Folevi for Mac's native look (docs/MAC_NATIVE_LOOK.md): the page sits straight on the window's native card.
    if (macFrame) document.documentElement.setAttribute("data-mac-native", "");
  }, []);
  // The iPad's wide layout has the same look (the owner, 2026-11-19): its own marker, set while the window is wide
  // enough for it (under 700 pt the iPad shows the phone's layout, whose page keeps its own look).
  const ipadNative = useIpadNativeWide();
  useLayoutEffect(() => {
    if (!ipadNative) return;
    document.documentElement.setAttribute("data-ipad-native", "");
    // Focus rings only while a keyboard moves focus, never left behind by a tap (globals.css, data-input).
    const stopModality = installInputModality();
    return () => {
      document.documentElement.removeAttribute("data-ipad-native");
      stopModality();
    };
  }, [ipadNative]);
  // An iPhone (marker platform "ios"): the phone page layout and its styles (globals.css, editor-phone.css).
  const iphone = useIphoneApp();
  useLayoutEffect(() => {
    if (!iphone) return;
    const root = document.documentElement;
    root.dataset.iphone = "";
    // Folevi for iPhone's native look (the owner, 2026-11-19): the native frame draws system chrome, and the note
    // page's own interface (its menus, popovers, dialogs) follows in the system font (globals.css).
    root.dataset.iphoneNative = "";
    const corner = displayCornerRadius();
    if (corner) root.style.setProperty("--iphone-sheet-bottom", `${Math.max(28, corner - 8)}px`);
    return () => {
      delete root.dataset.iphone;
      delete root.dataset.iphoneNative;
      root.style.removeProperty("--iphone-sheet-bottom");
    };
  }, [iphone]);
  // The note page's code starts loading at once: the first note native opens should not wait for it.
  useEffect(() => {
    void loadDocumentView();
  }, []);
  const value = useMemo<ShellValue>(
    () => ({
      sidebarOpen: false,
      toggleSidebar: noop,
      inspectorOpen,
      setInspectorOpen,
      openPalette: noop,
      openQuickAdd: noop,
      isNarrow,
      drawerMode: isNarrow,
      sidebarSlot: null,
      docSidebarMode: "document",
      setDocSidebarMode: noop,
      focusMode: !inspectorOpen,
      setFocusMode: noop,
      setAmbient: noop,
      openAsk: () => noteAi.current?.({ view: "note" }),
      setNoteAi,
    }),
    [inspectorOpen, isNarrow, setNoteAi],
  );
  const content =
    route.name === "doc" ? (
      // The Mac: a note, or notes joined side by side, as on the web (the iPhone shows one note).
      macFrame ? (
        <NotePanes documentId={route.id} render={(id) => <NativeDocumentView key={id} documentId={id} />} />
      ) : (
        <NativeDocumentView key={route.id} documentId={route.id} />
      )
    ) : route.name === "review" ? (
      <NativeReviewView />
    ) : route.name === "graph" ? (
      <NativeGraphView />
    ) : route.name === "settings" && WEB_SETTINGS_SECTIONS.has(route.section) ? (
      <NativeSettingsView section={route.section} />
    ) : null;
  const Tabs = macFrame ? NativeTabsProvider : TabsProvider;
  return (
    <Tabs accountKey={profile.id} workspaceId={context.kind === "workspace" ? context.workspaceId : null}>
      <ShellContext.Provider value={value}>
        <div data-native-content="" className="ui-canvas flex h-dvh min-h-0 flex-col overflow-hidden text-ink">
          <Suspense fallback={null}>{content}</Suspense>
        </div>
        <Suspense fallback={null}>
          <EngineHost />
        </Suspense>
        {/* The app is up: no gate screen for native to show. */}
        <NativeGate gate={null} />
        <NativeBridge />
        {/* The Mac's native frame: the Dock badge, notifications, the menu bar's recent notes and save state,
            Spotlight, Share, Print and notes dragged out (the iPhone's are NativeBridge's). */}
        {macFrame ? (
          <>
            <DesktopFeeds />
            <DesktopCapabilities />
          </>
        ) : null}
        <PlaceRunners />
        {/* Every note of the place kept on this device (Settings > This device, device.storage). */}
        <DeviceCopyRunner />
        <OutboxRefusals />
      </ShellContext.Provider>
    </Tabs>
  );
}

function WebShell() {
  const { route, navigate, search } = useAppRouter();
  // A note floating in Chrome's Picture-in-Picture window opens here, in a tab of its own (lib/app/float.ts).
  useEffect(() => {
    setFloatOpenMain((path) => {
      if (path.startsWith("/d/")) openNextInNewTab();
      navigate(path);
    });
    return () => setFloatOpenMain(null);
  }, [navigate]);
  const [collapsed, setCollapsed] = useLocalStorage("folevi:sidebar-collapsed", false);
  const [width, setWidth] = useLocalStorage("folevi:sidebar-width", 248);
  // Open by default (each note opens on Foli AI, or Insert with it off); a close is remembered (the owner, 2026-11-18).
  const [inspectorPref, setInspectorPref] = useLocalStorage("folevi:inspector-open", true);
  // The iPhone app has its own interface (components/iphone): a navigation stack and a floating tab bar.
  const iphone = useIphoneApp();
  // (Under 700 px the phone interface takes over, so the drawer is only for the old native chrome's note page.)
  const isNarrow = iphone;
  const isMedium = useMediaQuery("(max-width: 1199px)");
  useLayoutEffect(() => {
    if (!iphone) return;
    const root = document.documentElement;
    root.dataset.iphone = "";
    // A floating sheet's bottom corners: the screen's own corner less the sheet's 8 px inset (globals.css).
    const corner = displayCornerRadius();
    if (corner) root.style.setProperty("--iphone-sheet-bottom", `${Math.max(28, corner - 8)}px`);
    return () => {
      delete root.dataset.iphone;
      root.style.removeProperty("--iphone-sheet-bottom");
    };
  }, [iphone]);
  // <html data-form, data-shell, data-os, data-touch, data-fold> follow the window (lib/platform.ts).
  useLayoutEffect(() => installPlatformMarks(), []);
  // A touch device with room for the sidebar (the iPad, an Android tablet or open foldable, a tablet's browser):
  // <html data-tablet> gives the desktop layout its touch look (globals.css); data-ipad also on Apple's.
  const ipad = useIpadLayout();
  useLayoutEffect(() => {
    if (!ipad) return;
    const root = document.documentElement;
    root.dataset.tablet = "";
    if (os() === "ios") root.dataset.ipad = "";
    // Keyboard hints (⌘K) show only while a hardware keyboard is attached: the app says so (bridge.js,
    // data-hardware-keyboard). An older app doesn't, and then the first key pressed with ⌘, ⌃ or ⌥ (which
    // the on-screen keyboard has none of) or Tab says one is there.
    const onKey = (e: KeyboardEvent) => {
      if (root.hasAttribute("data-keyboard-known")) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.key === "Tab") root.setAttribute("data-hardware-keyboard", "");
    };
    window.addEventListener("keydown", onKey, true);
    // Focus rings only while a keyboard moves focus, never left behind by a tap (globals.css, data-input).
    const stopModality = installInputModality();
    return () => {
      delete root.dataset.tablet;
      delete root.dataset.ipad;
      window.removeEventListener("keydown", onKey, true);
      stopModality();
    };
  }, [ipad]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  // Mounted from its first opening on (it keeps its draft and closing animation from then).
  const [quickAddUsed, setQuickAddUsed] = useState(false);
  if (quickAddOpen && !quickAddUsed) setQuickAddUsed(true);
  const [quickAddDue, setQuickAddDue] = useState<string | undefined>(undefined);
  const [ambient, setAmbientCss] = useState<string | null>(null);
  const [ambientTone, setAmbientTone] = useState<"deep" | "light" | null>(null);
  const setAmbient = useCallback((css: string | null, tone: "deep" | "light" | null = null) => {
    setAmbientCss(css);
    setAmbientTone(css ? tone : null);
  }, []);
  // A dark note theme in light mode (or a light one in dark mode) gets a stronger veil (globals.css, data-ambient).
  useEffect(() => {
    const root = document.documentElement;
    if (ambientTone) root.dataset.ambient = ambientTone;
    else delete root.dataset.ambient;
    return () => {
      delete root.dataset.ambient;
    };
  }, [ambientTone]);
  const [askOpen, setAskOpen] = useState<{ q?: string; folder?: { id: string; name: string } } | null>(null);
  // On a note, AI opens in its right sidebar (DocumentView registers here); elsewhere, the floating chat.
  const noteAi = useRef<((request: { view: "note" | "all"; question?: string }) => void) | null>(null);
  const setNoteAi = useCallback((open: ((request: { view: "note" | "all"; question?: string }) => void) | null) => {
    noteAi.current = open;
  }, []);
  const ai = useAiAccess();
  const aiOn = ai.on;
  const aiOnRef = useRef(aiOn);
  aiOnRef.current = aiOn;
  const createDocument = useCreateDocument();
  // The last answer kept on this device first, so a server banner doesn't arrive late and push the app down.
  const settings = useOfflineQuery(api.settings.status, {});
  const { profile, context } = useAppState();
  const [sidebarSlot, setSidebarSlot] = useState<HTMLElement | null>(null);
  const [docSidebarMode, setDocSidebarModePref] = useLocalStorage<"document" | "folders">("folevi:doc-sidebar-mode", "document");
  // A note open in a list's column keeps the app's sidebar: the list beside it is what you browse (docs/NOTE_COLUMNS.md).
  const columns = useColumnsList();
  const pageSidebar = route.name === "doc" && docSidebarMode === "document" && !iphone && !columns;
  const columnsOn = useNoteColumnsActive();

  // "Use this template" on folevi.com: open the picked template as a new page, once, as soon as the app can
  // create pages (after onboarding; straight away for someone already signed in, via ?template=).
  const templateOpened = useRef(false);
  useEffect(() => {
    if (templateOpened.current) return;
    captureTemplateFromUrl();
    const pending = pendingTemplate();
    if (!pending) return;
    templateOpened.current = true;
    void createDocument({ title: pending.name, templateId: `builtin:${pending.key}` }).then((id) => {
      if (id) clearPendingTemplate();
      else templateOpened.current = false; // not ready yet; try again when it is
    });
  }, [createDocument]);

  useEffect(() => setDrawerOpen(false), [route]);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  // A window under 1000px wide (a tablet, a narrow window) starts with the sidebar folded away, so the page gets
  // the room (at 820 it left one and a half note cards). ⌘\ or the sidebar button opens it; it folds again the
  // next time the window narrows. The saved choice (collapsed) is for wider windows and stays untouched.
  const tight = useMediaQuery("(max-width: 999px)") && !ipad && !isNarrow;
  // A foldable partly open like a book (an iPhone Duo, an Android foldable): the sidebar takes the first half.
  const foldLine = useFold();
  const foldSplit = ipad && foldLine?.orientation === "vertical" && foldLine.start > 240;
  const [tightOpen, setTightOpen] = useState(false);
  useEffect(() => setTightOpen(false), [tight]);
  const sidebarOpen = isNarrow ? drawerOpen : tight ? tightOpen : !collapsed;
  // On the iPad the sidebar slides in and out (iPadOS's sidebar), the page moving with it: while it slides out it
  // stays drawn, inert, over the page (which already has its full width), and goes once it's out of sight.
  const sidebarShown = sidebarOpen || foldSplit;
  const [sidebarLeaving, setSidebarLeaving] = useState(false);
  const [sidebarShownBefore, setSidebarShownBefore] = useState(sidebarShown);
  if (sidebarShownBefore !== sidebarShown) {
    setSidebarShownBefore(sidebarShown);
    setSidebarLeaving(ipad && !sidebarShown);
  }
  const sidebarGoing = sidebarLeaving && ipad && !isNarrow && !sidebarShown;
  const sidebarPanel = useRef<HTMLDivElement>(null);
  const contentPanel = useRef<HTMLDivElement>(null);
  const sidebarMotion = useRef<Animation[]>([]);
  const sidebarWasShown = useRef(sidebarShown);
  // Which layout it's in (the phone's, the tablet's, a fold's split): a change of layout (an iPhone Duo unfolding or
  // folding, a window resized) shows or hides the sidebar at once, under iOS's own move; only opening or closing it
  // on purpose slides.
  const sidebarLayout = `${ipad}:${isNarrow}:${foldSplit}`;
  const sidebarLayoutWas = useRef(sidebarLayout);
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  useLayoutEffect(() => {
    const layoutChanged = sidebarLayoutWas.current !== sidebarLayout;
    sidebarLayoutWas.current = sidebarLayout;
    if (sidebarWasShown.current === sidebarShown) return;
    sidebarWasShown.current = sidebarShown;
    const panel = sidebarPanel.current;
    const content = contentPanel.current;
    if (layoutChanged) {
      for (const a of sidebarMotion.current) a.cancel();
      sidebarMotion.current = [];
      if (content) content.style.marginRight = "";
      if (panel) panel.style.marginRight = "";
      if (!sidebarShown) setSidebarLeaving(false);
      return;
    }
    if (!ipad || isNarrow || !panel || !content) return;
    // Interrupted halfway (opened again as it closes, say): each part goes on from where it is now.
    const offset = (el: Element) => {
      const t = getComputedStyle(el).transform;
      return t && t !== "none" ? new DOMMatrixReadOnly(t).m41 : 0;
    };
    const running = sidebarMotion.current.length > 0;
    const panelFrom = running ? offset(panel) : null;
    const panelOpacity = running ? Number(getComputedStyle(panel).opacity) : null;
    const contentFrom = running ? offset(content) : 0;
    for (const a of sidebarMotion.current) a.cancel();
    content.style.marginRight = "";
    // How far the page moves: the sidebar's width and the gap after it.
    const delta = panel.getBoundingClientRect().width + (parseFloat(getComputedStyle(panel.parentElement ?? panel).columnGap) || 0);
    // Sliding out, it gives its room back at once (the page takes its full width under it): as much as it measures,
    // which isn't always 320 (a fold's split makes it wider).
    panel.style.marginRight = sidebarShown ? "" : `${-delta}px`;
    const timing: KeyframeAnimationOptions = { duration: 260, easing: "cubic-bezier(0.32, 0.72, 0, 1)" };
    let anims: Animation[];
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Reduce Motion: a quick fade, nothing moves.
      anims = [panel.animate([{ opacity: panelOpacity ?? (sidebarShown ? 0 : 1) }, { opacity: sidebarShown ? 1 : 0 }], { duration: 160, easing: "ease-out", fill: sidebarShown ? "none" : "forwards" })];
    } else if (sidebarShown) {
      // In: the page keeps its old width while it slides (its right edge out of sight), and narrows once there.
      content.style.marginRight = `${-delta}px`;
      anims = [
        panel.animate([{ transform: `translateX(${panelFrom ?? -delta}px)` }, { transform: "translateX(0)" }], timing),
        content.animate([{ transform: `translateX(${contentFrom - delta}px)` }, { transform: "translateX(0)" }], timing),
      ];
    } else {
      // Out: the page has its full width already and slides back from where it was.
      anims = [
        panel.animate([{ transform: `translateX(${panelFrom ?? 0}px)` }, { transform: `translateX(${-delta}px)` }], { ...timing, fill: "forwards" }),
        content.animate([{ transform: `translateX(${contentFrom + delta}px)` }, { transform: "translateX(0)" }], timing),
      ];
    }
    sidebarMotion.current = anims;
    const shown = sidebarShown;
    void Promise.all(anims.map((a) => a.finished)).then(
      () => {
        if (sidebarMotion.current === anims) sidebarMotion.current = [];
        content.style.marginRight = "";
        if (!shown) setSidebarLeaving(false);
      },
      () => undefined,
    );
  }, [sidebarShown, ipad, isNarrow, sidebarLayout]);
  // A fold's split always shows the sidebar: nothing to toggle then, and the choice saved for the open layout stays.
  const toggleSidebar = useCallback(() => {
    if (foldSplit) return;
    if (isNarrow) setDrawerOpen((o) => !o);
    else if (tight) setTightOpen((o) => !o);
    else setCollapsed(!collapsed);
  }, [foldSplit, isNarrow, tight, collapsed, setCollapsed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      // (On Apple's systems only ⌘K: Ctrl+K there deletes to the end of the line, in any text.)
      if ((usesCommandKey() ? e.metaKey : mod) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(true);
      } else if (mod && e.key === "\\") {
        e.preventDefault();
        toggleSidebar();
      } else if (mod && e.altKey && e.code === "KeyN") {
        e.preventDefault();
        void createDocument({});
      } else if (mod && !e.altKey && !e.shiftKey && e.code === "KeyN" && nativeApp()) {
        // In the iPhone and iPad app ⌘N is free (a browser keeps it for a new window), as in the Mac app.
        e.preventDefault();
        void createDocument({});
      } else if (mod && e.altKey && e.code === "KeyI") {
        e.preventDefault();
        setInspectorPref(!inspectorPref);
      } else if (mod && e.shiftKey && e.code === "KeyA") {
        e.preventDefault();
        setQuickAddOpen(true);
      } else if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "j" && aiOnRef.current) {
        e.preventDefault();
        if (noteAi.current) noteAi.current({ view: "note" });
        // On the AI page, ⌘J goes to its box.
        else if (window.location.pathname.startsWith("/ai")) window.dispatchEvent(new Event(AI_FOCUS_EVENT));
        else setAskOpen({});
      } else if (mod && e.altKey && e.code === "KeyT") {
        e.preventDefault();
        navigate("/tasks/today");
      } else if (mod && !e.altKey && !e.shiftKey && e.key === ",") {
        // Settings, as the account menu says (in the Mac app the menu bar's ⌘, opens its Settings window first).
        e.preventDefault();
        navigate("/settings");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleSidebar, createDocument, inspectorPref, setInspectorPref, navigate]);

  const value = useMemo<ShellValue>(
    () => ({
      // (In a fold's split the sidebar shows whatever was saved, so the app is told it's open: no Show sidebar button.)
      sidebarOpen: sidebarShown,
      toggleSidebar,
      inspectorOpen: inspectorPref,
      setInspectorOpen: setInspectorPref,
      openPalette: () => setPaletteOpen(true),
      openQuickAdd: (opts) => {
        // (As a click handler it's handed the click: only a real date counts.)
        setQuickAddDue(typeof opts?.due === "string" ? opts.due : undefined);
        setQuickAddOpen(true);
      },
      isNarrow: isNarrow || isMedium,
      drawerMode: isNarrow,
      sidebarSlot: pageSidebar ? sidebarSlot : null,
      docSidebarMode,
      setDocSidebarMode: (mode) => {
        setDocSidebarModePref(mode);
        if (isNarrow) setDrawerOpen(true);
        else if (!foldSplit) setCollapsed(false);
      },
      focusMode: !sidebarShown && !inspectorPref,
      setFocusMode: (on) => {
        if (on) {
          setDrawerOpen(false);
          if (!foldSplit) setCollapsed(true);
          setInspectorPref(false);
        } else if (!foldSplit) setCollapsed(false);
      },
      setAmbient,
      // A typed question (the palette) or a folder is about more than this note: the floating chat. Plain Ask AI on
      // a note opens the note's AI.
      openAsk: (q, folder) => (noteAi.current && !folder && !q ? noteAi.current({ view: "note" }) : setAskOpen({ q, folder })),
      setNoteAi,
    }),
    [sidebarShown, foldSplit, toggleSidebar, inspectorPref, setInspectorPref, isNarrow, isMedium, pageSidebar, sidebarSlot, docSidebarMode, setDocSidebarModePref, setCollapsed, setAmbient, setNoteAi],
  );

  // Dragging moves the panel's edge directly and saves the width once, on release: saving on every move
  // wrote localStorage and re-rendered the whole app each time.
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    const handle = e.currentTarget;
    let next = startW;
    const move = (ev: PointerEvent) => {
      next = Math.max(248, Math.min(320, startW + ev.clientX - startX));
      if (sidebarPanel.current) sidebarPanel.current.style.width = `${next}px`;
      handle.setAttribute("aria-valuenow", String(next));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (next !== startW) setWidth(next);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  // The phone's layout and the tablet's are different trees (an iPhone Duo folding or unfolding swaps them): the new
  // one fades in, not a hard cut (not on the first draw, nor under Reduce Motion).
  const layoutRoot = useRef<HTMLDivElement>(null);
  const layoutWas = useRef(iphone);
  useLayoutEffect(() => {
    if (layoutWas.current === iphone) return;
    layoutWas.current = iphone;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    layoutRoot.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "ease-out" });
  }, [iphone]);

  // The app-wide pieces (Foli AI's chat, Quick add's draft, the runners) stay mounted when the layout changes: both
  // returns below hold them in the same keyed fragment under the same parents, so React keeps it.
  const globals = (
    <Fragment key="globals">
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <AppContextMenu />
      {/* Dropping notes and folders on folders (sidebar, folder cards and chips), by mouse or by finger. */}
      <FolderDropLayer />
      <DesktopBridge />
      <DesktopCapabilities />
      {/* Folevi for Mac in Electron: the tab shortcuts (⌘1 to ⌘9, ⌃Tab), which its menus don't have. */}
      <MacCommands />
      <PlaceRunners />
      <MovePlacesHost />
      <NativeBridge />
      <WarmNotes />
      {/* Every note kept on this device, and prefetch on intent (docs/NATIVE_APP_PLAN.md §11). */}
      <DeviceCopyRunner />
      <OutboxRefusals />
      {quickAddUsed ? (
        <Suspense fallback={null}>
          <QuickAddTask open={quickAddOpen} due={quickAddDue} onClose={() => setQuickAddOpen(false)} />
        </Suspense>
      ) : null}
      {/* The floating Ask AI chat (bottom right), only where Foli AI is on: where it's turned off, nothing offers it. */}
      {ai.on ? <AskAiChat open={Boolean(askOpen)} onOpen={() => setAskOpen({})} initial={askOpen?.q} folder={askOpen?.folder} onClose={() => setAskOpen(null)} hideLauncher={(isNarrow && drawerOpen) || iphone || ipad || route.name === "settings"} /> : null}
    </Fragment>
  );

  // Folevi for Mac's Settings window (⌘,, decision M2, docs/MAC_POLISH_PLAN.md §3.10): the section alone, under the
  // window's own toolbar of sections (/settings/<section>?window=1); no sidebar, tab strip or Foli AI pill, and
  // none of the main window's work (badge, notifications, runners), which the main window does.
  if (route.name === "settings" && search.get("window") === "1" && inMacApp()) {
    return (
      <TabsProvider accountKey={profile.id} workspaceId={context.kind === "workspace" ? context.workspaceId : null}>
        <ShellContext.Provider value={value}>
          <div className="ui-settings-window flex h-dvh min-h-0 flex-col overflow-hidden bg-[var(--color-surface)] text-ink">
            <RouteView />
          </div>
          <AppContextMenu />
        </ShellContext.Provider>
      </TabsProvider>
    );
  }

  if (iphone) {
    return (
      <TabsProvider accountKey={profile.id} workspaceId={context.kind === "workspace" ? context.workspaceId : null}>
        <ShellContext.Provider value={value}>
          {/* (A plain holder for the fade: the phone's layout is fixed to the screen, so it takes no room.) */}
          <div ref={layoutRoot}>
          <IphoneShell
            banner={
              settings?.bannerMessage ? (
                <div role="status" className="rounded-panel bg-warning-soft px-4 py-2 text-center text-subheadline text-ink shadow-[var(--shadow-resting)]">
                  {settings.bannerMessage}
                  {settings.readOnly ? " Folevi is read-only right now; your edits are kept on this device." : ""}
                </div>
              ) : null
            }
          />
          </div>
          {globals}
        </ShellContext.Provider>
      </TabsProvider>
    );
  }

  return (
    <TabsProvider accountKey={profile.id} workspaceId={context.kind === "workspace" ? context.workspaceId : null}>
    <ShellContext.Provider value={value}>
      <a href="#main" className="sr-only-focusable ui-btn ui-btn-primary fixed left-2 top-2 z-[70] h-control px-4">
        Skip to content
      </a>
      {settings?.bannerMessage ? (
        <div role="status" className="border-b border-line bg-warning-soft px-4 py-2 text-center text-subheadline text-ink">
          {settings.bannerMessage}
          {settings.readOnly ? " Folevi is read-only right now; your edits are kept on this device." : ""}
        </div>
      ) : null}
      {/* The app never scrolls as a page: each region scrolls on its own (and nothing can push the tab strip away). */}
      <div ref={layoutRoot} className={`ui-canvas ui-shell flex h-dvh min-h-0 overflow-hidden text-ink ${isNarrow ? "" : "gap-2 p-2"}`}>
        {/* Ambient light behind the glass: on a note, its theme image, heavily blurred and veiled. */}
        <div aria-hidden className={`ui-ambient pointer-events-none fixed inset-0 -z-[1] transition-opacity duration-500 ${ambient ? "opacity-100" : "opacity-0"}`}>
          {ambient ? <div className="absolute -inset-24 blur-[56px] saturate-[1.4]" style={{ background: ambient }} /> : null}
          <div className="absolute inset-0" style={{ background: "var(--ambient-veil)" }} />
        </div>
        {isNarrow ? (
          drawerOpen ? <NavDrawer onClose={closeDrawer}>{pageSidebar ? <div ref={setSidebarSlot} className="h-full" /> : <Sidebar onNavigate={closeDrawer} />}</NavDrawer> : null
        ) : sidebarShown || sidebarGoing ? (
          // The tablet's sidebar is iPadOS's width, 320, and isn't dragged (a finger can't hold a 4 pt edge). On a
          // foldable partly open like a book it fills the first half and ends before the fold, and the page starts
          // past it: nothing sits in the fold (the owner's iPhone Duo rule).
          <div
            ref={sidebarPanel}
            data-ipad-sidebar={ipad ? "" : undefined}
            inert={sidebarGoing}
            className="relative z-20 flex-none"
            // (Sliding out, it gives its room back at once: the effect above sets its margin from its measured width.)
            // As the hinge moves it follows the fold smoothly, not in jumps (none under Reduce Motion).
            style={
              foldSplit && foldLine
                ? { width: Math.max(240, foldLine.start - 12), marginRight: foldLine.size + 4, transition: reduceMotion ? undefined : FOLD_SIDEBAR_TRANSITION }
                : { width: ipad ? 320 : width }
            }
          >
            {pageSidebar ? <div ref={setSidebarSlot} className="h-full" /> : <Sidebar />}
            {ipad || foldSplit ? null : <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize sidebar"
              aria-valuemin={248}
              aria-valuemax={320}
              aria-valuenow={width}
              tabIndex={0}
              onPointerDown={startResize}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") setWidth(Math.max(248, width - 8));
                if (e.key === "ArrowRight") setWidth(Math.min(320, width + 8));
              }}
              className="absolute inset-y-3 -right-[6px] z-10 w-1 cursor-col-resize rounded-chip outline-none transition-colors hover:bg-heading/20 focus-visible:bg-heading/30"
            />}
          </div>
        ) : null}
        {/* While the modal drawer is open, the page behind it is inert (not focusable, hidden from AT). */}
        {/* The content panel. A note brings its own panel (its page on its backdrop), so it sits straight on the canvas. */}
        <div ref={contentPanel} className={`relative flex min-w-0 flex-1 flex-col ${isNarrow ? "" : route.name === "doc" || columns ? "" : "ui-content overflow-hidden rounded-container"}`} inert={isNarrow && drawerOpen}>
          {/* The tab strip floats over the view: content scrolls behind it (views pad their top to clear it). */}
          {/* (No tab bar in the columns layout: New note is beside the search box, docs/NOTE_COLUMNS.md.) */}
          {!isNarrow && !columnsOn ? <TabStrip /> : null}
          {!isNarrow && columnsOn && !columns ? <ColumnsCornerButtons /> : null}
          <RouteView />
        </div>
      </div>
      {globals}
    </ShellContext.Provider>
    </TabsProvider>
  );
}

/** Top bar shared by all views: sidebar toggle, title/breadcrumbs, and actions. */
export function ViewChrome({ title, subtitle, leading, actions, children, tabTitle, overlay, tint, invert, iphone }: { /** The view in the other theme (dark in light mode, light in dark mode), the rest of the app unchanged: the Vault. */ invert?: boolean; title: ReactNode; /** A short fact next to the title (e.g. "48 notes"), announced politely when it changes. */ subtitle?: ReactNode; leading?: ReactNode; actions?: ReactNode; children: ReactNode; tabTitle?: string; /** Floats over the view without scrolling with it (e.g. the bar for selected notes). */ overlay?: ReactNode; /** A colour the view's background takes a faint wash of (a folder's colour). */ tint?: string; /** How the view looks as a screen of the iPhone app (large title, bar actions); only read there. */ iphone?: IphoneScreenOptions }) {
  const { sidebarOpen, toggleSidebar, drawerMode } = useShell();
  const createDocument = useCreateDocument();
  // A Folevi Server guest makes no notes of their own in their Personal.
  const guest = useGuestReadOnly();
  const { route } = useAppRouter();
  useDocumentTitle(tabTitle ?? (typeof title === "string" ? title : undefined));
  useViewTab(tabTitle ?? (typeof title === "string" ? title : undefined));
  const inIphone = useIphoneApp();
  const ipad = useIpadLayout();
  const ipadNativeWide = useIpadNativeWide();
  const noStrip = useNoteColumnsActive();
  const pane = usePane();
  // A floating note's window (components/app/FloatNote.tsx): its own slim bar has the name; the view is the note.
  const floating = useFloating();
  const floatName = tabTitle ?? (typeof title === "string" ? title : undefined);
  useEffect(() => {
    if (floating && floatName !== undefined) floating.onTitle(floatName);
  }, [floating, floatName]);
  if (floating) {
    return (
      <div className="relative flex h-full min-h-0 flex-1 flex-col">
        <main id="main" tabIndex={-1} className="min-h-0 flex-1 overflow-hidden outline-none">
          {children}
        </main>
        {overlay}
      </div>
    );
  }
  if (nativeChrome()) {
    // Native chrome mode: the native app draws the bars; the view keeps clear of them by the insets it was given.
    // Joined notes keep their own bars (the Mac app: each note's, to tell which has focus and to rearrange them).
    const nativeJoined = route.name === "doc" ? pane.joined : undefined;
    // A note on the iPhone runs under the bars and keeps their room itself (DocumentView's #doc-scroll). So does a
    // note on the Mac (globals.css, data-mac-native): its backdrop reaches under the glass top bar.
    // So does a note in the iPad's wide layout, which has the Mac's look.
    const underBars = (inIphone || macFrame || ipadNativeWide) && route.name === "doc";
    return (
      <div className={`relative flex min-h-0 flex-1 flex-col ${underBars ? "" : "pb-[var(--native-inset-bottom,0px)] pt-[var(--native-inset-top,0px)]"}`}>
        {nativeJoined ? <JoinedBar joined={nativeJoined} primary={pane.primary} title={title} tabTitle={tabTitle} sync={null} actions={actions} /> : null}
        <main id="main" tabIndex={-1} className={`min-h-0 flex-1 outline-none ${route.name === "doc" ? "overflow-hidden" : "overflow-y-auto"}`}>
          {children}
        </main>
        {overlay}
      </div>
    );
  }
  if (inIphone) {
    // A view that says nothing about the iPhone app gets a large title, and its facts and actions in a row under it.
    const extra = !iphone && (subtitle || leading || actions) ? (
      <div className="flex flex-wrap items-center gap-2 px-5 pb-2 pt-1">
        {leading}
        {subtitle ? (
          <span role="status" className="mr-auto min-w-0 truncate text-body text-muted">
            {subtitle}
          </span>
        ) : (
          <span className="mr-auto" />
        )}
        {actions}
      </div>
    ) : null;
    const fallback = (tabTitle ?? (typeof title === "string" ? title : "")).replace(/^Tasks · /, "Tasks ");
    return (
      <IphoneScreen options={{ ...iphone, header: iphone?.header ?? extra }} fallbackTitle={fallback} overlay={overlay} tint={tint}>
        {children}
      </IphoneScreen>
    );
  }
  // Save state lives in the sidebar; on phones (sidebar is a drawer) it shows here instead.
  const sync = drawerMode ? <SyncStatus documentId={route.name === "doc" ? route.id : undefined} /> : null;
  // On phones (no tab strip) the bar also names the view and has New note, which the strip has elsewhere.
  const newNote =
    drawerMode && route.name !== "doc" && !guest ? (
      <IconButton label="New note" shortcut="⌘⌥N" onClick={() => void createDocument({})}>
        <Plus size={16} aria-hidden />
      </IconButton>
    ) : null;
  // No title bar: the page's name is in its tab and read to screen readers (a visually hidden h1). Only
  // real content remains in a plain row (no box): a view's facts and actions, a note's breadcrumb, and on
  // phones the drawer toggle and save state.
  const showTitle = route.name === "doc" || drawerMode;
  const drawerToggle = !sidebarOpen && drawerMode;
  const visible = Boolean(subtitle || leading || actions || sync || drawerToggle || newNote || (showTitle && title));
  // Joined notes: each note's top row is its JoinedBar.
  const joined = showTitle ? pane.joined : undefined;
  const bar = joined ? (
    <JoinedBar joined={joined} primary={pane.primary} title={title} tabTitle={tabTitle} sync={sync} actions={actions} />
  ) : !visible ? (
    title ? <div className="sr-only">{title}</div> : null
  ) : (
      <header className={`mx-2 ${drawerMode ? "mt-2" : ""} flex min-h-11 flex-none items-center gap-2 px-2 sm:mx-3 sm:px-5`}>
        {drawerToggle ? (
          <IconButton label="Show sidebar" shortcut="⌘\" onClick={toggleSidebar} aria-expanded={sidebarOpen} aria-haspopup={drawerMode ? "dialog" : undefined} data-drawer-toggle="">
            <PanelLeft size={16} aria-hidden />
          </IconButton>
        ) : null}
        {leading}
        <div className="flex min-w-0 flex-1 items-baseline gap-2 truncate text-subheadline">
          <div className={showTitle ? "min-w-0 truncate" : "sr-only"}>{title}</div>
          {subtitle ? (
            <span role="status" className="min-w-0 truncate text-subheadline text-muted">
              {subtitle}
            </span>
          ) : null}
        </div>
        <div className="flex flex-none items-center gap-1.5">
          {sync}
          {actions}
          {newNote}
        </div>
      </header>
  );
  // Phones keep it pinned: it holds the only way to open the navigation drawer.
  const inFlow = route.name !== "doc" && !drawerMode;
  // Room for the floating tab strip (desktop); list views scroll underneath it.
  // (The iPad's strip is taller: 52 pt, 8 from the top.)
  // (The columns layout has no tab strip: only a little air at the top.)
  const clear = drawerMode ? "" : noStrip ? "pt-3" : ipad ? "pt-[68px] [scroll-padding-top:72px]" : "pt-[56px] [scroll-padding-top:60px]";
  return (
    <div className={`relative flex min-h-0 flex-1 flex-col ${tint ? "ui-view-tint" : ""} ${invert ? "ui-invert bg-canvas text-ink" : ""}`} style={tint ? ({ ["--view-tint" as string]: tint } as React.CSSProperties) : undefined}>
      {inFlow ? null : <div className={drawerMode ? "" : noStrip ? "pt-2" : ipad ? "pt-[68px]" : "pt-[56px]"}>{bar}</div>}
      {/* A note scrolls inside its own page, so <main> doesn't clip: the page's edge and shadow show whole, and the
          tools panel can run to the window's bottom edge. */}
      <main id="main" tabIndex={-1} className={`min-h-0 flex-1 outline-none ${route.name === "doc" && !drawerMode ? "overflow-visible" : "overflow-y-auto"} ${inFlow ? clear : ""}`}>
        {inFlow ? bar : null}
        {children}
      </main>
      {overlay}
    </div>
  );
}

/**
 * Joined notes: each note's top row is a bar to tell which has focus (raised, like the open tab) and to rearrange
 * them. It lines up with the note's panel under it (inset 4, like the panel) with 8 below: drag it, or ‹ › to move one
 * place; × takes the note out into its own tab.
 */
function JoinedBar({ joined, primary, title, tabTitle, sync, actions }: { joined: NonNullable<ReturnType<typeof usePane>["joined"]>; primary: boolean; title: ReactNode; tabTitle?: string; sync: ReactNode; actions?: ReactNode }) {
  const PANE_BTN = "ui-hit grid h-7 w-7 flex-none place-items-center rounded-control text-faint outline-none transition-colors hover:bg-[var(--glass-hover)] hover:text-heading focus-visible:ring-2 focus-visible:ring-focus disabled:pointer-events-none disabled:opacity-30";
  return (
    <header
      onPointerDown={joined.dragStart}
      title="Drag to rearrange"
      className={`mx-1 mb-2 flex h-10 flex-none select-none items-center gap-1 rounded-panel px-1 transition-[background-color,box-shadow,color] duration-150 ${joined.dragging ? "cursor-grabbing" : "cursor-grab"} ${
        primary
          ? "bg-[var(--color-surface-raised)] text-heading shadow-[inset_0_0_0_1.5px_color-mix(in_oklab,var(--color-heading)_5%,transparent)]"
          : "bg-[var(--glass-hover)] text-muted"
      }`}
    >
      <button type="button" aria-label="Move this note left" title="Move left" disabled={joined.index === 0} onClick={() => joined.move(joined.index - 1)} className={PANE_BTN}>
        <ChevronLeft size={14} aria-hidden />
      </button>
      <GripVertical size={14} aria-hidden className="flex-none text-faint" />
      <div className={`flex min-w-0 flex-1 items-baseline gap-2 truncate text-subheadline ${primary ? "" : "opacity-80"}`}>
        {/* The page's breadcrumb when it has one; with the sidebar open it has none, so the note's name. */}
        <div className="min-w-0 truncate">{title ?? <span className="px-1 font-semibold">{tabTitle}</span>}</div>
      </div>
      <div className="flex flex-none items-center gap-1.5">
        {sync}
        {actions}
      </div>
      <button type="button" aria-label="Move this note right" title="Move right" disabled={joined.index === joined.count - 1} onClick={() => joined.move(joined.index + 1)} className={PANE_BTN}>
        <ChevronRight size={14} aria-hidden />
      </button>
      <button type="button" aria-label="Take this note out into its own tab" title="Take out into its own tab" onClick={joined.remove} className={PANE_BTN}>
        <X size={13} aria-hidden />
      </button>
    </header>
  );
}

/**
 * Keeps the recent tabs' note details and page tree loaded, and their lines in the engine from this device's
 * copy, so switching to one needs no round trip and doesn't wait on the device's store either.
 */
function WarmNotes() {
  const warm = useWarmTabs();
  return (
    <>
      {warm.map((id) => (
        <WarmNote key={id} documentId={id} />
      ))}
    </>
  );
}

function WarmNote({ documentId }: { documentId: string }) {
  const details = useQuery(api.documents.get, { documentId });
  useQuery(api.documents.pageTree, { documentId });
  const { engine, profile } = useAppState();
  // The e2e suite asks whether a recent tab is warm before it switches to it (tab-switch.spec.ts): straight
  // after a reload the details and the device copy are still on their way, and a switch then may show the
  // placeholder. Only in builds with the test hooks on.
  const detailsHere = details !== undefined;
  useEffect(() => {
    if (!TEST_HOOKS || !engine) return;
    const w = window as unknown as { __foleviTestWarm?: Record<string, () => boolean> };
    const warm = (w.__foleviTestWarm ??= {});
    warm[documentId] = () => detailsHere && engine.documentBlocks(documentId).length > 0;
    return () => {
      delete warm[documentId];
    };
  }, [engine, documentId, detailsHere]);
  // After a reload the engine holds only the note on screen: the device copy of a recent tab's lines goes in
  // now (as DocumentView does when the note opens), so its first switch draws the note, not the placeholder.
  useEffect(() => {
    if (!engine || engine.documentBlocks(documentId).length) return;
    let live = true;
    void (async () => {
      const db = await localDb(profile.id);
      const cached = await db.get("blocks", documentId).catch(() => undefined);
      if (live && cached && !engine.documentBlocks(documentId).length) engine.reconcileDocument(documentId, cached.blocks, { saved: true });
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine, profile.id, documentId]);
  return null;
}
