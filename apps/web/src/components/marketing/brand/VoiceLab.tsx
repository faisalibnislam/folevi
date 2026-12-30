"use client";

import { Cloud, FileText, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AiIcon } from "@/components/ai/AiIcon";
import { FoleviMark } from "@/components/brand/FoleviMark";
import { Mark } from "../fun";
import { Avatar, PEOPLE, type PersonId } from "../people";
import { useSiteTheme } from "../SiteShell";
import { cx } from "../ui";
import { themeArt } from "./art";
import { Choices, FOCUS } from "./choices";
import { PauseButton } from "./Loop";
import { useAutoplay } from "./useAutoplay";

/** The long dash the rule is about. Made here, so the page's own text never contains one. */
const DASH = String.fromCharCode(8212);

/** Each rule at work: a draft that breaks it, and the line Folevi uses. */
const RULES: { rule: string; why: string; draft: string; line: string; who: PersonId }[] = [
  { rule: "Plain and calm", why: "Ordinary words. No hype.", draft: "Supercharge your thinking with one powerful note!", line: "Start with one note.", who: "maya" },
  { rule: "Sentence case", why: "One capital, except in names.", draft: "Open The Web App", line: "Open the web app", who: "sam" },
  { rule: "US spelling", why: "Color, organize, license.", draft: "Customise", line: "Customize", who: "ines" },
  { rule: "No long dashes", why: "A comma, a colon or a period.", draft: `Answers come with their sources ${DASH} edits wait for your OK.`, line: "Answers come with their sources. Edits wait for your OK.", who: "maya" },
  { rule: "Who’s talking", why: "“We” is for promises on the website. The apps never say it.", draft: "We’ve saved your writing on this device first.", line: "Your writing is saved on this device first.", who: "sam" },
];

/** What's on screen at each step: the draft, letters going, letters coming, the line. */
function steps(draft: string, line: string): string[] {
  let a = 0;
  while (a < draft.length && a < line.length && draft[a] === line[a]) a++;
  let z = 0;
  while (z < draft.length - a && z < line.length - a && draft[draft.length - 1 - z] === line[line.length - 1 - z]) z++;
  const tail = line.slice(line.length - z);
  const out = [draft];
  for (let n = draft.length - z - 1; n >= a; n--) out.push(draft.slice(0, n) + tail);
  for (let n = a + 1; n <= line.length - z; n++) out.push(line.slice(0, n) + tail);
  return out;
}

/** A draft being edited into Folevi's voice, one rule at a time, the way the home page's title is edited. */
export function VoiceEditor() {
  const root = useRef<HTMLDivElement>(null);
  const { art } = useSiteTheme();
  const { playing, running, setPlaying } = useAutoplay(root);
  const [i, setI] = useState(0);
  const [n, setN] = useState(0);
  const { why, draft, line, who } = RULES[i]!;
  const frames = useMemo(() => steps(draft, line), [draft, line]);
  const last = frames.length - 1;
  // Where the caret is: at the end of what's changing.
  const text = frames[n]!;
  const tail = useMemo(() => {
    let z = 0;
    while (z < draft.length && z < line.length && draft[draft.length - 1 - z] === line[line.length - 1 - z]) z++;
    return Math.min(z, Math.max(0, Math.min(draft.length, line.length) - 1));
  }, [draft, line]);
  const cut = text.length - Math.min(tail, text.length);
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(
      () => {
        if (n < last) return setN(n + 1);
        setN(0);
        setI((i + 1) % RULES.length);
      },
      n === 0 ? 1500 : n === last ? 3000 : 42,
    );
    return () => clearTimeout(timer);
  }, [running, n, last, i]);
  const { color, name } = PEOPLE[who];
  const tint = `color-mix(in oklab, ${art.accent ?? art.ink} 42%, black)`;
  const done = n === last;
  // Paused, or still for reduced motion: show the finished line with its draft crossed out.
  const still = !playing;
  return (
    <div ref={root}>
      <div className="brand-art relative overflow-hidden rounded-panel" style={themeArt(art, `linear-gradient(180deg, color-mix(in oklab, ${tint} 62%, transparent), color-mix(in oklab, ${tint} 86%, transparent))`)}>
        <PauseButton playing={playing} onClick={() => setPlaying(!playing)} what="the editing" className="absolute right-3 top-3" />
        <div className="flex min-h-[360px] flex-col justify-center px-5 py-14 text-white sm:min-h-[280px] sm:px-12">
          <p className="mb-5 inline-flex w-fit items-center rounded-chip bg-white/15 px-2.5 py-1 mk-text-small font-semibold" aria-hidden>
            {done || still ? "In Folevi’s voice" : n === 0 ? "A draft" : "Editing"}
          </p>
          <p className="mk-text-h2 max-w-[24ch]" style={{ color: "#fff" }} aria-hidden>
            {still ? line : text.slice(0, cut)}
            {still ? null : (
              <span className="relative mx-0.5 inline-block h-[0.95em] w-[3px] rounded-tiny align-[-0.15em]" style={{ background: color }}>
                <span className="absolute -top-7 left-0 flex items-center gap-1.5 whitespace-nowrap rounded-chip py-0.5 pl-0.5 pr-2 font-sans mk-ui-13 font-semibold tracking-normal text-white" style={{ background: color }}>
                  <Avatar who={who} size={20} /> {name}
                </span>
              </span>
            )}
            {still ? null : text.slice(cut)}
          </p>
          {still ? <p className="mt-4 mk-text-body text-white/80 line-through" aria-hidden>{draft}</p> : null}
          <p className="sr-only">Draft: {draft} In Folevi’s voice: {line}</p>
        </div>
      </div>
      <Choices
        label="Voice rule"
        value={i}
        onPick={(x) => {
          setI(x);
          setN(0);
        }}
        className="brand-rail brand-rail-auto mt-3 flex gap-2 sm:flex-wrap"
        item="mk-btn mk-btn-secondary brand-pick h-10 px-4 mk-text-small pointer-coarse:h-11"
        items={RULES.map((r) => r.rule)}
      />
      <p className="mt-4 mk-text-body text-ink max-sm:min-h-[3.2em]">{why}</p>
    </div>
  );
}

const Panel = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cx("w-full max-w-[380px] rounded-container bg-(--color-surface) shadow-[var(--shadow-edge),var(--shadow-floating)]", className)}>{children}</div>;

/** Real lines, each shown in the place it's written for. */
const LINES: { where: string; line: string; site: boolean; place: ReactNode }[] = [
  { where: "Pricing page", line: "Every app is free. Cloud when you want it.", site: true, place: <p className="mk-text-h3 text-center">Every app is free.<br /><Mark>Cloud</Mark> when you want it.</p> },
  {
    where: "Home",
    line: "What’s on your mind?",
    site: false,
    place: (
      <Panel className="p-5">
        <p className="font-display mk-text-h4 text-faint">What’s on your mind?</p>
        <p className="mt-16 flex items-center justify-between mk-text-small text-muted">Saves to Drafts <span className="rounded-control bg-(--color-surface-sunken) px-3 py-1.5 font-semibold">Save</span></p>
      </Panel>
    ),
  },
  {
    where: "Foli AI page",
    line: "Answers come with their sources. Edits wait for your OK.",
    site: true,
    place: (
      <div className="max-w-[420px] text-center">
        <span className="mx-auto block w-fit"><AiIcon size={36} /></span>
        <p className="mt-5 mk-text-h3">The AI that knows your notes.</p>
        <p className="mt-3 mk-text-lead">Answers come with their sources. Edits wait for your OK.</p>
      </div>
    ),
  },
  { where: "An empty list", line: "No notes here yet", site: false, place: <div className="text-center"><FileText size={28} className="mx-auto text-muted" aria-hidden /><p className="mt-4 font-display mk-text-h4">No notes here yet</p></div> },
  {
    where: "Closing line",
    line: "Start with one note.",
    site: true,
    place: (
      <div className="text-center">
        <FoleviMark size={44} className="mx-auto block" />
        <p className="mt-5 mk-text-h2">Start with one <Mark kind="circle">note</Mark>.</p>
      </div>
    ),
  },
  {
    where: "A missing page",
    line: "This page isn’t here. The link may be old, or the address has a typo.",
    site: false,
    place: (
      <div className="text-center">
        <p className="mk-text-h3">This page isn’t here</p>
        <p className="mt-2 mk-text-body text-muted">The link may be old, or the address has a typo.</p>
        <p className="mt-5 inline-flex h-9 items-center rounded-control bg-(--color-accent) px-4 mk-text-small font-semibold text-(--color-accent-ink)">Open Folevi</p>
      </div>
    ),
  },
  {
    where: "Offline",
    line: "Your writing is saved on this device first, and syncs when you reconnect.",
    site: false,
    place: (
      <Panel className="p-5">
        <p className="flex items-center gap-2.5 mk-text-body font-semibold text-(--color-heading)"><Cloud size={18} aria-hidden /> Offline</p>
        <p className="mt-2 mk-text-body text-muted">Your writing is saved on this device first, and syncs when you reconnect.</p>
      </Panel>
    ),
  },
  {
    where: "Search",
    line: "Search or jump to…",
    site: false,
    place: (
      <Panel className="flex items-center gap-3 p-4">
        <Search size={18} className="text-muted" aria-hidden />
        <span className="flex-1 mk-text-body text-faint">Search or jump to…</span>
        <kbd className="mk-kbd">⌘K</kbd>
      </Panel>
    ),
  },
];

export function VoiceLines() {
  const root = useRef<HTMLDivElement>(null);
  const { playing, running, setPlaying } = useAutoplay(root);
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setI((n) => (n + 1) % LINES.length), 3200);
    return () => clearInterval(timer);
  }, [running]);
  const now = LINES[i]!;
  return (
    <div ref={root} className="grid gap-5 lg:grid-cols-[260px_1fr] lg:gap-8">
      <Choices
        label="Real lines"
        value={i}
        onPick={(n) => {
          setPlaying(false);
          setI(n);
        }}
        className="brand-rail brand-rail-auto grid content-start gap-1 sm:grid-cols-2 lg:grid-cols-1"
        item={cx("brand-line whitespace-nowrap rounded-control px-4 py-2.5 text-left", FOCUS)}
        items={LINES.map((l) => (
          <span key={l.where} className="block">
            <span className="block mk-text-body font-semibold text-(--color-heading)">{l.where}</span>
            <span className="sr-only">{l.line}</span>
          </span>
        ))}
      />
      <div className="mk-panel relative grid h-[300px] place-items-center overflow-hidden rounded-panel px-5 py-12 sm:h-[372px] ">
        <PauseButton playing={playing} onClick={() => setPlaying(!playing)} what="the examples" className="absolute right-3 top-3" />
        <div key={i} aria-hidden className="brand-enter grid w-full place-items-center">{now.place}</div>
      </div>
    </div>
  );
}
