import type { CSSProperties, ReactNode } from "react";
import {
  Archive, ArrowLeft, ArrowRight, ArrowUp, Bookmark, BookOpen, Brain, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, CircleCheck, CircleHelp, Clock, Cloud, Columns3, CreditCard, Download, Ellipsis, FilePen, Files, FileText, FolderPlus, Grid3x3, House, Inbox, Layers, LayoutGrid, LayoutTemplate, LifeBuoy, List, ListChecks, ListTree, Lock, MessageSquare, Monitor, Newspaper, Paintbrush, PanelLeft, Paperclip, Pencil, Plus, Scale, Search, Settings2, Share, ShieldCheck, SquareCheck, Table2, Type, Users, Waypoints, Workflow, X, ArrowDownUp, type LucideIcon,
} from "lucide-react";
import { AiIcon } from "@/components/ai/AiIcon";
import { FoleviLogo, LETTER_PATHS, MARK_SRC } from "@/components/brand/FoleviMark";
import { FolderGlyph } from "@/components/ui/FolderGlyph";

import { artById, artThumb } from "../product/Replica";
import { cx } from "../ui";
import { screenArt } from "./art";
import { TypingWord } from "./TypingWord";

/*
 * The screens of the "In use" section, written in HTML at the real screens' own sizes (1440 x 900, 390 x 844,
 * 1200 x 630) and scaled to the width they get, so they stay sharp and use the live fonts, tokens and marks. They were
 * matched against captures of the site and of the app on its demo library. Pictures: nothing in them is a control.
 */

const at = (left: number, top: number, width?: number, height?: number): CSSProperties => ({ left, top, width, height });

/** A picture of a screen, `width` x `height` at full size, drawn as wide as its container. */
function Screen({ width, height, dark = false, children }: { width: number; height: number; dark?: boolean; children: ReactNode }) {
  return (
    <div className="brand-screen rounded-panel shadow-[var(--shadow-edge),var(--shadow-floating)]" style={{ aspectRatio: `${width} / ${height}`, ["--screen-w" as string]: `${width}px` }}>
      <div aria-hidden className={cx("brand-screen-canvas select-none text-ink", dark && "mk-dark brand-screen-dark")} style={{ width, height }}>
        {children}
      </div>
    </div>
  );
}

const Lights = () => (
  <span className="flex gap-2">
    {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => (
      <span key={c} className="size-3 rounded-small" style={{ background: c }} />
    ))}
  </span>
);

const cover = (id: string) => artThumb(artById(id));
/** A theme's deep tone, laid over its artwork under a white title. */
const deep = (id: string, from: number, to: number) => {
  const tint = `color-mix(in oklab, ${artById(id).accent ?? "#000"} 42%, black)`;
  return `linear-gradient(180deg, color-mix(in oklab, ${tint} ${from}%, transparent), color-mix(in oklab, ${tint} ${to}%, transparent))`;
};

/* The app ------------------------------------------------------------------------------------------ */

function SideRow({ icon: I, ai, label, on, sub, solid, end }: { solid?: boolean; icon?: LucideIcon; ai?: boolean; label: string; on?: boolean; sub?: boolean; end?: ReactNode }) {
  return (
    <div className={cx("flex h-8 items-center gap-2.5 rounded-chip pr-2.5 text-[14px]", sub ? "pl-7" : "pl-2.5", on ? "mk-app-row-on" : "text-ink")}>
      {ai ? <AiIcon size={16} /> : I ? <I size={16} className={cx("flex-none", on ? cx("text-(--color-heading)", solid && "fill-current") : "text-muted")} /> : null}
      <span className="flex-1 truncate">{label}</span>
      {end}
    </div>
  );
}

function FolderRow({ color, label, indent = 0, open }: { color: string; label: string; indent?: number; open?: boolean }) {
  return (
    <div className="flex h-8 items-center gap-2.5 text-[14px] text-ink" style={{ paddingLeft: indent }}>
      <span className="w-3">{open ? <ChevronDown size={12} className="text-muted" /> : null}</span>
      <FolderGlyph color={color} size={15} kind={open ? "stack" : "notes"} />
      {label}
    </div>
  );
}

function AppSideTop() {
  return (
    <>
      <div className="absolute" style={at(26, 28)}>
        <Lights />
      </div>
      <Cloud size={16} className="absolute text-muted" style={at(184, 26)} />
      <span className="absolute size-2.5 rounded-chip bg-(--color-moss)" style={at(193, 35)} />
      <PanelLeft size={16} className="absolute text-muted" style={at(220, 26)} />
      <div className="mk-app-well absolute flex items-center gap-2 rounded-control pl-3 pr-1 text-[14px] text-muted" style={at(18, 65, 228, 35)}>
        <Search size={14} />
        <span className="flex-1">Search or jump to…</span>
        <span className="rounded-chip bg-(--color-surface-raised) px-1.5 py-1 text-[11px] font-semibold text-ink">⌘K</span>
      </div>
    </>
  );
}

const Me = () => (
  <div className="absolute flex items-center gap-2.5" style={at(26, 842, 212)}>
    <span className="grid size-7 place-items-center rounded-chip bg-(--color-heading) text-[13px] font-semibold text-(--color-canvas)">M</span>
    <span className="flex-1 leading-[18px]">
      <span className="block text-[14px] font-semibold text-(--color-heading)">Maya Patel</span>
      <span className="block text-[12px] text-muted">On your devices</span>
    </span>
    <ChevronsUpDown size={14} className="text-muted" />
  </div>
);

function AppBar({ x, tab }: { x: number; tab?: string }) {
  return (
    <div className="mk-app-content absolute flex items-center rounded-panel" style={at(x, 12, 1428 - x, 44)}>
      <ArrowLeft size={16} className="ml-3.5 text-faint opacity-50" />
      <ArrowRight size={16} className="ml-5 text-faint opacity-50" />
      <LayoutGrid size={16} className="ml-6 text-muted" />
      <span className="ml-3.5 h-5 w-px bg-(--color-line)" />
      <span className={cx("ml-1.5 grid size-9 place-items-center rounded-control text-(--color-heading)", tab ? "bg-(--glass-hover)" : "bg-(--color-surface-raised) shadow-[inset_0_0_0_1.5px_var(--color-line-strong)]")}>
        <House size={16} />
      </span>
      {tab ? (
        <span className="ml-2.5 flex h-9 w-[171px] items-center gap-2 rounded-control bg-(--color-surface-raised) px-2.5 text-[14px] font-semibold text-(--color-heading) shadow-[inset_0_0_0_1.5px_var(--color-line-strong)]">
          <FileText size={14} className="text-muted" />
          <span className="flex-1">{tab}</span>
          <X size={13} className="text-muted" />
        </span>
      ) : null}
      <span className="flex-1" />
      <span className="mr-1.5 flex h-9 items-center gap-2 rounded-control bg-(--color-accent) px-3 text-[14px] font-semibold text-(--color-accent-ink)">
        <Plus size={14} /> New note
      </span>
    </div>
  );
}

type CardData = { art: string | null; title: string; lines: string[]; folder: [string, string]; marked?: boolean; holes?: boolean; empty?: boolean; todo?: string[] };
const CARDS: Record<"launch" | "plan" | "week" | "start" | "write", CardData> = {
  launch: { art: "art-03", title: "Spring launch", lines: ["Empty page"], folder: ["coral", "Spring launch"], marked: true, empty: true },
  plan: { art: "art-16", title: "Content plan", lines: ["What we publish around the launch, and who owns it."], folder: ["blue", "Content plan"], marked: true },
  week: { art: null, title: "Launch week", lines: ["Everything that has to happen before Thursday."], todo: ["Send the press kit", "Review the launch post", "Publish the pricing page", "Thank-you notes to beta testers"], folder: ["coral", "Spring launch"] },
  start: { art: "art-09", title: "Onboarding", lines: ["Welcome to Studio! Your first week, step by step.", "Day one: laptop, accounts and a coffee with your buddy.", "Day two: read How we write and the Release checklist."], folder: ["irises", "Onboarding"], holes: true },
  write: { art: "art-08", title: "How we write", lines: ["Short sentences. Plain words. One idea per paragraph.", "Write for the reader who is in a hurry: lead with what changed and why it matters."], folder: ["irises", "Team wiki"], holes: true },
};

/** A note's card, a small notebook in its theme's paper and ink. Drawn at 245 x 264, then scaled. */
function NoteBook({ card, x, y, dark, scale = 0.8 }: { card: CardData; x: number; y: number; dark?: boolean; scale?: number }) {
  const art = card.art ? artById(card.art) : null;
  const paper = art ? (dark ? art.paperDark : art.paper) : dark ? "#1C1C1E" : "#FFFFFF";
  const ink = art ? (dark ? art.inkDark : art.ink) : dark ? "#F2F2F3" : "#18181B";
  return (
    <div className="absolute origin-top-left" style={{ ...at(x, y, 245, 264), transform: `scale(${scale})` }}>
      <div className="absolute inset-0 rounded-r-control rounded-l-tiny" style={{ translate: "4px 3px", background: dark ? "#2C2C2F" : "#D5D5D9" }} />
      <div className="absolute inset-0 flex overflow-hidden rounded-r-control rounded-l-tiny shadow-(--shadow-hairline)" style={{ background: paper, color: ink }}>
        <span className="flex w-[19px] flex-none flex-col items-center justify-evenly bg-cover bg-center" style={art ? { backgroundImage: artThumb(art) } : { background: dark ? "#222224" : "#E8E8EA" }}>
          {card.holes ? Array.from({ length: 9 }, (_, i) => <span key={i} className="size-2 rounded-tiny border-[1.5px] border-black bg-white" />) : null}
        </span>
        <div className="flex min-w-0 flex-1 flex-col px-4 pb-4 pt-4">
          <p className="font-display text-[18px] font-medium leading-6">{card.title}</p>
          {card.art ? null : <span className="h-px bg-[#E5707A]" />}
          <p className="mt-0.5 text-[13px] opacity-70">Created just now</p>
          <div className={cx("mt-3 space-y-2.5 text-[11px] leading-[14px] opacity-80", card.empty && "italic")}>
            {card.lines.map((l) => (
              <p key={l}>{l}</p>
            ))}
            {card.todo ? (
              <ul className="space-y-1">
                {card.todo.map((t) => (
                  <li key={t} className="flex items-center gap-1.5 shadow-[0_1px_0_#A9C0D6]">
                    <span className="size-2 border border-current" /> {t}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <p className="mt-auto flex items-center justify-between text-[13px]">
            <span className="opacity-80">just now</span>
            <span className="flex items-center gap-1.5 rounded-tiny px-1.5 py-0.5 text-[12px] font-semibold" style={{ background: `color-mix(in oklab, ${ink} 12%, ${paper})` }}>
              <FolderGlyph color={card.folder[0]} size={13} /> {card.folder[1]}
            </span>
          </p>
        </div>
      </div>
      {card.marked ? <span className="absolute h-7 w-[18px]" style={{ right: 7, top: -3, background: dark ? "#D8D5CF" : "#1D1814", clipPath: "polygon(0 0, 100% 0, 100% 100%, 50% 74%, 0 100%)" }} /> : null}
    </div>
  );
}

function HomeSection({ y, icon: I, title }: { y: number; icon: LucideIcon; title: string }) {
  return (
    <div className="absolute flex items-center gap-2.5" style={at(308, y, 1080, 28)}>
      <span className="grid size-7 place-items-center rounded-small bg-(--color-heading) text-(--color-canvas)">
        <I size={15} />
      </span>
      <span className="font-display text-[18px] font-semibold text-(--color-heading)">{title}</span>
      <span className="ml-auto flex items-center gap-1 text-[14px] text-muted">
        See all <ArrowRight size={13} />
      </span>
    </div>
  );
}

export function AppHome({ dark = false }: { dark?: boolean }) {
  const more = <ChevronRight size={14} className="text-muted" />;
  return (
    <Screen width={1440} height={900} dark={dark}>
      <div className="absolute inset-0 bg-(--glass-canvas)" />
      <AppSideTop />
      <div className="absolute space-y-0.5" style={at(18, 112, 228)}>
        <SideRow icon={House} label="Home" on solid />
        <SideRow ai label="Work with Foli AI" />
        <SideRow icon={Waypoints} label="Foli DNA" />
        <SideRow icon={Bookmark} label="Bookmarks" end={<ChevronDown size={14} className="text-muted" />} />
        <SideRow icon={FileText} label="Content plan" sub />
        <SideRow icon={FileText} label="Spring launch" sub />
        <SideRow icon={Inbox} label="Drafts" />
        <SideRow icon={Files} label="All notes" />
        <SideRow icon={SquareCheck} label="Tasks" end={<span className="rounded-chip bg-(--glass-hover) px-2 text-[12px] font-semibold leading-5">1</span>} />
        <SideRow icon={CalendarDays} label="Calendar" />
        <SideRow icon={Lock} label="Vault" />
        <SideRow icon={Ellipsis} label="More" end={more} />
      </div>
      <div className="absolute flex items-center text-[12px] font-semibold uppercase tracking-[0.06em] text-muted" style={at(30, 541, 200, 22)}>
        <ChevronDown size={12} />
        <span className="ml-4 flex-1">Folders</span>
        <ArrowDownUp size={14} />
        <FolderPlus size={15} className="ml-5" />
      </div>
      <div className={cx("absolute space-y-0.5", dark && "brand-screen-dim")} style={at(22, 570)}>
        <FolderRow color="coral" label="Spring launch" indent={4} />
        <FolderRow color="blue" label="Content plan" indent={4} />
        <FolderRow color="irises" label="Team wiki" open />
        <FolderRow color="irises" label="Onboarding" indent={18} />
        <FolderRow color="plum" label="Personal" indent={4} />
      </div>
      <div className="absolute flex items-center gap-4 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted" style={at(30, 760)}>
        <ChevronRight size={12} /> Tags
      </div>
      <div className="absolute" style={at(18, 804, 228)}>
        <SideRow icon={Archive} label="Archive" />
      </div>
      <Me />

      <div className="mk-app-content absolute overflow-hidden rounded-container" style={at(264, 8, 1168, 884)} />
      <AppBar x={268} />
      <p className="absolute text-[14px] text-muted" style={at(308, 84)}>Wednesday, December 30</p>
      <p className="absolute flex items-center gap-2 text-[14px] font-medium text-muted" style={at(1289, 84)}>
        <Pencil size={14} /> Customize
      </p>
      <p className="absolute whitespace-nowrap font-display text-[44px] font-medium leading-[52px] tracking-[-0.012em] text-(--color-heading)" style={at(308, 112)}>Good morning, Maya</p>
      <span className="absolute flex items-center gap-2 whitespace-nowrap rounded-control bg-(--color-surface-raised) px-3 text-[14px] font-semibold text-(--color-heading) shadow-(--shadow-control)" style={at(308, 188, 129, 36)}>
        <AiIcon size={16} /> Catch me up
      </span>
      <p className="absolute whitespace-nowrap text-[14px] text-muted" style={at(449, 196)}>A quick AI brief of this week’s notes and what’s due.</p>
      <div className="absolute rounded-container bg-(--color-surface) shadow-[inset_0_0_0_1px_var(--color-line)]" style={at(308, 248, 1080, 159)}>
        <p className="absolute font-display text-[18px] text-faint" style={at(21, 16)}>What’s on your mind?</p>
        <p className="absolute flex items-center gap-1.5 text-[13px] font-medium text-muted" style={at(21, 117)}>
          <span className="mr-2 font-normal">Saves to</span> <FilePen size={14} /> Drafts <ChevronDown size={13} />
        </p>
        <span className="absolute flex items-center gap-6 text-muted" style={at(937, 114)}>
          <SquareCheck size={16} className="opacity-60" /> <LayoutTemplate size={16} />
          <span className="-ml-2.5 rounded-control bg-(--color-surface-sunken) px-3 py-1 text-[13px] font-semibold text-faint">Save</span>
        </span>
      </div>
      <HomeSection y={463} icon={Clock} title="Recent notes" />
      {(["launch", "plan", "week", "start", "write"] as const).map((k, i) => (
        <NoteBook key={k} card={CARDS[k]} x={308 + i * 220.7} y={511} dark={dark} />
      ))}
      <HomeSection y={780} icon={Bookmark} title="Bookmarks" />
      <div className="absolute overflow-hidden" style={at(300, 820, 700, 72)}>
        <NoteBook card={CARDS.plan} x={8} y={8} dark={dark} />
        <NoteBook card={CARDS.launch} x={228.7} y={8} dark={dark} />
      </div>
      <span className="absolute flex items-center justify-center gap-2.5 rounded-panel bg-black text-[14px] font-semibold text-white shadow-[var(--shadow-hairline),var(--shadow-floating)]" style={at(1275, 816, 129, 48)}>
        <AiIcon size={17} /> Ask Foli AI
      </span>
    </Screen>
  );
}

const TOOLS: [LucideIcon, string][] = [[FileText, "Summarize"], [Pencil, "Continue"], [ListChecks, "Action items"], [ListTree, "Outline"], [Brain, "Brainstorm"], [Type, "Title"], [Users, "Meeting"], [Layers, "Flashcards"], [CircleHelp, "Quiz"], [CalendarDays, "Find to-dos"], [Workflow, "Flowchart"]];
const DECIDE: [LucideIcon, string, string][] = [[Scale, "Pros and cons", "Both sides, side by side"], [Grid3x3, "Decision matrix", "Score options against what matters"], [LayoutGrid, "SWOT analysis", "Strengths, weaknesses, opportunities, threats"]];

/** The app with a note open: its sidebar, the note over its artwork, and Foli AI beside it. 1440 x 900. */
function NoteApp({ art: id, title, serif, children }: { art: "art-03" | "art-16"; title: string; serif: string; children: ReactNode }) {
  const art = artById(id);
  return (
    <div className="absolute inset-0 overflow-hidden bg-(--glass-canvas)">
      <div className="absolute -inset-24 bg-cover bg-center opacity-40 blur-[56px] saturate-150" style={{ backgroundImage: cover(id) }} />
      <div className="absolute inset-0 bg-(--glass-veil,rgb(238_238_241/0.5))" />
      <AppSideTop />
      <div className="mk-app-well absolute rounded-control px-3 py-2.5" style={at(18, 108, 228, 61)}>
        <p className="text-[14px] font-semibold text-(--color-heading)">{title}</p>
        <p className="text-[13px] text-muted">In&ensp;{title}</p>
      </div>
      <div className="mk-app-well absolute grid grid-cols-5 rounded-control p-1" style={at(18, 182, 228, 38)}>
        {[List, MessageSquare, CircleCheck, Paperclip, Search].map((I, i) => (
          <span key={i} className={cx("grid place-items-center rounded-chip text-muted", !i && "mk-app-row-on")}>
            <I size={15} />
          </span>
        ))}
      </div>
      <p className="absolute text-[14px] font-semibold text-(--color-heading)" style={at(22, 236)}>Table of contents</p>
      <p className="mk-app-well absolute flex items-center rounded-chip px-3 text-[14px] font-semibold text-(--color-heading)" style={at(18, 263, 228, 30)}>{title}</p>
      <p className="absolute text-center text-[13px] leading-[18px] text-muted" style={at(26, 320, 212)}>Add headings or nested pages and they’ll appear here.</p>
      <Me />
      <AppBar x={268} tab={title} />

      <div className="brand-art absolute overflow-hidden rounded-panel shadow-(--shadow-hairline)" style={{ ...at(268, 64, 879, 824), ...screenArt(id) }}>
        <div className="absolute" style={{ ...at(28, 48, 824, 800), background: art.paper, color: art.ink }}>
          <div className="brand-art relative h-[191px]" style={screenArt(id, deep(id, 50, 82))}>
            <p className="absolute text-[40px] font-semibold leading-[48px] tracking-[-0.012em] text-white" style={{ ...at(64, 114), fontFamily: serif }}>{title}</p>
          </div>
          {children}
        </div>
      </div>
      <div className="mk-app-pop mk-app-dock absolute flex items-center rounded-panel p-1 text-[14px] text-ink" style={at(441, 820, 533, 48)}>
        <span className="flex h-10 items-center gap-2 rounded-control bg-(--color-heading) px-4 text-white">
          <AiIcon size={16} /> Foli AI
        </span>
        <span className="flex flex-1 items-center justify-evenly">
          <span className="flex items-center gap-2"><Plus size={15} /> Insert</span>
          <span className="flex items-center gap-2"><Type size={15} /> Format</span>
          <span className="flex items-center gap-2"><Paintbrush size={15} /> Style</span>
          <span className="h-6 w-px bg-(--color-line-strong)" />
          <span className="flex items-center gap-2"><Lock size={15} /> Share</span>
          <Ellipsis size={15} />
        </span>
      </div>

      <p className="absolute flex items-center gap-2 font-display text-[17px] font-semibold text-(--color-heading)" style={at(1163, 70)}>
        <AiIcon size={19} /> Foli AI
      </p>
      <X size={17} className="absolute text-muted" style={at(1389, 73)} />
      <div className="mk-app-well absolute grid grid-cols-3 rounded-control p-1 text-center text-[14px] text-muted" style={at(1160, 113, 256, 34)}>
        <span className="mk-app-row-on rounded-chip leading-[26px]">Write</span>
        <span className="leading-[26px]">Ask</span>
        <span className="leading-[26px]">Study</span>
      </div>
      <div className="mk-app-well absolute rounded-panel p-3 text-[14px] text-faint" style={at(1160, 156, 256, 86)}>
        Write a friendly intro paragraph…
        <span className="absolute bottom-2 right-2 grid size-7 place-items-center rounded-small bg-(--color-faint,#93939B) text-white">
          <ArrowUp size={15} />
        </span>
      </div>
      <p className="absolute text-[12px] leading-4 text-muted" style={at(1164, 248, 252)}>Write something new, or ask for a change (fix, shorten, reorganize) and Foli AI edits the note. ↵ to send.</p>
      <p className="absolute text-[11px] font-semibold uppercase tracking-[0.06em] text-muted" style={at(1164, 311)}>For this note</p>
      <div className="absolute grid grid-cols-2 gap-1.5" style={at(1160, 334, 256)}>
        {TOOLS.map(([I, name]) => (
          <span key={name} className="flex h-10 items-center gap-2.5 rounded-control bg-(--glass-hover) px-2.5 text-[14px]">
            <I size={14} className="flex-none text-muted" /> {name}
          </span>
        ))}
      </div>
      <p className="absolute text-[11px] font-semibold uppercase tracking-[0.06em] text-muted" style={at(1164, 620)}>Think it through</p>
      <p className="absolute text-[15px] font-semibold text-(--color-heading)" style={at(1164, 645)}>Decide</p>
      <div className="absolute space-y-1.5" style={at(1160, 674, 256)}>
        {DECIDE.map(([I, name, text]) => (
          <span key={name} className="flex gap-2.5 rounded-control bg-(--glass-hover) px-2.5 py-2 text-[14px] leading-5">
            <I size={14} className="mt-[3px] flex-none text-muted" />
            <span>
              {name}
              <span className="block text-[12px] leading-4 text-muted">{text}</span>
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

const KIND: Record<string, string> = { Email: "coral", Blog: "none", Video: "moss" };
const BOARD: { name: string; tone: string; cards: [string, string, string][] }[] = [
  { name: "Ideas", tone: "plum", cards: [["April newsletter", "Maya", "Email"]] },
  { name: "Doing", tone: "marigold", cards: [["Launch post", "Sam", "Blog"], ["Pricing page story", "Ines", "Blog"], ["Launch video", "Sam", "Video"]] },
  { name: "Done", tone: "moss", cards: [["Press kit email", "Maya", "Email"], ["Customer stories", "Ines", "Blog"]] },
];
const chip = (tone: string): CSSProperties => (tone === "none" ? { background: "#EFEFF1", color: "#1F1F22" } : { background: `var(--color-${tone}-soft)`, color: `var(--color-${tone}-ink)` });

export function AppBoard(_: { dark?: boolean }) {
  return (
    <Screen width={1440} height={900}>
      <NoteApp art="art-16" title="Content plan" serif="var(--font-newsreader)">
        <div style={{ fontFamily: "var(--font-dm-sans)" }}>
          <p className="absolute text-[17px]" style={at(66, 212)}>What we publish around the launch, and who owns it.</p>
          <div className="absolute overflow-hidden rounded-panel shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)]" style={at(65, 254, 696, 472)}>
            <div className="flex h-11 items-center gap-5 px-4 text-[14px] shadow-[inset_0_-1px_0_rgb(0_0_0/0.1)]">
              <b className="flex-1 font-semibold">Content plan</b>
              <span className="flex items-center gap-1.5"><Table2 size={13} /> Table</span>
              <span className="flex items-center gap-1.5 rounded-chip bg-black/5 px-2.5 py-1"><Columns3 size={13} /> Board</span>
              <span className="ml-16 flex items-center gap-1.5"><Download size={13} /> Export</span>
              <span className="flex items-center gap-1.5"><Settings2 size={13} /> View</span>
              <span className="flex items-center gap-1.5 rounded-control px-2.5 py-1 shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]">+ View <ChevronDown size={12} /></span>
            </div>
            <div className="flex w-[820px] gap-3 p-3">
              {BOARD.map((col) => (
                <div key={col.name} className="h-[404px] w-[256px] flex-none space-y-2 rounded-small bg-black/5 p-2">
                  <p className="flex items-center gap-3 px-1 text-[14px]">
                    <span className="rounded-tiny px-2 font-semibold leading-5" style={chip(col.tone)}>{col.name}</span> {col.cards.length}
                  </p>
                  {col.cards.map(([name, owner, kind]) => (
                    <div key={name} className={cx("rounded-small bg-white px-2.5 pb-1.5 pt-2.5 text-[14px] leading-5 shadow-[var(--shadow-hairline),var(--shadow-raised)]", name === "Launch video" && "brand-card-move")}>
                      <p className="font-medium">{name}</p>
                      <p>Owner: {owner}</p>
                      <p>Type: <span className="rounded-tiny px-2" style={chip(KIND[kind]!)}>{kind}</span></p>
                      <p className="mt-1 flex items-center gap-2">{col.name} <ChevronDown size={12} /></p>
                    </div>
                  ))}
                  <p className="px-2 text-[14px]">+ New</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </NoteApp>
    </Screen>
  );
}

const ROWS = [["Task", "Owner", "Status"], ["Press kit", "Maya", "Done"], ["Launch post", "Sam", "Doing"], ["Pricing page", "Ines", "Doing"]];
const LORA: CSSProperties = { fontFamily: "var(--font-lora)" };

/** The app on Spring launch, the note the home page shows, at `scale` of its full size. */
function LaunchWindow({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <div className="absolute origin-top-left overflow-hidden rounded-container shadow-[var(--shadow-hairline),var(--shadow-overlay)]" style={{ ...at(x, y, 1440, 900), transform: `scale(${scale})` }}>
      <NoteApp art="art-03" title="Spring launch" serif="var(--font-lora)">
        <div style={LORA}>
          <p className="absolute text-[17px]" style={at(66, 214)}>Launch day is Thursday the 12th. Here’s who does what.</p>
          <div className="absolute grid grid-cols-3 text-[15px]" style={at(65, 282, 500)}>
            {ROWS.flatMap((r, i) => r.map((c) => (
              <span key={c + i} className={cx("px-3 py-2.5 shadow-[inset_0_0_0_0.5px_rgb(11_54_43/0.25)]", !i && "font-semibold")}>{c}</span>
            )))}
          </div>
          <p className="absolute text-[14px] opacity-70" style={at(80, 462)}>+ Row&emsp;&ensp;+ Column</p>
        </div>
      </NoteApp>
    </div>
  );
}

/** The same note on an iPhone, 390 x 844 plus its frame. */
function LaunchPhone({ x, y, scale }: { x: number; y: number; scale: number }) {
  const glass = "grid h-11 place-items-center rounded-capsule bg-white shadow-[var(--shadow-hairline),var(--shadow-floating)]";
  return (
    <div className="absolute origin-top-left rounded-float bg-black p-2.5 shadow-(--shadow-overlay)" style={{ ...at(x, y, 410, 864), transform: `scale(${scale})` }}>
      <div className="relative h-full overflow-hidden rounded-float" style={{ background: artById("art-03").paper, color: artById("art-03").ink }}>
        <div className="h-[118px] bg-white" />
        <p className="absolute text-[17px] font-semibold text-black" style={at(46, 18)}>9:41</p>
        <span className={cx(glass, "absolute w-11")} style={at(16, 66)}><ChevronLeft size={20} /></span>
        <span className={cx(glass, "absolute grid-flow-col gap-1.5 px-3 text-[14px] font-medium text-black")} style={at(126, 66)}><FolderGlyph color="coral" size={15} /> Spring launch <ChevronRight size={13} /></span>
        <span className={cx(glass, "absolute grid-flow-col gap-5 px-4")} style={at(284, 66)}><Share size={18} /> <Ellipsis size={18} /></span>
        <div className="flex h-[154px] items-end rounded-t-container bg-cover bg-center px-5 pb-6" style={{ backgroundImage: `${deep("art-03", 50, 82)}, ${cover("art-03")}` }}>
          <p className="text-[34px] font-semibold leading-10 text-white" style={LORA}>Spring launch</p>
        </div>
        <div className="px-7 pt-5 text-[17px] leading-7" style={LORA}>
          Launch day is Thursday the 12th. Here’s who does what.
          <div className="mt-3 grid grid-cols-3 overflow-hidden rounded-control text-[14px] shadow-[inset_0_0_0_1px_rgb(11_54_43/0.2)]">
            {ROWS.flatMap((r, i) => r.map((c) => (
              <span key={c + i} className={cx("px-3 py-1.5 shadow-[inset_0_0_0_0.5px_rgb(11_54_43/0.2)]", !i && "bg-black/5 font-semibold")}>{c}</span>
            )))}
          </div>
        </div>
        <div className="absolute inset-x-0 bottom-0 flex h-[84px] items-start justify-between bg-gradient-to-t from-white to-transparent px-4 pt-2 text-black">
          <span className={cx(glass, "grid-flow-col gap-6 px-4")}><MessageSquare size={18} /> <Paintbrush size={18} /> <Type size={18} /></span>
          <span className={cx(glass, "grid-flow-col gap-5 pl-4 pr-2")}><AiIcon size={18} /> <span className="grid size-8 place-items-center rounded-capsule bg-black text-white"><Plus size={18} /></span></span>
        </div>
      </div>
    </div>
  );
}

/* The website -------------------------------------------------------------------------------------- */

const NAV: [LucideIcon | null, string][] = [[House, "Home"], [LayoutGrid, "Features"], [null, "Foli AI"], [LayoutTemplate, "Template gallery"], [CreditCard, "Pricing"], [Monitor, "Apps"], [Download, "Downloads"], [BookOpen, "Help Center"], [Newspaper, "Blog"], [Scale, "Compare"], [ShieldCheck, "Security"], [LifeBuoy, "Support"]];
const THEMES = ["art-03", "art-01", "art-30", "art-49", "art-09"];

const Themes = ({ x, y, size }: { x: number; y: number; size: number }) => (
  <span className="absolute flex gap-1.5 rounded-panel bg-white/25 p-1 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.35)]" style={at(x, y)}>
    {THEMES.map((id, i) => (
      <span key={id} className={cx("rounded-small bg-cover bg-center", !i && "shadow-[inset_0_0_0_2px_#fff]")} style={{ width: size, height: size, backgroundImage: cover(id) }} />
    ))}
  </span>
);

/** The painting, blurred until only its light is left. */
const Light = ({ veil }: { veil: string }) => (
  <>
    <div className="absolute -inset-24 bg-cover bg-center blur-[48px] saturate-125" style={{ backgroundImage: cover("art-03") }} />
    <div className="absolute inset-0" style={{ background: veil }} />
  </>
);

export function SiteHome(_: { dark?: boolean }) {
  const irises = artById("art-03");
  return (
    <Screen width={1440} height={900}>
      <div className="absolute inset-0 overflow-hidden"><Light veil="rgb(238 238 241 / 0.7)" /></div>
      <span className="absolute text-(--color-heading)" style={at(24, 21)}><FoleviLogo height={26} title={null} /></span>
      <div className="absolute space-y-0.5" style={at(18, 68, 178)}>
        {NAV.map(([I, name]) => <SideRow key={name} icon={I ?? undefined} ai={!I} label={name} on={name === "Home"} />)}
      </div>
      <div className="mk-app-glass absolute flex items-center rounded-panel px-1 text-[14px] font-semibold text-(--color-heading)" style={at(214, 8, 1218, 44)}>
        <ArrowUp size={15} className="mx-2.5 opacity-30" />
        <span className="mx-2.5 h-5 w-px bg-black/10" />
        <span className="flex h-9 items-center gap-2 rounded-control bg-white px-2.5 shadow-(--shadow-hairline)"><House size={14} /> Home</span>
        <span className="flex-1" />
        <span className="mr-1.5 grid h-9 w-[92px] place-items-center rounded-control bg-white shadow-(--shadow-hairline)">Sign in</span>
        <span className="grid h-9 w-[92px] place-items-center rounded-control bg-(--color-accent) text-white">Sign up</span>
      </div>
      <div className="absolute overflow-hidden rounded-container" style={at(214, 60, 1218, 832)}>
        <Light veil="rgb(250 250 252 / 0.2)" />
        <div className="absolute overflow-hidden rounded-t-container" style={{ ...at(41, 32, 1136, 820), background: irises.paper }}>
          <div className="brand-art h-[560px]" style={screenArt("art-03", deep("art-03", 50, 75))} />
          <p className="absolute whitespace-nowrap font-display text-[66px] font-semibold leading-[76px] tracking-[-0.024em] text-white" style={at(58, 84)}>
            Folevi is a digital workspace<br />for <TypingWord />
          </p>
          <Themes x={922} y={20} size={34} />
          <LaunchWindow x={56} y={300} scale={0.647} />
          <LaunchPhone x={834} y={424} scale={0.6} />
        </div>
      </div>
    </Screen>
  );
}

const TASKS: [string, boolean][] = [["Book the photographer", true], ["Send the press kit", false], ["Confirm the venue for Friday", false]];

function StudioNote({ size }: { size: "large" | "small" }) {
  const big = size === "large";
  return (
    <div className={cx("text-[#0B362B]", big ? "px-6 pt-5" : "px-4 pt-3.5")}>
      <p className={cx("font-display font-semibold", big ? "text-[26px] leading-8" : "text-[19px] leading-6")}>Studio launch</p>
      <div className={cx(big ? "mt-4 space-y-2 text-[13px]" : "origin-top-left mt-2.5 w-[200px] scale-[0.8] space-y-1.5 text-[12px]")}>
        <p className="opacity-50">Friday, 10:00 at the studio</p>
        {TASKS.map(([t, done], i) => (
          <p key={t} className={i === 1 ? "brand-tick flex items-center gap-2.5 whitespace-nowrap" : "flex items-center gap-2.5 whitespace-nowrap"}>
            <span className={cx("grid size-3.5 flex-none place-items-center rounded-tiny", done ? "bg-[#006E58] text-white" : "bg-white shadow-[inset_0_0_0_1.5px_rgb(11_54_43/0.35)]")}>{done || i === 1 ? <Check size={10} /> : null}</span>
            <span className={done ? "line-through opacity-50" : "font-medium"}>{t}</span>
          </p>
        ))}
        <span className="block h-1.5 w-[198px] max-w-full rounded-tiny bg-[#0B362B]/12" />
        <span className="block h-1.5 w-[146px] rounded-tiny bg-[#0B362B]/12" />
      </div>
    </div>
  );
}

export function ShareImage(_: { dark?: boolean }) {
  return (
    <Screen width={1200} height={630}>
      <div className="brand-art absolute inset-0" style={screenArt("art-03", "linear-gradient(90deg, rgb(0 34 27 / 0.9) 0%, rgb(0 34 27 / 0.78) 42%, rgb(0 34 27 / 0.35) 70%, rgb(0 34 27 / 0.2) 100%)")} />
      <svg viewBox="0 0 2021 512" className="absolute" style={at(72, 64, 158, 40)}>
        <image href={MARK_SRC} width="512" height="512" />
        {LETTER_PATHS.map((d) => <path key={d.slice(0, 16)} d={d} fill="#fff" />)}
      </svg>
      <p className="absolute whitespace-nowrap font-display text-[58px] font-semibold leading-[63px] tracking-[-0.9px] text-white" style={at(72, 157)}>Folevi is a digital<br />workspace for notes,<br />docs and tasks.</p>
      <div style={{ fontFamily: "var(--font-inter)" }}>
        <span className="absolute grid place-items-center rounded-small bg-white text-[20px] font-semibold text-[#0B362B]" style={at(72, 520, 162, 46)}>Free to start</span>
        <span className="absolute whitespace-nowrap text-[21px] font-medium text-white/85" style={at(250, 527)}>On the web, Mac, iPhone and iPad</span>
        <div className="absolute overflow-hidden rounded-container bg-[#EAFAF4] shadow-(--shadow-overlay)" style={at(610, 92, 500, 400)}>
          <div className="flex h-[34px] items-center bg-[#F7F7F6] px-3.5 shadow-[inset_0_-1px_0_#E6E6E3]"><Lights /></div>
          <div className="absolute space-y-1 bg-[#F7F7F6] px-2 pt-3 text-[12px] font-medium text-[#55524F] shadow-[inset_-1px_0_0_#E6E6E3]" style={at(0, 34, 128, 366)}>
            {["Home", "Today", "Tasks", "Studio launch", "Seed library", "Weekly reset"].map((n) => <p key={n} className={cx("rounded-small px-2 leading-[25px]", n === "Studio launch" && "bg-black/6 text-[#1D1814]")}>{n}</p>)}
          </div>
          <div className="absolute" style={at(128, 34, 372)}>
            <div className="brand-art h-[92px]" style={screenArt("art-03")} />
            <StudioNote size="large" />
          </div>
        </div>
        <div className="absolute rounded-float bg-[#141414] p-3 shadow-(--shadow-overlay)" style={at(1000, 236, 199, 352)}>
          <div className="relative h-full overflow-hidden rounded-sheet bg-[#EAFAF4]">
            <div className="h-24 bg-cover bg-center" style={{ backgroundImage: cover("art-03") }} />
            <span className="absolute rounded-small bg-[#141414]" style={at(54, 8, 50, 15)} />
            <StudioNote size="small" />
          </div>
        </div>
      </div>
    </Screen>
  );
}
