import type { ReactNode } from "react";
import {
  BarChart3,
  Bell,
  CalendarDays,
  Check,
  Columns2,
  Copy,
  Eye,
  FileText,
  Globe,
  KeyRound,
  Lock,
  Mail,
  Map as MapIcon,
  Pin,
  Plug,
  Plus,
  Repeat,
  ScanFace,
  Scissors,
  Share,
  ShieldCheck,
  StickyNote,
  Waypoints,
  Webhook,
  X,
} from "lucide-react";
import { SyncMark } from "../SyncMarks";
import { Avatar } from "../people";
import { cx } from "../ui";

/*
 * Pictures for the feature pages added on 2026-12-02 (Vault, split view, publishing, live collaboration, connected
 * apps, presenting, repeating tasks, the iPhone and iPad extras, rich blocks, email-in and the clipper, app lock,
 * the free apps' sync places and databases). Each is drawn with the app's own labels and is one image for
 * assistive tech, described in its label. Text inside them uses the app's sizes only (.mk-ui-11/12/13).
 */

function Frame({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div role="img" aria-label={label} className={cx("mk-app-pop mx-auto w-full overflow-hidden rounded-panel mk-ui-13 text-ink", className)}>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

function TitleRow({ icon, title, right }: { icon?: ReactNode; title: string; right?: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 border-b border-(--color-line) px-4 py-3">
      {icon ? <span className="flex-none text-muted">{icon}</span> : null}
      <p className="min-w-0 flex-1 truncate font-semibold text-(--color-heading)">{title}</p>
      {right}
    </div>
  );
}

function Toggle({ on }: { on: boolean }) {
  return (
    <span className={cx("relative inline-block h-[18px] w-8 flex-none rounded-container", on ? "bg-(--color-heading)" : "bg-(--color-line)")}>
      <span className={cx("absolute top-[2px] size-[14px] rounded-container bg-(--color-surface)", on ? "left-[16px]" : "left-[2px]")} />
    </span>
  );
}

function Lines({ widths }: { widths: string[] }) {
  return (
    <div className="space-y-1.5">
      {widths.map((w, i) => (
        <span key={i} className="block h-[6px] rounded-tiny bg-(--color-line)" style={{ width: w }} />
      ))}
    </div>
  );
}

/* Vault ----------------------------------------------------------------------------------------------- */

export function VaultPicture() {
  const items = [
    { icon: <KeyRound size={14} />, name: "Bank", detail: "maya@example.com", tag: "Reused", tone: "text-warning" },
    { icon: <ShieldCheck size={14} />, name: "GitHub", detail: "2FA code 481 093", tag: "18 s", tone: "text-muted" },
    { icon: <KeyRound size={14} />, name: "Studio Wi-Fi", detail: "Password", tag: "Strong", tone: "text-muted" },
    { icon: <FileText size={14} />, name: "Passport scan.pdf", detail: "File, 1.2 MB", tag: "", tone: "" },
    { icon: <StickyNote size={14} />, name: "Recovery codes", detail: "Secure note", tag: "", tone: "" },
  ];
  return (
    <Frame
      className="max-w-[560px]"
      label="The Vault, unlocked. Passwords, a live two-factor code, a file and a secure note are listed. Health shows one reused password and nothing found in a data breach. A row offers to import from 1Password, Bitwarden, LastPass, Chrome, Safari or Firefox."
    >
      <TitleRow icon={<Lock size={15} />} title="Vault" right={<span className="mk-ui-12 text-muted">End-to-end encrypted</span>} />
      <div className="grid grid-cols-3 gap-2 border-b border-(--color-line) px-4 py-3 mk-ui-12">
        {[
          ["Breached", "0"],
          ["Reused", "1"],
          ["Weak", "0"],
        ].map(([k, n]) => (
          <span key={k} className="rounded-chip bg-(--color-surface-sunken) px-2.5 py-2">
            <span className="block text-muted">{k}</span>
            <span className="block font-semibold text-(--color-heading)">{n}</span>
          </span>
        ))}
      </div>
      <ul className="divide-y divide-(--mk-hair)">
        {items.map((item) => (
          <li key={item.name} className="flex items-center gap-3 px-4 py-2.5">
            <span className="grid size-7 flex-none place-items-center rounded-chip bg-(--color-surface-sunken) text-muted">{item.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-(--color-heading)">{item.name}</span>
              <span className="block truncate mk-ui-12 text-muted">{item.detail}</span>
            </span>
            {item.tag ? <span className={cx("flex-none mk-ui-12", item.tone)}>{item.tag}</span> : null}
            <Copy size={13} className="flex-none text-faint" />
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-2 border-t border-(--color-line) bg-(--mk-well) px-4 py-2.5 mk-ui-12 text-muted">
        <span>Import from 1Password, Bitwarden, LastPass, Chrome, Safari, Firefox</span>
      </div>
    </Frame>
  );
}

/* Split view and tabs ------------------------------------------------------------------------------------ */

export function SplitPicture() {
  const panes = [
    { title: "Launch plan", lines: ["90%", "70%", "84%", "40%"] },
    { title: "Research notes", lines: ["80%", "92%", "60%"] },
    { title: "Copy draft", lines: ["76%", "88%", "50%", "66%"] },
  ];
  return (
    <div
      role="img"
      aria-label="A Folevi window with a tab strip and three notes side by side in resizable panes: Launch plan, Research notes and Copy draft. A fourth note, Checklist, floats on top in a small window."
      className="relative mx-auto w-full max-w-[860px] mk-ui-12"
    >
      <div aria-hidden="true">
        <div className="mk-app-pop overflow-hidden rounded-panel">
          <div className="flex items-center gap-1 border-b border-(--color-line) px-3 py-2">
            {["Launch plan", "Research notes", "Copy draft", "Inbox"].map((t, i) => (
              <span key={t} className={cx("truncate rounded-chip px-2.5 py-1", i < 3 ? "mk-app-row-on text-(--color-heading)" : "text-muted")}>
                {t}
              </span>
            ))}
            <Plus size={13} className="ml-1 text-faint" />
            <span className="ml-auto flex items-center gap-1 text-muted">
              <Columns2 size={13} /> 3 panes
            </span>
          </div>
          <div className="grid grid-cols-3 divide-x divide-(--mk-hair)">
            {panes.map((p, i) => (
              <div key={p.title} className={cx("min-h-[200px] p-4", i === 0 && "bg-(--color-surface)")}>
                <p className="mk-ui-13 font-semibold text-(--color-heading)">{p.title}</p>
                <div className="mt-3">
                  <Lines widths={p.lines} />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="mk-app-pop absolute -bottom-6 right-4 w-[200px] rounded-panel p-3 shadow-(--shadow-lifted) sm:right-10">
          <p className="flex items-center gap-1.5 font-semibold text-(--color-heading)">
            <Pin size={12} /> Checklist
          </p>
          <ul className="mt-2 space-y-1 text-ink">
            <li className="flex items-center gap-1.5">
              <Check size={12} /> Book venue
            </li>
            <li className="flex items-center gap-1.5 text-muted">
              <span className="size-3 rounded-tiny border border-(--color-line)" /> Send invites
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}

/* Publish to the web ------------------------------------------------------------------------------------- */

export function PublishPicture() {
  return (
    <Frame
      className="max-w-[520px]"
      label="The Publish panel. Theme: Note, Article, Docs or Minimal, with Article picked. A password and an expiry date are set, Let search engines find it is off, and the link has been opened 12 times. A Present button sits beside Copy link."
    >
      <TitleRow icon={<Globe size={15} />} title="Publish to the web" right={<X size={14} className="text-muted" />} />
      <div className="space-y-4 px-4 py-4">
        <div>
          <p className="mk-ui-12 font-semibold text-(--color-heading)">Theme</p>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {["Note", "Article", "Docs", "Minimal"].map((t) => (
              <span key={t} className={cx("rounded-chip px-2 py-2 text-center mk-ui-12", t === "Article" ? "bg-(--mk-violet-soft) font-medium text-(--mk-violet-ink)" : "bg-(--color-surface-sunken) text-ink")}>
                {t}
              </span>
            ))}
          </div>
        </div>
        <ul className="space-y-2.5">
          <li className="flex items-center gap-2">
            <Lock size={13} className="text-muted" />
            <span className="flex-1">Password</span>
            <span className="mk-ui-12 text-muted">••••••</span>
          </li>
          <li className="flex items-center gap-2">
            <CalendarDays size={13} className="text-muted" />
            <span className="flex-1">Expires</span>
            <span className="mk-ui-12 text-muted">Jan 31</span>
          </li>
          <li className="flex items-center gap-2">
            <Eye size={13} className="text-muted" />
            <span className="flex-1">Let search engines find it</span>
            <Toggle on={false} />
          </li>
        </ul>
        <div className="flex items-center gap-2 rounded-chip border border-(--color-line) px-3 py-2">
          <span className="min-w-0 flex-1 truncate font-mono mk-ui-12">…/s/k3Jd••••</span>
          <span className="mk-ui-12 text-muted">12 views</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <span className="mk-btn mk-btn-secondary h-8 mk-ui-12">Present</span>
          <span className="mk-btn mk-btn-primary h-8 mk-ui-12">Copy link</span>
        </div>
      </div>
    </Frame>
  );
}

/* Live collaboration ------------------------------------------------------------------------------------ */

export function CollabPicture() {
  return (
    <div
      role="img"
      aria-label="A note open by three people. Their pictures sit in the note's header, and Ines's and Sam's carets show where each is typing, labeled with their names. Beside it, the Changes inbox lists two notes edited since you last looked, one by Ines and one by a connected app, each with Review."
      className="mx-auto grid w-full max-w-[860px] items-start gap-5 mk-ui-13 md:grid-cols-[1.4fr_1fr]"
    >
      <div aria-hidden="true" className="mk-app-pop overflow-hidden rounded-panel">
        <div className="flex items-center gap-2 border-b border-(--color-line) px-4 py-3">
          <p className="flex-1 font-semibold text-(--color-heading)">Spring menu</p>
          <span className="flex -space-x-1.5">
            <Avatar who="ines" size={22} className="ring-2 ring-(--color-surface-raised)" />
            <Avatar who="sam" size={22} className="ring-2 ring-(--color-surface-raised)" />
            <Avatar who="maya" size={22} className="ring-2 ring-(--color-surface-raised)" />
          </span>
        </div>
        <div className="space-y-3 px-4 py-4 leading-relaxed text-ink">
          <p>
            Starters: pea soup, radishes with butter
            <span className="relative mx-px inline-block h-[15px] w-[2px] translate-y-[3px] bg-[#7c5cff]">
              <span className="absolute -top-4 left-0 rounded-tiny bg-[#7c5cff] px-1 mk-ui-11 text-white">Ines</span>
            </span>
          </p>
          <p>
            Mains: lamb with mint, spring
            <span className="relative mx-px inline-block h-[15px] w-[2px] translate-y-[3px] bg-[#2f9e6e]">
              <span className="absolute -top-4 left-0 rounded-tiny bg-[#2f9e6e] px-1 mk-ui-11 text-white">Sam</span>
            </span>{" "}
            risotto
          </p>
          <Lines widths={["70%", "45%"]} />
        </div>
      </div>
      <div aria-hidden="true" className="mk-app-pop overflow-hidden rounded-panel">
        <TitleRow icon={<Bell size={14} />} title="Changes" right={<span className="mk-ui-12 text-muted">2 new</span>} />
        <ul className="divide-y divide-(--mk-hair)">
          <li className="flex items-center gap-2.5 px-4 py-3">
            <Avatar who="ines" size={24} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-(--color-heading)">Spring menu</span>
              <span className="block truncate mk-ui-12 text-muted">Ines · 4 lines</span>
            </span>
            <span className="mk-ui-12 font-medium text-(--color-heading)">Review</span>
          </li>
          <li className="flex items-center gap-2.5 px-4 py-3">
            <span className="grid size-6 place-items-center rounded-chip bg-(--color-surface-sunken) text-muted">
              <Plug size={13} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-(--color-heading)">Supplier list</span>
              <span className="block truncate mk-ui-12 text-muted">Connected app · 1 line</span>
            </span>
            <span className="mk-ui-12 font-medium text-(--color-heading)">Review</span>
          </li>
        </ul>
      </div>
    </div>
  );
}

/* Connected apps -------------------------------------------------------------------------------------------- */

export function ConnectedPicture() {
  const rows = [
    { icon: <Waypoints size={14} />, name: "MCP server", detail: "For AI apps that support MCP" },
    { icon: <KeyRound size={14} />, name: "REST API", detail: "Tokens you make and revoke" },
    { icon: <Webhook size={14} />, name: "Webhooks", detail: "Signed events, up to five" },
  ];
  return (
    <Frame
      className="max-w-[520px]"
      label="Settings, Connected apps: the MCP server for AI apps, the REST API with your own tokens, and signed webhooks. Review edits from apps before they apply is switched on, and one proposed change waits with Approve and Decline."
    >
      <TitleRow icon={<Plug size={15} />} title="Connected apps" />
      <ul className="divide-y divide-(--mk-hair)">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center gap-3 px-4 py-2.5">
            <span className="grid size-7 flex-none place-items-center rounded-chip bg-(--color-surface-sunken) text-muted">{r.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-(--color-heading)">{r.name}</span>
              <span className="block truncate mk-ui-12 text-muted">{r.detail}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="border-t border-(--color-line) px-4 py-3">
        <p className="flex items-center gap-2">
          <span className="flex-1">Review edits from apps before they apply</span>
          <Toggle on />
        </p>
        <div className="mt-3 rounded-chip bg-(--color-surface-sunken) p-3">
          <p className="mk-ui-12 text-muted">Proposed by an app · Supplier list</p>
          <p className="mt-1">
            <span className="line-through decoration-(--color-ink-faint)">Order 20 crates</span> Order 24 crates
          </p>
          <div className="mt-2 flex gap-2">
            <span className="mk-btn mk-btn-primary h-7 px-2.5 mk-ui-12">Approve</span>
            <span className="mk-btn mk-btn-secondary h-7 px-2.5 mk-ui-12">Decline</span>
          </div>
        </div>
      </div>
    </Frame>
  );
}

/* Presentations ------------------------------------------------------------------------------------------ */

export function PresentPicture() {
  return (
    <div
      role="img"
      aria-label="A note presented as slides, full screen: a 16:9 slide in the note's own theme with the heading Quarterly plan and three points, slide 2 of 8 shown at the bottom."
      className="mx-auto w-full max-w-[760px]"
    >
      <div aria-hidden="true" className="overflow-hidden rounded-panel bg-[#16161a] p-5 sm:p-8">
        {/* Drawn as SVG so the slide's type scales with the picture, as a real slide does with the screen. */}
        <svg viewBox="0 0 320 180" className="mx-auto block w-full rounded-control shadow-(--shadow-lifted)" style={{ fontFamily: "var(--font-display)" }}>
          <rect width="320" height="180" fill="#f6f1e7" />
          <text x="24" y="36" fontSize="7" letterSpacing="0.8" fill="#2a2620" opacity="0.6">
            QUARTERLY PLAN
          </text>
          <text x="24" y="62" fontSize="19" fontWeight="600" fill="#2a2620">
            Three things for spring
          </text>
          {["1. Open the second kitchen", "2. Hire two line cooks", "3. New lunch menu by April"].map((t, i) => (
            <text key={t} x="24" y={96 + i * 18} fontSize="9.5" fill="#2a2620" style={{ fontFamily: "var(--font-sans)" }}>
              {t}
            </text>
          ))}
        </svg>
        <p className="mt-4 text-center mk-ui-12 text-white/70">2 / 8 · Esc to leave</p>
      </div>
    </div>
  );
}

/* Repeating tasks and calendar feeds -------------------------------------------------------------------- */

export function RecurringPicture() {
  return (
    <div
      role="img"
      aria-label="A task, Water the plants, set to repeat every week, with the repeat menu showing Every day, Every weekday, Every week, Every 2 weeks, Every month and Every year. Beside it, Calendar settings with a subscribed calendar, Team holidays, and a private link to your tasks for your calendar app."
      className="mx-auto grid w-full max-w-[860px] items-start gap-5 mk-ui-13 md:grid-cols-2"
    >
      <div aria-hidden="true" className="mk-app-pop overflow-hidden rounded-panel">
        <div className="flex items-center gap-2.5 border-b border-(--color-line) px-4 py-3">
          <span className="size-3.5 rounded-tiny border border-(--color-ink-faint)" />
          <p className="flex-1 font-medium text-(--color-heading)">Water the plants</p>
          <span className="inline-flex items-center gap-1 rounded-chip bg-(--mk-violet-soft) px-2 py-0.5 mk-ui-12 text-(--mk-violet-ink)">
            <Repeat size={11} /> Every week
          </span>
        </div>
        <ul className="p-1.5">
          {["Never", "Every day", "Every weekday", "Every week", "Every 2 weeks", "Every month", "Every year"].map((o) => (
            <li key={o} className={cx("flex h-7 items-center rounded-chip px-2.5", o === "Every week" && "mk-app-row-on")}>
              <span className="flex-1">{o}</span>
              {o === "Every week" ? <Check size={12} /> : null}
            </li>
          ))}
        </ul>
      </div>
      <div aria-hidden="true" className="mk-app-pop overflow-hidden rounded-panel">
        <TitleRow icon={<CalendarDays size={14} />} title="Calendars" />
        <div className="space-y-3 px-4 py-3">
          <p className="mk-ui-12 font-semibold text-(--color-heading)">Subscribed</p>
          <p className="flex items-center gap-2">
            <span className="size-2.5 rounded-container bg-[#2f9e6e]" />
            <span className="flex-1">Team holidays</span>
            <span className="mk-ui-12 text-muted">ICS</span>
          </p>
          <p className="flex items-center gap-2 text-muted">
            <Plus size={12} /> Add a calendar link
          </p>
          <p className="border-t border-(--color-line) pt-3 mk-ui-12 font-semibold text-(--color-heading)">Your tasks in your calendar app</p>
          <p className="flex items-center gap-2 rounded-chip bg-(--color-surface-sunken) px-2.5 py-2">
            <span className="min-w-0 flex-1 truncate font-mono mk-ui-12">…/calendar/••••.ics</span>
            <Copy size={12} className="text-muted" />
          </p>
        </div>
      </div>
    </div>
  );
}

/* iPhone and iPad -------------------------------------------------------------------------------------------- */

export function PhoneExtrasPicture() {
  return (
    <div
      role="img"
      aria-label="Folevi on iPhone: a Today widget with three tasks, a Recent notes widget, a Quick Add Task button in Control Center, and the share sheet's Save to Folevi."
      className="mx-auto grid w-full max-w-[760px] grid-cols-2 gap-4 mk-ui-12 sm:grid-cols-4"
    >
      <div aria-hidden="true" className="mk-app-pop col-span-2 rounded-container p-4">
        <p className="font-semibold text-(--color-heading)">Today</p>
        <ul className="mt-2 space-y-1.5 text-ink">
          {["Call the plumber", "Pay rent", "Pick up the prints"].map((t) => (
            <li key={t} className="flex items-center gap-2">
              <span className="size-3 rounded-tiny border border-(--color-ink-faint)" /> {t}
            </li>
          ))}
        </ul>
      </div>
      <div aria-hidden="true" className="mk-app-pop col-span-2 rounded-container p-4">
        <p className="font-semibold text-(--color-heading)">Recent notes</p>
        <ul className="mt-2 space-y-1.5 text-ink">
          {["Trip to Lisbon", "Book club", "Garden plan"].map((t) => (
            <li key={t} className="flex items-center gap-2">
              <FileText size={12} className="text-muted" /> {t}
            </li>
          ))}
        </ul>
      </div>
      <div aria-hidden="true" className="col-span-1 grid place-items-center gap-2 rounded-container bg-[#1c1c20] p-4 text-center text-white/90">
        <span className="grid size-12 place-items-center rounded-container bg-white/15">
          <Plus size={18} />
        </span>
        <span>Quick Add Task</span>
      </div>
      <div aria-hidden="true" className="mk-app-pop col-span-1 grid place-items-center gap-2 rounded-container p-4 text-center sm:col-span-3 sm:flex sm:justify-start">
        <Share size={16} className="text-muted" />
        <span className="font-medium text-(--color-heading)">Save to Folevi</span>
        <span className="text-muted max-sm:hidden">from the share sheet in any app</span>
      </div>
    </div>
  );
}

/* Rich blocks ------------------------------------------------------------------------------------------------ */

export function RichBlocksPicture() {
  const tile = "mk-app-pop rounded-panel p-3";
  return (
    <div
      role="img"
      aria-label="Eight blocks from a Folevi note: a mind map, sticky notes, a wireframe, a bar chart, tabs, two columns, a synced block and a YouTube embed."
      className="mx-auto grid w-full max-w-[900px] grid-cols-2 gap-3 mk-ui-12 sm:grid-cols-4"
    >
      <div aria-hidden="true" className={tile}>
        <p className="flex items-center gap-1.5 text-muted">
          <MapIcon size={12} /> Mind map
        </p>
        <svg viewBox="0 0 120 60" className="mt-2 w-full" fill="none" stroke="currentColor" strokeWidth="1.25">
          <path d="M60 30 L20 12 M60 30 L20 48 M60 30 L100 14 M60 30 L100 46" className="text-(--color-line)" />
          <rect x="44" y="23" width="32" height="14" rx="5" className="fill-(--mk-violet-soft) text-(--mk-violet-ink)" />
          {[
            [8, 6],
            [8, 42],
            [88, 8],
            [88, 40],
          ].map(([x, y]) => (
            <rect key={`${x}-${y}`} x={x} y={y} width="24" height="11" rx="4" className="fill-(--color-surface-sunken) text-(--color-line)" />
          ))}
        </svg>
      </div>
      <div aria-hidden="true" className={tile}>
        <p className="flex items-center gap-1.5 text-muted">
          <StickyNote size={12} /> Stickies
        </p>
        <div className="mt-2 grid grid-cols-2 gap-1.5 text-[#3b3320]">
          <span className="-rotate-2 rounded-tiny bg-[#ffe58a] p-1.5">Ideas</span>
          <span className="rotate-1 rounded-tiny bg-[#bde6c8] p-1.5">Done</span>
          <span className="rotate-1 rounded-tiny bg-[#cfe0ff] p-1.5">Ask Sam</span>
          <span className="-rotate-1 rounded-tiny bg-[#ffd1dc] p-1.5">Later</span>
        </div>
      </div>
      <div aria-hidden="true" className={tile}>
        <p className="text-muted">Wireframe</p>
        <div className="mt-2 space-y-1.5 rounded-chip border border-dashed border-(--color-ink-faint) p-2">
          <span className="block h-2 w-1/2 rounded-tiny bg-(--color-line)" />
          <span className="block h-6 rounded-tiny border border-(--color-line)" />
          <span className="block h-3 w-1/3 rounded-tiny bg-(--color-heading)" />
        </div>
      </div>
      <div aria-hidden="true" className={tile}>
        <p className="flex items-center gap-1.5 text-muted">
          <BarChart3 size={12} /> Chart
        </p>
        <div className="mt-2 flex h-[52px] items-end gap-1.5">
          {[40, 70, 55, 90, 65].map((h, i) => (
            <span key={i} className="flex-1 rounded-t-tiny bg-(--mk-violet-ink) opacity-80" style={{ height: `${h}%` }} />
          ))}
        </div>
      </div>
      <div aria-hidden="true" className={tile}>
        <div className="flex gap-1 border-b border-(--color-line) pb-1.5">
          <span className="rounded-chip bg-(--color-surface-sunken) px-1.5 font-medium text-(--color-heading)">Mac</span>
          <span className="px-1.5 text-muted">iPhone</span>
          <span className="px-1.5 text-muted">Web</span>
        </div>
        <div className="mt-2">
          <Lines widths={["90%", "60%"]} />
        </div>
      </div>
      <div aria-hidden="true" className={tile}>
        <p className="text-muted">Columns</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Lines widths={["100%", "80%", "60%"]} />
          <Lines widths={["90%", "100%", "50%"]} />
        </div>
      </div>
      <div aria-hidden="true" className={tile}>
        <p className="text-muted">Synced block</p>
        <div className="mt-2 rounded-chip border-l-2 border-(--mk-violet-ink) bg-(--color-surface-sunken) p-2">
          <p className="text-ink">Office hours: 9 to 5</p>
          <p className="mt-0.5 mk-ui-11 text-muted">In 3 notes</p>
        </div>
      </div>
      <div aria-hidden="true" className={tile}>
        <p className="text-muted">Embed</p>
        <div className="mt-2 grid aspect-[16/9] place-items-center rounded-chip bg-[#16161a]">
          <span className="grid h-5 w-7 place-items-center rounded-tiny bg-[#ff0033]">
            <span className="ml-0.5 size-0 border-y-[4px] border-l-[7px] border-y-transparent border-l-white" />
          </span>
        </div>
      </div>
    </div>
  );
}

/* Email to Folevi and the web clipper --------------------------------------------------------------------- */

export function CapturePicture() {
  return (
    <div
      role="img"
      aria-label="An email sent to a private Folevi address, n-••••@folevi.com, with the subject Flight confirmation, becoming a note in the Inbox. Beside it, the Folevi Web Clipper in the browser saving an article as a clean note."
      className="mx-auto grid w-full max-w-[860px] items-start gap-5 mk-ui-13 md:grid-cols-2"
    >
      <div aria-hidden="true" className="mk-app-pop overflow-hidden rounded-panel">
        <TitleRow icon={<Mail size={14} />} title="New message" />
        <div className="divide-y divide-(--mk-hair)">
          <p className="flex gap-2 px-4 py-2">
            <span className="w-12 text-muted">To</span>
            <span className="font-mono mk-ui-12">n-••••@folevi.com</span>
          </p>
          <p className="flex gap-2 px-4 py-2">
            <span className="w-12 text-muted">Subject</span>
            <span>Flight confirmation</span>
          </p>
          <div className="px-4 py-3">
            <Lines widths={["85%", "60%", "70%"]} />
          </div>
        </div>
        <p className="flex items-center gap-2 border-t border-(--color-line) bg-(--mk-well) px-4 py-2.5 mk-ui-12 text-muted">
          <Check size={12} /> Saved as a note in your Inbox
        </p>
      </div>
      <div aria-hidden="true" className="mk-app-pop overflow-hidden rounded-panel">
        <TitleRow icon={<Scissors size={14} />} title="Folevi Web Clipper" />
        <div className="space-y-3 px-4 py-4">
          <div className="grid grid-cols-2 gap-2 mk-ui-12">
            <span className="rounded-chip bg-(--mk-violet-soft) px-2 py-2 text-center font-medium text-(--mk-violet-ink)">Article</span>
            <span className="rounded-chip bg-(--color-surface-sunken) px-2 py-2 text-center">Selection</span>
          </div>
          <p className="font-semibold text-(--color-heading)">How to grow tomatoes on a balcony</p>
          <Lines widths={["100%", "92%", "75%"]} />
          <span className="mk-btn mk-btn-primary h-8 w-full mk-ui-12">Save to Inbox</span>
        </div>
      </div>
    </div>
  );
}

/* App lock ------------------------------------------------------------------------------------------------- */

export function LockPicture() {
  return (
    <div
      role="img"
      aria-label="Folevi locked on an iPhone: the note list is hidden behind a lock screen that says Folevi is locked, with an Unlock with Face ID button."
      className="mx-auto w-full max-w-[300px]"
    >
      <div aria-hidden="true" className="mk-app-pop rounded-container p-3">
        <div className="grid aspect-[9/16] place-items-center rounded-container bg-(--color-surface-sunken) p-6 text-center">
          <div>
            <span className="mx-auto grid size-14 place-items-center rounded-container bg-(--color-surface) text-(--color-heading) shadow-(--shadow-control)">
              <ScanFace size={26} strokeWidth={1.25} />
            </span>
            <p className="mt-4 mk-ui-13 font-semibold text-(--color-heading)">Folevi is locked</p>
            <p className="mt-1 mk-ui-12 text-muted">Your notes stay hidden until you unlock.</p>
            <span className="mk-btn mk-btn-primary mt-5 h-8 px-3 mk-ui-12">Unlock with Face ID</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* The free apps' sync places --------------------------------------------------------------------------------- */

export function SyncPlacesPicture() {
  const places = [
    { mark: <SyncMark name="icloud" size={18} />, title: "iCloud Drive", detail: "Your iPhone, iPad and Mac" },
    { mark: <SyncMark name="dropbox" size={18} />, title: "Dropbox", detail: "Only its own folder, Apps › Folevi" },
    { mark: <SyncMark name="gdrive" size={18} />, title: "Google Drive", detail: "Only the files it makes" },
  ];
  return (
    <Frame
      className="max-w-[460px]"
      label="Where should your library live? iCloud Drive, Dropbox or Google Drive, a folder you choose, or this device only. No account needed."
    >
      <div className="px-4 pb-4 pt-4">
        <p className="font-semibold text-(--color-heading)">Where should your library live?</p>
        <p className="mt-0.5 mk-ui-12 text-muted">No account. Folevi’s servers never see these notes.</p>
        <ul className="mt-3 space-y-2">
          {places.map((p, i) => (
            <li key={p.title} className={cx("flex items-center gap-3 rounded-control px-3 py-2.5", i === 0 ? "bg-(--mk-violet-soft)" : "bg-(--color-surface-sunken)")}>
              <span className="grid size-7 flex-none place-items-center rounded-chip bg-(--color-surface)">{p.mark}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-(--color-heading)">{p.title}</span>
                <span className="block truncate mk-ui-12 text-muted">{p.detail}</span>
              </span>
              {i === 0 ? <Check size={14} className="text-(--color-heading)" /> : null}
            </li>
          ))}
          <li className="flex gap-2 px-1 pt-1 mk-ui-12 text-muted">Or a folder you choose, or this device only</li>
        </ul>
      </div>
    </Frame>
  );
}

/* Databases --------------------------------------------------------------------------------------------------- */

export function DatabasePicture() {
  const cols = [
    { name: "To do", cards: [["Menu photos", "Ines"], ["Supplier call", "Sam"]] },
    { name: "Doing", cards: [["New website", "Maya"]] },
    { name: "Done", cards: [["Hire a cook", "Sam"], ["Spring menu", "Ines"]] },
  ];
  return (
    <Frame
      className="max-w-[760px]"
      label="A database shown as a board, with views for Table, Board, Gallery and Calendar. Columns To do, Doing and Done hold cards with an assignee each."
    >
      <div className="flex items-center gap-1 border-b border-(--color-line) px-3 py-2 mk-ui-12">
        {["Table", "Board", "Gallery", "Calendar"].map((v) => (
          <span key={v} className={cx("rounded-chip px-2.5 py-1", v === "Board" ? "mk-app-row-on font-medium text-(--color-heading)" : "text-muted")}>
            {v}
          </span>
        ))}
        <span className="ml-auto text-muted">5 rows</span>
      </div>
      <div className="grid grid-cols-3 gap-3 p-3">
        {cols.map((c) => (
          <div key={c.name} className="rounded-control bg-(--color-surface-sunken) p-2">
            <p className="px-1 pb-2 mk-ui-12 font-semibold text-(--color-heading)">
              {c.name} <span className="font-normal text-muted">{c.cards.length}</span>
            </p>
            <ul className="space-y-2">
              {c.cards.map(([t, who]) => (
                <li key={t} className="rounded-chip bg-(--color-surface) p-2 shadow-(--shadow-control)">
                  <p className="font-medium text-(--color-heading)">{t}</p>
                  <p className="mt-1 mk-ui-12 text-muted">{who}</p>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Frame>
  );
}
