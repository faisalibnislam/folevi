"use client";

import { popOut } from "@/lib/native/ui";
import type { Editor } from "@tiptap/react";
import { useConvex, useMutation } from "convex/react";
import { useQuery } from "@/lib/convex/queries";
import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from "react";
import type { FunctionReturnType } from "convex/server";
import {
  CalendarDays,
  FileText,
  Pencil,
  History,
  UserRound,
  Equal,
  Grip,
  X,
  ChevronRight,
  Lock,
} from "lucide-react";
import { flattenFolders, type DocumentStyle } from "@folevi/editor-schema";
import { api } from "@/lib/convex/api";
import { useCanCall } from "@/lib/mode";
import { requireOutbox, useFolderTree } from "@/lib/app/folders";
import { useOutboxEntries } from "@/lib/sync/queryCache";
import { pendingNoteFolders } from "@/lib/sync/overlays";
import { useAppState } from "@/lib/app/state";
import { documentScope } from "@/lib/app/scope";
import { IconButton, Button } from "@/components/ui/Button";
import { useToast, errorMessage } from "@/components/ui/Toast";
import { formatDateTime, formatRelative } from "@/lib/format";
import type { MenuItem } from "@/components/ui/Menu";
import { COVER_IMAGE_PLACEHOLDER, coverArtOf, coverArtThumbUrl, pageBackdrop, styleColorsOf } from "@/lib/cover";
import { allThemes, applyThemeDefaults, SHEETS, TEXTS, familyFor, FONT_TYPES, planAllows, THEME_PLANS, PLAIN_DEFAULTS, type NoteTheme, type ThemeDefaults } from "@/lib/themes";
import { useThemesVersion } from "@/lib/useThemes";
import { coverImageProblem, uploadCoverImage, useCoverImage } from "@/lib/app/coverImage";

/** The Plain note style: a very light grey page background. */
const PLAIN_CSS = "#F1F1F3";
import { CommentsOverview, type CommentThread } from "./Comments";
import { MovePageDialog } from "./MovePageDialog";
import { InsertPanel } from "./InsertPanel";
import { FormatPanel } from "./FormatPanel";
import { BlurredBackdrop } from "./BlurredBackdrop";
import { ThemeGallery } from "./ThemeGallery";
import { AiIcon } from "@/components/ai/AiIcon";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { useRadioGroup } from "@/lib/a11y/radioGroup";
import { useAiAccess, type AiRunDetail } from "@/components/ai/useAi";
import { AiUnavailable } from "@/components/ai/AiUnavailable";
import { RelatedPanel } from "./RelatedPanel";
import { PanelBoundary } from "./PanelBoundary";
// Foli DNA's small map loads with the Related tab, never with the note.
const DnaMini = lazy(() => import("@/components/views/GraphView").then((m) => ({ default: m.DnaMini })));
import { useIphoneApp } from "@/lib/iphone";
import { feel } from "@/lib/native/ui";

// Foli AI's panel loads the first time its tab opens (docs/MAC_WEBKIT_PLAN.md "Memory", step 4).
// (One per try: a load that failed, offline say, is asked for again from PanelBoundary's "Try again".)
const loadAiPanel = () => import("@/components/ai/AiPanel").then((m) => ({ default: m.AiPanel }));
const aiPanels = [lazy(loadAiPanel)];
const aiPanelFor = (attempt: number) => (aiPanels[attempt] ??= lazy(loadAiPanel));

// The page outline lives in the document sidebar (Table of contents); comments open from the top bar.
/**
 * Closes the panel; floating over the note (the iPad and narrow windows), it fades out first, as popovers do,
 * instead of vanishing.
 */
function closeWithExit(e: { currentTarget: EventTarget | null }, close: () => void) {
  const aside = e.currentTarget instanceof HTMLElement ? e.currentTarget.closest<HTMLElement>("aside.ui-pop") : null;
  if (aside) popOut(aside, close);
  else close();
}

export type InspectorTab = "ai" | "insert" | "format" | "style" | "info" | "comments" | "related";
type Meta = FunctionReturnType<typeof api.documents.get>;

// The tools the sidebar shows by name (AI opens from the floating bar, so it has no tab of its own).
const TITLES: Partial<Record<InspectorTab, string>> = { ai: "Foli AI", insert: "Insert", format: "Format", style: "Style", info: "Info", related: "Related" };
const TABS: { id: Exclude<InspectorTab, "comments" | "ai" | "related">; label: string }[] = [
  { id: "insert", label: "Insert" },
  { id: "format", label: "Format" },
  { id: "style", label: "Style" },
  { id: "info", label: "Info" },
];

export function Inspector({
  documentId,
  editor,
  meta,
  tab,
  onTab,
  onOpenThread,
  focusThreadId = null,
  onClose,
  onHistory,
  actions,
  readOnly,
  hideTabs,
  bare = false,
  aiRun = null,
  onAiTitle,
  sheet = false,
}: {
  documentId: string;
  editor: Editor | null;
  meta: Meta | null;
  tab: InspectorTab;
  onTab: (t: InspectorTab) => void;
  /** A thread chosen in the Comments overview (on a block: jump there and open it). */
  onOpenThread: (thread: CommentThread) => void;
  /** A thread to open inside the overview (on the whole note or a deleted block), e.g. from a link. */
  focusThreadId?: string | null;
  onClose: () => void;
  /** Opens version history (absent for people who can't edit the page). */
  onHistory?: () => void;
  /** The page's actions (same as the "…" menu), listed under Info → Actions. */
  actions: (MenuItem | "separator")[];
  readOnly: boolean;
  /** Floating panel opened from the icon rail: the rail picks the tab, so only its name is shown. */
  hideTabs?: boolean;
  /** Straight on the canvas (the right sidebar on wide windows): its tabs line up with the top of the note. */
  bare?: boolean;
  /** A rewrite of the selected text, requested from the editor's toolbar (runs in the AI tool). */
  aiRun?: (AiRunDetail & { id: number }) | null;
  /** The AI's suggested title was accepted. */
  onAiTitle?: (title: string) => void;
  /** Inside the iPhone app's sheet, which shows the tool's name and Close itself. */
  sheet?: boolean;
}) {
  const baseId = useId();
  const canDna = useCanCall(api.aiGraph.graph);
  const aiAccess = useAiAccess(meta?.document);
  const aiOn = aiAccess.on;
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [lastTab, setLastTab] = useState<Exclude<InspectorTab, "comments" | "ai" | "related">>("format");
  useEffect(() => {
    if (tab !== "comments" && tab !== "ai" && tab !== "related") setLastTab(tab);
  }, [tab]);
  return (
    <div className="flex h-full flex-col">
      <div className={`flex-none px-3 ${bare || sheet ? "pt-0" : "pt-2.5"} ${sheet ? "sr-only" : ""}`}>
        {sheet ? (
          // (The sheet's own title is the heading; this only names the panel.)
          <span hidden id={`${baseId}-tab-${tab}`}>{TITLES[tab] ?? "Comments"}</span>
        ) : hideTabs && tab !== "comments" ? (
          <div className="flex h-9 items-center gap-1 px-1">
            <h2 id={`${baseId}-tab-${tab}`} className="ui-display flex flex-1 items-center gap-2 text-title-3">
              {tab === "ai" ? <AiIcon size={18} aria-hidden /> : null}
              {TITLES[tab]}
            </h2>
            <IconButton label="Close panel" shortcut="⌘⌥I" onClick={(e) => closeWithExit(e, onClose)} className="!size-control-sm">
              <X size={15} aria-hidden />
            </IconButton>
          </div>
        ) : tab === "comments" ? (
          <div className="flex h-9 items-center gap-1">
            <button type="button" onClick={() => onTab(lastTab)} className="inline-flex items-center gap-1 rounded-chip px-2 py-1 text-subheadline text-muted hover:bg-accent-soft hover:text-heading">
              <ChevronRight size={14} className="rotate-180" aria-hidden /> {TABS.find((t) => t.id === lastTab)?.label}
            </button>
            <h2 id={`${baseId}-tab-comments`} className="flex-1 text-center text-body font-semibold text-heading">
              Comments
            </h2>
            <IconButton label="Close panel" shortcut="⌘⌥I" onClick={(e) => closeWithExit(e, onClose)} className="!size-control-sm">
              <X size={15} aria-hidden />
            </IconButton>
          </div>
        ) : (
        <div className="flex items-center gap-1.5">
          {/* The same segmented control as the page sidebar's tools, on the left. */}
          <div role="tablist" aria-label="Inspector" className="ui-seg ui-well min-w-0 flex-1">
            {TABS.map((t, i) => (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                role="tab"
                type="button"
                id={`${baseId}-tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls={`${baseId}-panel`}
                tabIndex={tab === t.id ? 0 : -1}
                onClick={() => onTab(t.id)}
                onKeyDown={(e) => {
                  const dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                  if (!dir) return;
                  e.preventDefault();
                  const next = (i + dir + TABS.length) % TABS.length;
                  onTab(TABS[next]!.id);
                  tabRefs.current[next]?.focus();
                }}
                className="!min-h-8 min-w-0 flex-1 truncate !px-1.5 text-subheadline"
              >
                {t.label}
              </button>
            ))}
          </div>
          <IconButton label="Close panel" shortcut="⌘⌥I" onClick={(e) => closeWithExit(e, onClose)} className="!size-control flex-none">
            <X size={15} aria-hidden />
          </IconButton>
        </div>
        )}
      </div>
      {/* Every tab runs clear to the panel's bottom edge, with no blur over its last rows (the owner, 2026-11-19:
          it "looks out of place"). Foli AI's chat (data-ai-fill) fills the panel, its composer at the bottom. */}
      <div className={`relative min-h-0 flex-1 ${tab === "ai" && aiOn ? "flex flex-col" : ""}`}>
      <div id={`${baseId}-panel`} role={tab === "comments" || hideTabs ? "region" : "tabpanel"} aria-labelledby={`${baseId}-tab-${tab}`} className={`relative h-full ${tab === "ai" && aiOn ? "flex min-h-0 flex-1 flex-col has-[>[data-ai-fill]]:!pb-[calc(var(--sheet-safe-b,0px)+12px)]" : ""} ${sheet && tab === "insert" ? "" : "overflow-y-auto"} ${sheet ? "px-4 pt-1" : "px-3 pt-3"} ${sheet ? "pb-[calc(var(--sheet-safe-b,0px)+16px)]" : "pb-4"}`}>
        {/* AI in a note is about this note (the chat with all notes is the floating one, elsewhere). */}
        {tab === "ai" && aiOn ? (
          <PanelBoundary name="Foli AI">
            {(attempt) => {
              const AiPanel = aiPanelFor(attempt);
              return (
                <Suspense fallback={null}>
                  <AiPanel documentId={documentId} editor={editor} readOnly={readOnly} run={aiRun} onTitle={(t) => onAiTitle?.(t)} />
                </Suspense>
              );
            }}
          </PanelBoundary>
        ) : null}
        {/* AI off, or not on the plan where this note lives: how to turn it on, or what a plan with AI includes. */}
        {tab === "ai" && !aiOn ? <AiUnavailable ai={aiAccess} compact headingLevel={3} /> : null}
        {tab === "insert" ? <InsertPanel editor={editor} disabled={readOnly} onDone={sheet ? onClose : undefined} /> : null}
        {tab === "format" ? <FormatPanel editor={editor} disabled={readOnly} /> : null}
        {tab === "style" ? <StylePanel documentId={documentId} meta={meta} disabled={readOnly} /> : null}
        {tab === "info" ? <InfoPanel documentId={documentId} meta={meta} onHistory={onHistory} actions={actions} disabled={readOnly} /> : null}
        {tab === "comments" ? <CommentsOverview documentId={documentId} onOpenThread={onOpenThread} focusThreadId={focusThreadId} /> : null}
        {/* Related notes, likely duplicates and contradictions (the knowledge graph; links only below Pro). */}
        {tab === "related" && canDna ? (
          <section aria-label="Foli DNA" className="mb-4">
            <h3 className="ui-caps mb-2">Foli DNA</h3>
            <Suspense fallback={null}>
              <DnaMini documentId={documentId} />
            </Suspense>
          </section>
        ) : null}
        {tab === "related" ? <RelatedPanel documentId={documentId} canEdit={!readOnly} /> : null}
      </div>
      </div>
    </div>
  );
}


// A row of the Style panel on the desktop: its words line up with the section's heading (16 px from the panel's
// edge) and its hover reaches 8 px past them on both sides, so the words never sit against the hover's edge. 36 px
// tall, the height of the segmented controls below, so every section keeps the same rhythm.
const STYLE_ROW_BOX = "-mx-1 flex h-9 w-[calc(100%+0.5rem)] items-center justify-between gap-3 rounded-chip px-2 text-left text-body text-ink";
const STYLE_ROW = `${STYLE_ROW_BOX} transition-colors hover:bg-accent-soft/60 disabled:opacity-50`;
// A section of rows: its heading sits as close to the first row's control as a segmented control's does.
const STYLE_ROWS_CAPS = "ui-caps mb-1 px-1";

// Each font's name is set at the same x-height, so Serif doesn't look smaller than Mono at the same size.
const OPTICAL = "ex-height 0.52";
// The font types; each draws in the note theme's typeface for it (the standard ones without a theme).
const FONTS = FONT_TYPES;
const SEPARATORS: { id: NonNullable<DocumentStyle["separator"]>; name: string; icon: React.ReactNode }[] = [
  { id: "line", name: "Line", icon: <Equal size={15} /> },
  { id: "dots", name: "Dots", icon: <Grip size={15} /> },
  { id: "doodle", name: "Doodle", icon: <Squiggle /> },
];

function Squiggle() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <path d="M1 9 Q4 3 7 8 T13 7 T15 6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

/** Drops undefined keys (Convex values can't carry undefined). */
function cleanStyle(style: DocumentStyle): DocumentStyle {
  return Object.fromEntries(Object.entries(style).filter(([, v]) => v !== undefined)) as DocumentStyle;
}

function StyleRow({ label, swatch, open, onToggle, children, disabled }: { label: string; swatch: React.ReactNode; open: boolean; onToggle: () => void; children: React.ReactNode; disabled: boolean }) {
  const id = useId();
  const phone = useIphoneApp();
  if (phone) {
    // The iPhone layout: an iOS row (17 pt, 52 tall) with its round swatch, opening its choices under it.
    return (
      <div className="iphone-style-row-wrap">
        <button type="button" disabled={disabled} aria-expanded={open} aria-controls={id} onClick={onToggle} className="iphone-style-row">
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {swatch}
          <ChevronRight size={15} strokeWidth={2.4} aria-hidden className={`flex-none text-faint transition-transform duration-200 ${open ? "rotate-90" : ""}`} />
        </button>
        {open ? (
          <div id={id} className="px-4 pb-4 pt-1">
            {children}
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div>
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
        className={STYLE_ROW}
      >
        {label}
        <span className="flex items-center gap-2">{swatch}</span>
      </button>
      {open ? (
        <div id={id} className="mb-2 mt-1 rounded-chip bg-sunken/70 p-2.5">
          {children}
        </div>
      ) : null}
    </div>
  );
}

function ColorDot({ css, ring }: { css: string; ring?: boolean }) {
  // On the iPhone a 28 pt round swatch with a hairline edge.
  const phone = useIphoneApp();
  if (phone) {
    return <span aria-hidden className="inline-block h-7 w-7 flex-none iphone-round shadow-[inset_0_0_0_0.5px_rgb(0_0_0/0.16),0_0_0_0.5px_rgb(255_255_255/0.08)]" style={{ background: css }} />;
  }
  // A 1px line-strong ring in both themes, so a near-black swatch still shows on the dark panel.
  return <span aria-hidden className={`inline-block h-7 w-9 rounded-chip shadow-[inset_0_0_0_1px_var(--color-line-strong)] ${ring ? "ring-2 ring-heading ring-offset-2 ring-offset-[var(--color-surface)]" : ""}`} style={{ background: css }} />;
}

function Choice({ label, on, onPick, children, wide }: { label: string; on: boolean; onPick: () => void; children: React.ReactNode; wide?: boolean }) {
  const phone = useIphoneApp();
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={label}
      title={phone ? undefined : label}
      onClick={() => {
        if (phone) feel("choose");
        onPick();
      }}
      className={
        phone
          ? `relative mx-auto h-11 w-11 overflow-hidden iphone-round transition-transform active:scale-[0.96] ${on ? "ring-2 ring-heading ring-offset-2 ring-offset-[var(--iphone-solid)]" : "ui-img-outline"}`
          : `relative overflow-hidden rounded-chip transition-transform hover:-translate-y-px ${wide ? "h-12" : "h-9"} ${on ? "ring-2 ring-heading ring-offset-2 ring-offset-[var(--color-surface)]" : "shadow-[var(--shadow-hairline)]"}`
      }
    >
      {children}
    </button>
  );
}

/** A theme in the iPhone layout's row of themes: its picture, its name under it. */
function ThemeChip({ label, art, on, locked, onPick }: { label: string; art: string; on: boolean; locked?: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={locked ? `${label}, not on this plan` : label}
      onClick={() => {
        feel("choose");
        onPick();
      }}
      className="group flex w-16 flex-none snap-start flex-col items-center gap-1.5"
    >
      <span
        aria-hidden
        className={`relative block h-20 w-16 overflow-hidden rounded-panel transition-[transform,filter] group-hover:brightness-95 active:scale-[0.96] ${on ? "ring-2 ring-heading ring-offset-2 ring-offset-[var(--iphone-solid)]" : "ui-img-outline"}`}
        style={{ background: art }}
      >
        {locked ? (
          <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center iphone-round bg-[rgb(0_0_0/0.45)] text-white">
            <Lock size={11} strokeWidth={2.5} />
          </span>
        ) : null}
      </span>
      <span className={`w-full truncate text-center text-subheadline leading-4 ${on ? "font-semibold text-heading" : "text-ink"}`}>{label}</span>
    </button>
  );
}

function StylePanel({ documentId, meta, disabled }: { documentId: string; meta: Meta | null; disabled: boolean }) {
  const { engine } = useAppState();
  const client = useConvex();
  const toast = useToast();
  const [open, setOpen] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [gallery, setGallery] = useState(false);
  const { url: imageUrl, palette } = useCoverImage(meta?.document.cover);
  // The plan where the note lives decides which themes it can pick (the server checks again).
  const plan = useQuery(api.themes.planForDocument, { documentId }) ?? null;
  useThemesVersion();
  // Changes not yet back from the server: each one builds on the last (two quick clicks used to start from
  // the same saved style, so the second undid the first), and the panel shows them straight away.
  const [mine, setMine] = useState<{ style: DocumentStyle; at: number } | null>(null);
  const savedKey = JSON.stringify(meta?.document.style ?? null);
  // Until the server holds what was chosen (or, if it never does, for a few seconds).
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!mine) return;
    const t = setTimeout(() => setNow(Date.now()), 5000);
    return () => clearTimeout(t);
  }, [mine]);
  const pendingStyle = mine && JSON.stringify(mine.style) !== savedKey && (!now || now - mine.at < 5000) ? mine.style : null;
  // Each set of swatches is one Tab stop; the arrow keys move between its choices.
  const sheetGroup = useRadioGroup();
  const textGroup = useRadioGroup();
  const phone = useIphoneApp();
  const caps = phone ? "ui-caption-caps mb-2 px-1" : "ui-caps mb-2 px-1";
  if (!meta) return <p className="text-subheadline text-muted">Style is available once the document has synced.</p>;
  const style = pendingStyle ?? meta.document.style;
  const cover = meta.document.cover;
  const rev = meta.document.revision;
  const set = (patch: Partial<DocumentStyle>) => {
    const next = cleanStyle({ ...style, ...patch });
    setMine({ style: next, at: Date.now() });
    engine?.updateDocument(documentId, { style: next }, rev);
  };
  // Choosing a theme sets everything it decides (colours, separator, font type), like a real theme, and the
  // page's backdrop goes back to following it. Plain starts Serif on the app's own colours; your own image
  // keeps the rest as it is.
  const setCover = (next: typeof cover, defaults?: ThemeDefaults) => {
    const base = { ...style, backdrop: undefined };
    const nextStyle = cleanStyle(defaults ? applyThemeDefaults(base, defaults) : base);
    setMine({ style: nextStyle, at: Date.now() });
    engine?.updateDocument(documentId, { cover: next, style: nextStyle }, rev);
  };
  const toggle = (key: string) => setOpen(open === key ? null : key);
  // The note's style is named after its artwork ("Your image" for an uploaded one, "Plain" when it has none).
  const art = coverArtOf(cover);
  const ownImage = cover.kind === "image" && Boolean(cover.value);
  const imageCss = imageUrl ? `url(${JSON.stringify(imageUrl)}) center / cover no-repeat` : COVER_IMAGE_PLACEHOLDER;
  const styleName = art?.name ?? (ownImage ? "Your image" : "Plain");
  // The themes on offer: published ones, plus the one this note has even if it's been retired since.
  const themes = allThemes().filter((t) => t.status === "published" || t.id === art?.id);
  const pickTheme = (t: NoteTheme) => {
    if (plan && !planAllows(plan, t.plan) && t.id !== art?.id) {
      const needs = THEME_PLANS.find((p) => p.id === t.plan)?.name ?? "a paid plan";
      return toast.show(`${t.name} is for ${needs.replace(" and up", " plans and up")}. Change your plan in Settings, under Plan & billing.`);
    }
    setCover({ kind: "art", value: t.id }, t.defaults);
  };
  const noBackdrop = "linear-gradient(180deg, var(--color-surface-sunken), var(--color-canvas))";
  const hasBackdrop = Boolean(pageBackdrop(style, cover, imageUrl));
  const backdropCss = pageBackdrop(style, cover, imageUrl) ?? noBackdrop;
  // Your own image: checked here, uploaded into this note (online only), then used as its style.
  const uploadImage = async (file: File) => {
    const problem = coverImageProblem(file);
    if (problem) return toast.show(problem, { tone: "error" });
    if (typeof navigator !== "undefined" && !navigator.onLine) return toast.show("Connect to the internet to upload an image.", { tone: "error" });
    setUploading(true);
    try {
      const fileId = await uploadCoverImage(client, { documentId, file });
      setCover({ kind: "image", value: fileId });
    } catch (e) {
      toast.show(errorMessage(e), { tone: "error" });
    } finally {
      setUploading(false);
    }
  };
  // Auto: the page and text colours come from the note style (its artwork, or picked from your image).
  const auto = styleColorsOf(cover, palette);
  const sheetColor = SHEETS.find((s) => s.id === style.sheet)?.color ?? auto?.paper ?? "var(--color-surface)";
  const textColor = TEXTS.find((t) => t.id === style.text)?.color ?? auto?.ink ?? "var(--color-ink)";
  const font = FONTS.find((f) => f.id === style.font) ?? FONTS[0]!;
  // Your own image and Plain keep the standard typefaces.
  const fontFamilyOf = (id: DocumentStyle["font"]) => familyFor(id, art?.fonts);

  return (
    <div className="space-y-5 text-subheadline">
      <section aria-label="Page style">
        <div aria-hidden className="relative block h-32 w-full overflow-hidden rounded-chip shadow-[var(--shadow-edge),var(--shadow-resting)]" style={{ background: style.blur && hasBackdrop ? undefined : backdropCss }}>
          {style.blur && hasBackdrop ? <BlurredBackdrop background={backdropCss} /> : null}
          <span className="absolute bottom-0 left-1/2 top-3 w-[38%] -translate-x-1/2 rounded-t-chip px-2 pt-2 text-left shadow-[var(--shadow-resting)]" style={{ background: sheetColor, color: textColor, fontFamily: fontFamilyOf(font.id) }}>
            <span className="block text-footnote font-semibold leading-tight">{styleName}</span>
            <span className="mt-1.5 block h-1 w-4/5 rounded-tiny opacity-25" style={{ background: textColor }} />
            <span className="mt-1 block h-1 w-3/5 rounded-tiny opacity-25" style={{ background: textColor }} />
          </span>
        </div>
      </section>

      {phone ? (
        <fieldset disabled={disabled}>
          <legend className={caps}>Note theme</legend>
          {/* The themes side by side, as in the preview above: a tap picks one; all of them in the gallery. */}
          <div role="radiogroup" aria-label="Note theme" className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <ThemeChip label="Plain" on={!art && !ownImage} art={PLAIN_CSS} onPick={() => setCover({ kind: "none" }, PLAIN_DEFAULTS)} />
            {ownImage ? <ThemeChip label="Your image" on art={imageCss} onPick={() => setGallery(true)} /> : null}
            {themes.map((t) => (
              <ThemeChip
                key={t.id}
                label={t.name}
                on={art?.id === t.id}
                locked={Boolean(plan && !planAllows(plan, t.plan) && t.id !== art?.id)}
                art={`url(${coverArtThumbUrl(t.id)}) center / cover no-repeat`}
                onPick={() => pickTheme(t)}
              />
            ))}
            <button type="button" aria-haspopup="dialog" onClick={() => setGallery(true)} className="group flex w-16 flex-none snap-start flex-col items-center gap-1.5">
              <span aria-hidden className="grid h-20 w-16 place-items-center rounded-panel bg-[color-mix(in_oklab,var(--color-ink)_5.5%,transparent)] text-heading group-hover:bg-[color-mix(in_oklab,var(--color-ink)_10%,transparent)]">
                <ChevronRight size={20} strokeWidth={2.2} />
              </span>
              <span className="w-full truncate text-center text-subheadline leading-4 text-ink">All themes</span>
            </button>
          </div>
          <ThemeGallery
            open={gallery}
            onClose={() => setGallery(false)}
            themes={themes}
            currentId={art?.id ?? (ownImage ? "image" : "plain")}
            plain={PLAIN_DEFAULTS}
            ownImage={ownImage ? imageCss : null}
            plan={plan}
            onPickTheme={pickTheme}
            onPickPlain={() => setCover({ kind: "none" }, PLAIN_DEFAULTS)}
            onUpload={(file) => void uploadImage(file)}
            uploading={uploading}
          />
          {hasBackdrop ? (
            <div className="iphone-style-list mt-3">
              <div className="iphone-style-row">
                <span aria-hidden className="min-w-0 flex-1">
                  Blur background
                </span>
                <Switch checked={Boolean(style.blur)} label="Blur background" disabled={disabled} onChange={(on) => set({ blur: on || undefined })} />
              </div>
            </div>
          ) : null}
        </fieldset>
      ) : (
      // (mb-4, not the list's 20 px: a row keeps 4 px of air under its swatch, which a segmented control doesn't, so
      // every section ends the same distance from the next heading.)
      <fieldset disabled={disabled} className="mb-4">
        <legend className={STYLE_ROWS_CAPS}>Note Theme</legend>
        {/* One choice: the theme is the note's cover, page background, colours and fonts. Its gallery opens in a modal. */}
        <button
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          onClick={() => setGallery(true)}
          className={STYLE_ROW}
        >
          {styleName}
          <span className="flex items-center gap-2">
            <ColorDot css={art ? `url(${coverArtThumbUrl(art.id)}) center / cover no-repeat` : ownImage ? imageCss : PLAIN_CSS} />
          </span>
        </button>
        <ThemeGallery
          open={gallery}
          onClose={() => setGallery(false)}
          themes={themes}
          currentId={art?.id ?? (ownImage ? "image" : "plain")}
          plain={PLAIN_DEFAULTS}
          ownImage={ownImage ? imageCss : null}
          plan={plan}
          onPickTheme={pickTheme}
          onPickPlain={() => setCover({ kind: "none" }, PLAIN_DEFAULTS)}
          onUpload={(file) => void uploadImage(file)}
          uploading={uploading}
        />
        {hasBackdrop ? (
          <div className={STYLE_ROW_BOX}>
            <span aria-hidden>Blur background</span>
            <Switch checked={Boolean(style.blur)} label="Blur background" disabled={disabled} onChange={(on) => set({ blur: on || undefined })} />
          </div>
        ) : null}
      </fieldset>
      )}

      <fieldset disabled={disabled} className={phone ? undefined : "mb-4"}>
        <legend className={phone ? caps : STYLE_ROWS_CAPS}>Color</legend>
        <div className={phone ? "iphone-style-list" : undefined}>
        <StyleRow label="Document color" swatch={<ColorDot css={sheetColor} />} open={open === "sheet"} onToggle={() => toggle("sheet")} disabled={disabled}>
          <div role="radiogroup" aria-label="Document color" ref={sheetGroup.ref} onKeyDown={sheetGroup.onKeyDown} className={phone ? "grid grid-cols-5 gap-y-3" : "grid grid-cols-4 gap-2"}>
            <Choice label="Auto (from the note theme)" on={!style.sheet} onPick={() => set({ sheet: undefined })}>
              <span className="grid h-full place-items-center text-footnote" style={{ background: auto?.paper ?? "var(--color-surface)", color: auto?.ink ?? "var(--color-ink-muted)" }}>Auto</span>
            </Choice>
            {SHEETS.map((s) => (
              <Choice key={s.id} label={`Document color: ${s.name}`} on={style.sheet === s.id} onPick={() => set({ sheet: s.id, ...(s.id === "night" && (!style.text || style.text === "ink") ? { text: "white" as const } : {}), ...(s.id !== "night" && style.text === "white" ? { text: "ink" as const } : {}) })}>
                <span aria-hidden className="block h-full w-full" style={{ background: s.color }} />
              </Choice>
            ))}
          </div>
        </StyleRow>
        <StyleRow label="Text color" swatch={<ColorDot css={textColor} />} open={open === "text"} onToggle={() => toggle("text")} disabled={disabled}>
          <div role="radiogroup" aria-label="Text color" ref={textGroup.ref} onKeyDown={textGroup.onKeyDown} className={phone ? "grid grid-cols-5 gap-y-3" : "grid grid-cols-4 gap-2"}>
            <Choice label="Auto (from the note theme)" on={!style.text} onPick={() => set({ text: undefined })}>
              <span className="grid h-full place-items-center text-footnote font-semibold" style={{ background: auto?.paper ?? "var(--color-surface)", color: auto?.ink ?? "var(--color-ink)" }}>Auto</span>
            </Choice>
            {TEXTS.map((t) => (
              <Choice key={t.id} label={`Text color: ${t.name}`} on={style.text === t.id} onPick={() => set({ text: t.id })}>
                <span aria-hidden className="grid h-full w-full place-items-center text-headline font-semibold" style={{ background: t.id === "white" ? "#1c1c1f" : "#fff", color: t.color }}>
                  A
                </span>
              </Choice>
            ))}
          </div>
        </StyleRow>
        </div>
      </fieldset>


      <fieldset disabled={disabled}>
        <legend className={caps}>Separator style</legend>
        <div className="ui-seg ui-well">
          {SEPARATORS.map((s) => {
            const on = (style.separator ?? "line") === s.id;
            return (
              <button key={s.id} type="button" aria-pressed={on} aria-label={`Separator: ${s.name}`} onClick={() => set({ separator: s.id === "line" ? undefined : s.id })} className="!flex-1 gap-1.5">
                <span aria-hidden>{s.icon}</span>
                <span aria-hidden>{s.name}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset disabled={disabled}>
        <legend className={caps}>Font</legend>
        <div className="ui-seg ui-well">
          {FONTS.map((f) => {
            const on = style.font === f.id;
            return (
              <button key={f.id} type="button" aria-pressed={on} aria-label={`Font: ${f.name}`} onClick={() => set({ font: f.id })} className="!flex-1 !px-1" style={{ fontFamily: fontFamilyOf(f.id), fontSizeAdjust: OPTICAL }}>
                <span aria-hidden>{f.name}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset disabled={disabled}>
        <legend className={caps}>Page width</legend>
        <div className="ui-seg ui-well" role="group" aria-label="Page width">
          {(
            [
              ["default", "Narrow"],
              ["wide", "Wide"],
            ] as const
          ).map(([w, name]) => {
            const on = w === "wide" ? style.width === "wide" : style.width !== "wide";
            return (
              <button key={w} type="button" aria-pressed={on} onClick={() => set({ width: w })} className="!flex-1">
                {name}
              </button>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}

function InfoPanel({ documentId, meta, onHistory, actions, disabled }: { documentId: string; meta: Meta | null; onHistory?: () => void; actions: (MenuItem | "separator")[]; disabled: boolean }) {
  const [view, setView] = useState<"page" | "actions">("page");
  const phone = useIphoneApp();
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Info view" className="ui-seg ui-well">
        <button type="button" aria-pressed={view === "page"} onClick={() => setView("page")}>
          {phone ? "Note info" : "Page info"}
        </button>
        <button type="button" aria-pressed={view === "actions"} onClick={() => setView("actions")}>
          Actions
        </button>
      </div>
      {view === "page" ? <PageInfo documentId={documentId} meta={meta} onHistory={onHistory} disabled={disabled} /> : <ActionList actions={actions} />}
    </div>
  );
}

function ActionList({ actions }: { actions: (MenuItem | "separator")[] }) {
  return (
    <ul className="space-y-1.5" aria-label="Page actions">
      {actions.map((a, i) =>
        a === "separator" ? (
          <li key={`sep-${i}`} aria-hidden className="!my-3 h-px bg-line/70" />
        ) : (
          <li key={a.label}>
            <button
              type="button"
              disabled={a.disabled}
              onClick={a.onSelect}
              className={`flex h-9 w-full items-center gap-2.5 rounded-chip px-3 text-left text-subheadline font-medium transition-colors disabled:opacity-40 ${a.danger ? "bg-coral-soft/60 text-coral-ink hover:bg-coral-soft" : "bg-sunken/70 text-ink hover:bg-accent-soft hover:text-heading"}`}
            >
              <span aria-hidden className={a.danger ? "text-coral-ink" : "text-muted"}>
                {a.icon}
              </span>
              {a.label}
            </button>
          </li>
        ),
      )}
    </ul>
  );
}

function PageInfo({ documentId, meta, onHistory, disabled }: { documentId: string; meta: Meta | null; onHistory?: () => void; disabled: boolean }) {
  const phone = useIphoneApp();
  const info = useQuery(api.documents.info, meta ? { documentId } : "skip");
  // Tags come from the note's own scope (it may be open from another context than the current one).
  const home = meta?.isMember ? documentScope(meta.document) : null;
  const org = useFolderTree(home ? home : "skip");
  const setTags = useMutation(api.organization.setDocumentTags);
  const createTag = useMutation(api.organization.createTag);
  const { outbox } = useAppState();
  // A move still waiting to be sent shows where the note is going.
  const waiting = useOutboxEntries(outbox);
  const pendingFolder = useMemo(() => pendingNoteFolders(waiting).get(documentId), [waiting, documentId]);
  const toast = useToast();
  const [newTag, setNewTag] = useState("");
  const [moveOpen, setMoveOpen] = useState(false);
  if (!meta) return <p className="text-subheadline text-muted">Details appear once the document has synced.</p>;
  const tags = meta.document.tags;
  const parent = meta.breadcrumbs[meta.breadcrumbs.length - 1] ?? null;
  return (
    <div className="space-y-5 text-subheadline">
      <section>
        <h3 className="ui-caps mb-2 px-1">Properties</h3>
        <dl className="space-y-1.5 px-1">
          <div className="flex items-center gap-2">
            <CalendarDays size={14} className="flex-none text-faint" aria-hidden />
            <dt className="text-muted">Created:</dt>
            <dd className="min-w-0 truncate" title={info ? formatDateTime(info.createdAt) : undefined}>{info ? formatRelative(info.createdAt) : "-"}</dd>
          </div>
          <div className="flex items-center gap-2">
            <Pencil size={14} className="flex-none text-faint" aria-hidden />
            <dt className="text-muted">Updated:</dt>
            <dd className="min-w-0 truncate">{info ? `${formatRelative(info.updatedAt)} by ${info.lastEditedBy}` : "-"}</dd>
          </div>
          <div className="flex items-center gap-2">
            <UserRound size={14} className="flex-none text-faint" aria-hidden />
            <dt className="text-muted">Author:</dt>
            <dd className="min-w-0 truncate">{info?.createdBy ?? "-"}</dd>
          </div>
        </dl>
      </section>
      <section>
        <h3 className="ui-caps mb-2 px-1">Stats · {phone ? "whole note" : "full document"}</h3>
        <dl className="grid grid-cols-3 gap-2">
          {[
            ["Words", info?.wordCount.toLocaleString(), "Words in the page body (the title isn’t counted)"],
            ["Characters", info?.charCount.toLocaleString(), undefined],
            ["Blocks", info?.blockCount?.toLocaleString(), undefined],
          ].map(([label, value, title]) => (
            <div key={label} className="rounded-chip bg-sunken/70 px-2.5 py-2" title={title}>
              <dt className="text-footnote text-muted">{label}</dt>
              <dd className="text-headline font-semibold tabular-nums text-heading">{value ?? "-"}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h3 className="ui-caps mb-2 px-1">Location</h3>
        <Select
          disabled={disabled}
          value={(pendingFolder !== undefined ? pendingFolder : meta.folder?.id) ?? ""}
          onChange={(e) => {
            const folderId = e.target.value || null;
            try {
              const keys = [...(folderId ? [`folder:${folderId}`] : []), `note:${documentId}`];
              requireOutbox(outbox).enqueue("documents.move", { documentId, folderId }, { keys, label: "Move a note", after: [{ documentId, blockId: null }] });
            } catch (err) {
              toast.show(errorMessage(err), { tone: "error" });
            }
          }}
          className="ui-input h-control w-full px-3 text-callout"
          aria-label="Folder"
        >
          <option value="">Drafts</option>
          {flattenFolders(org?.folders ?? []).map(({ folder: f, depth }) => (
            <option key={f.id} value={f.id}>
              {/* Subfolders are indented under their folder. */}
              {"\u00a0\u00a0\u00a0".repeat(depth)}
              {f.name}
            </option>
          ))}
        </Select>
      </section>
      <section>
        <h3 className="sr-only">Parent page</h3>
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate px-1">
            {parent ? (
              <>
                <FileText size={13} aria-hidden className="mr-1 inline align-[-2px] text-muted" />
                {parent.title || "Untitled"}
              </>
            ) : (
              <span className="text-muted">None (top level)</span>
            )}
          </p>
          {!disabled ? (
            <Button onClick={() => setMoveOpen(true)}>
              Move…
            </Button>
          ) : null}
        </div>
        <MovePageDialog open={moveOpen} onClose={() => setMoveOpen(false)} documentId={documentId} title={meta.document.title} currentParentId={parent?.id ?? null} home={home} />
      </section>
      <section>
        <h3 className="ui-caps mb-2 px-1">Tags</h3>
        <div className="flex flex-wrap gap-1.5">
          {tags.map((t) => (
            <span key={t.id} className="ui-chip bg-accent-soft text-accent-soft-ink">
              #{t.name}
              {!disabled ? (
                <button
                  type="button"
                  aria-label={`Remove tag ${t.name}`}
                  title="Remove tag"
                  onClick={() => void setTags({ documentId, tagIds: tags.filter((x) => x.id !== t.id).map((x) => x.id) }).catch((err) => toast.show(errorMessage(err), { tone: "error" }))}
                  className="ui-hit text-faint hover:text-ink"
                >
                  <X size={11} aria-hidden />
                </button>
              ) : null}
            </span>
          ))}
        </div>
        {!disabled ? (
          <form
            className="mt-2 flex gap-1.5"
            onSubmit={async (e) => {
              e.preventDefault();
              const name = newTag.trim().replace(/^#/, "");
              if (!name) return;
              try {
                const existing = org?.tags.find((t) => t.name.toLowerCase() === name.toLowerCase());
                const id = existing?.id ?? (await createTag({ scope: home ?? documentScope(meta.document), name })).id;
                await setTags({ documentId, tagIds: [...new Set([...tags.map((t) => t.id), id])] });
                setNewTag("");
              } catch (err) {
                toast.show(errorMessage(err), { tone: "error" });
              }
            }}
          >
            <input list="tag-suggestions" value={newTag} onChange={(e) => setNewTag(e.target.value)} placeholder="Add a tag" aria-label="Add a tag" className="ui-input h-control flex-1 px-3 text-callout" />
            <datalist id="tag-suggestions">
              {org?.tags.map((t) => (
                <option key={t.id} value={t.name} />
              ))}
            </datalist>
            <Button type="submit">
              Add
            </Button>
          </form>
        ) : null}
      </section>
      <section>
        <h3 className="ui-caps mb-2 flex items-center justify-between px-1">
          Activity
          {onHistory ? (
            <button type="button" onClick={onHistory} className="-mr-1 inline-flex items-center gap-1 rounded-chip px-2 py-0.5 normal-case tracking-normal text-heading hover:bg-accent-soft">
              <History size={12} aria-hidden /> Version history
            </button>
          ) : null}
        </h3>
        <ul className="space-y-1.5 px-1">
          {info?.activity.length === 0 ? <li className="text-muted">Versions are saved after a pause in editing.</li> : null}
          {info?.activity.map((a, i) => (
            <li key={i} className="text-muted">
              <span className="text-ink">{a.by}</span> · {a.reason === "idle" ? "saved a version" : a.reason === "before_restore" ? "restored an earlier version" : a.reason === "ai_run" ? "saved a version before Foli AI changes" : a.reason === "close" ? "saved on close" : "saved a version"} · {formatRelative(a.at)}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
