"use client";

import { useEffect, useRef, useState } from "react";
import { cx } from "../ui";
import { Choices, FOCUS } from "./choices";
import { tokens } from "./data";
import { PauseButton } from "./Loop";
import { useAutoplay } from "./useAutoplay";

const GLYPHS = [..."AaBbCcDdEeFfGgHhIiJjKkLlMmNnOoPpQqRrSsTtUuVvWwXxYyZz0123456789&?!"];
const TOUR = [..."Folevi&7Qg"];

type Face = { name: string; role: string; family: string; weights: [string, number, string][]; fallback: string };
const FACES: Face[] = [
  { name: "Spectral", role: "Titles, note names and card names", family: "var(--font-display)", weights: [["Semibold 600", 600, "Titles"], ["Medium 500", 500, "The greeting on Home"]], fallback: "ui-serif, Georgia, serif" },
  { name: "Instrument Sans", role: "Body text, labels, buttons and numbers", family: "var(--font-sans)", weights: [["Regular 400", 400, "Reading text"], ["Medium 550", 550, "Buttons and links"], ["Semibold 600", 600, "Selected items"]], fallback: "ui-sans-serif, system-ui, Segoe UI, sans-serif" },
];

/** The two typefaces: one glyph very large, and every glyph to point at. */
export function Typefaces() {
  const root = useRef<HTMLDivElement>(null);
  const { playing, running, setPlaying } = useAutoplay(root);
  const [face, setFace] = useState(0);
  const [weight, setWeight] = useState(0);
  const [glyph, setGlyph] = useState("F");
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setGlyph((g) => TOUR[(TOUR.indexOf(g) + 1) % TOUR.length]!), 1100);
    return () => clearInterval(timer);
  }, [running]);
  const f = FACES[face]!;
  const [, w] = f.weights[weight] ?? f.weights[0]!;
  const show = (g: string) => {
    setPlaying(false);
    setGlyph(g);
  };
  return (
    <div ref={root}>
      <Choices
        label="Typeface"
        value={face}
        onPick={(n) => {
          setFace(n);
          setWeight(0);
        }}
        items={FACES.map((x) => x.name)}
      />
      <div className="mt-4 grid gap-5 lg:grid-cols-[1fr_1.3fr]" style={{ fontFamily: f.family, fontWeight: w }}>
        <div className="mk-panel relative grid h-[240px] place-items-center overflow-hidden rounded-panel sm:h-[340px]">
          <PauseButton playing={playing} onClick={() => setPlaying(!playing)} what="the letters" className="absolute right-3 top-3" />
          <span key={glyph + face} aria-hidden className="brand-enter text-[220px] leading-none text-(--color-heading) sm:text-[260px]">{glyph}</span>
          <p className="absolute bottom-4 left-5 font-sans mk-text-small font-normal text-muted">{f.name}</p>
        </div>
        <div className="flex flex-col justify-between gap-6">
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(40px,1fr))]" aria-label={`Letters of ${f.name}`}>
            {GLYPHS.map((g) => (
              <li key={g}>
                <button type="button" aria-pressed={g === glyph} onClick={() => show(g)} onPointerEnter={(e) => e.pointerType === "mouse" && show(g)} className={cx("brand-glyph grid h-10 w-full place-items-center rounded-chip mk-text-lead hover:text-(--color-heading)", FOCUS)} style={{ fontFamily: "inherit" }}>
                  {g}
                </button>
              </li>
            ))}
          </ul>
          <div className="font-sans font-normal">
            <Choices
              label="Weight"
              value={weight}
              onPick={setWeight}
              className="grid gap-1"
              item="brand-line flex w-full items-baseline justify-between gap-4 rounded-control px-4 py-2 text-left"
              items={f.weights.map(([label, n, use]) => (
                <span key={label} className="flex w-full items-baseline justify-between gap-4">
                  <span className="mk-text-body text-(--color-heading)" style={{ fontFamily: f.family, fontWeight: n }}>{label}</span>
                  <span className="mk-text-small text-muted">{use}</span>
                </span>
              ))}
            />
            <p className="mt-3 px-4 mk-text-small text-muted">{f.role}. Falls back to {f.fallback}.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

type Row = { name: string; px: string; sample: string; cls?: string; size?: number; leading?: number; serif?: boolean; strong?: boolean };
const SITE: Row[] = [
  { name: "Display", px: "44 to 72 px", sample: "Folevi is a digital workspace", cls: "mk-text-display" },
  { name: "Page title", px: "40 to 60 px", sample: "Start with one note.", cls: "mk-text-h1" },
  { name: "Section title", px: "32 to 48 px", sample: "Every app is free.", cls: "mk-text-h2" },
  { name: "Sub-section", px: "24 to 30 px", sample: "Ask your notes", cls: "mk-text-h3" },
  { name: "Card title", px: "19 px", sample: "Catch me up", cls: "mk-text-h4" },
  { name: "Lead", px: "17 to 19 px", sample: "What you’d otherwise spread across a few apps.", cls: "mk-text-lead" },
  { name: "Body", px: "16 px", sample: "Free on your Mac, iPhone and iPad, with no account.", cls: "mk-text-body" },
  { name: "Small", px: "14 px", sample: "Drag Folevi to Applications. It updates itself.", cls: "mk-text-small" },
  { name: "Caption", px: "13 px", sample: "macOS 26 or later, Apple silicon or Intel.", cls: "mk-text-caption" },
];
const APP = [
  ["Large title", "largeTitle", "This page isn’t here", true],
  ["Title 1", "title1", "Spring launch", true],
  ["Title 2", "title2", "Recent notes", true],
  ["Title 3", "title3", "Foli AI", true],
  ["Headline", "headline", "Table of contents", false],
  ["Body", "body", "Search or jump to…", false],
  ["Callout", "callout", "New note", false],
  ["Footnote", "footnote", "On your devices", false],
  ["Caption 2", "caption2", "⌘K", false],
] as const;
const app = (scale: "desktop" | "ios", unit: string): Row[] =>
  APP.map(([name, key, sample, serif]) => {
    const { size, leading } = tokens.font.role[scale][key];
    return { name, px: `${size}/${leading} ${unit}`, sample, size, leading, serif, strong: serif || key === "headline" };
  });
const SETS = [
  { name: "Website", rows: SITE },
  { name: "Apps", rows: app("desktop", "px") },
  { name: "iPhone and iPad", rows: app("ios", "pt") },
];

/** Every text size, set in itself, for the website and the apps. */
export function Sizes() {
  const [i, setI] = useState(0);
  return (
    <div>
      <Choices label="Where" value={i} onPick={setI} items={SETS.map((s) => s.name)} />
      <ul key={i} className="brand-enter mt-4 border-b mk-hair">
        {SETS[i]!.rows.map((r) => (
          <li key={r.name} className="grid gap-1 border-t mk-hair py-2.5 md:grid-cols-[210px_1fr] md:items-baseline md:gap-6">
            <p className="flex justify-between gap-3 mk-text-small text-muted">
              <span className="font-semibold text-(--color-heading)">{r.name}</span>
              <span className="tabular-nums">{r.px}</span>
            </p>
            <p className={cx(r.cls ?? "text-(--color-heading)", "min-w-0")} style={r.size ? { fontSize: `${r.size}px`, lineHeight: `${r.leading}px`, fontFamily: r.serif ? "var(--font-display)" : undefined, fontWeight: r.strong ? 600 : undefined } : undefined}>
              {r.sample}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
