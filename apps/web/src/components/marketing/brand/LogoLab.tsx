"use client";

import { useEffect, useRef, useState } from "react";
import { AiMark } from "@/components/ai/AiMark";
import { LETTER_PATHS, MARK_DARK_SRC, MARK_SRC } from "@/components/brand/FoleviMark";
import { cx } from "../ui";
import { HERO_STYLES } from "../home/heroStyles";
import { themeArt } from "./art";
import { Choices, FOCUS } from "./choices";
import { PauseButton } from "./Loop";
import { WritingLogo } from "./OpeningLogo";
import { Rail } from "./Rail";
import { useAutoplay } from "./useAutoplay";

const VERSIONS = [
  { name: "Logo", text: "Wherever the name isn’t on screen yet.", mark: false, reversed: false },
  { name: "Reversed logo", text: "For dark mode.", mark: false, reversed: true },
  { name: "Mark", text: "Where Folevi is already named.", mark: true, reversed: false },
  { name: "Reversed mark", text: "The mark on dark backgrounds.", mark: true, reversed: true },
];

/** Every version of the logo, writing itself on a stage. Pick one below. */
export function LogoStage() {
  const [i, setI] = useState(0);
  const v = VERSIONS[i]!;
  return (
    <div>
      <div className={cx("relative grid h-[200px] place-items-center rounded-panel transition-colors duration-300 sm:h-[340px]", v.reversed ? "mk-dark bg-[#101011]" : "mk-panel")}>
        <WritingLogo key={i} mark={v.mark} reversed={v.reversed} what="the logo" button="right-3 top-3" className={v.mark ? "w-[160px] sm:w-[240px]" : "w-[78%] max-w-[640px]"} />
      </div>
      <Choices
        label="Version of the logo"
        value={i}
        onPick={setI}
        className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4"
        item="brand-theme rounded-panel p-1 text-left"
        items={VERSIONS.map((x) => (
          <span key={x.name} className="block">
            <span className={cx("grid h-20 place-items-center rounded-control", x.reversed ? "bg-[#101011]" : "bg-(--mk-well)")}>
              <svg viewBox={x.mark ? "0 0 512 512" : "0 0 2021 512"} height={x.mark ? 40 : 28} aria-hidden>
                <image href={x.reversed ? MARK_DARK_SRC : MARK_SRC} width="512" height="512" />
                {x.mark ? null : LETTER_PATHS.map((d) => <path key={d.slice(0, 16)} d={d} fill={x.reversed ? "#fff" : "#0B0B0C"} />)}
              </svg>
            </span>
            <span className="block px-2 py-2 mk-text-small font-semibold text-(--color-heading)">{x.name}</span>
          </span>
        ))}
      />
      <p className="mt-3 mk-text-body text-muted" aria-live="polite">{v.text}</p>
    </div>
  );
}

const PARTS = [
  { name: "Height", text: "The logo’s size" },
  { name: "Mark", text: "A circle" },
  { name: "Gap", text: "1/5 of the height" },
  { name: "Baseline", text: "85% of the way down" },
  { name: "Width", text: "3.95 × the height" },
];

/** The logo's measurements, one lit at a time: by itself, or as you point at them. */
export function Anatomy() {
  const root = useRef<HTMLDivElement>(null);
  const { playing, running, setPlaying } = useAutoplay(root);
  const [on, setOn] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setOn((n) => (n + 1) % PARTS.length), 2200);
    return () => clearInterval(timer);
  }, [running]);
  const pick = (i: number) => {
    setPlaying(false);
    setOn(i);
  };
  const g = (i: number) => ({ "data-on": i === on || undefined, className: "brand-part" });
  return (
    <div ref={root}>
      <div className="mk-panel relative rounded-panel px-4 py-5 sm:px-24 sm:py-6">
        <PauseButton playing={playing} onClick={() => setPlaying(!playing)} what="the measurements" className="absolute right-3 top-3" />
        <svg viewBox="-150 -170 2300 860" className="brand-measure block h-auto w-full" role="img" aria-label="The logo with its measurements. The letters A to E mark the values listed below.">
          <image href={MARK_SRC} width="512" height="512" />
          <g fill="#0B0B0C">{LETTER_PATHS.map((d) => <path key={d.slice(0, 16)} d={d} />)}</g>
          <g {...g(0)}>
            <rect className="m" x="0" y="0" width="2021" height="512" />
            <path className="m" d="M-40 0H-90V512H-40" />
            <text x="-65" y="-50" fontSize={72} textAnchor="middle">A</text>
          </g>
          <g {...g(1)}>
            <rect className="m" x="0" y="0" width="512" height="512" />
            <path className="m" d="M0 -40V-80H512V-40" />
            <text x="256" y="-105" fontSize={72} textAnchor="middle">B</text>
          </g>
          <g {...g(2)}>
            <rect className="m" x="512" y="0" width="101" height="512" />
            <line x1="562.5" x2="562.5" y1="-40" y2="-8" />
            <text x="562.5" y="-55" fontSize={72} textAnchor="middle">C</text>
          </g>
          <g {...g(3)}>
            <line x1="0" x2="2060" y1="437.6" y2="437.6" strokeDasharray="6 5" />
            <text x="2075" y="462" fontSize={72}>D</text>
          </g>
          <g {...g(4)}>
            <path className="m" d="M0 552V592H2021V552" />
            <text x="1010" y="672" fontSize={72} textAnchor="middle">E</text>
          </g>
        </svg>
      </div>
      <Rail as="ul" label="Measurements" item={150} active={on} className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {PARTS.map((p, i) => (
          <li key={p.name}>
            <button type="button" aria-pressed={i === on} onClick={() => pick(i)} onPointerEnter={(e) => e.pointerType === "mouse" && pick(i)} className={cx("brand-frame block size-full rounded-panel p-3.5 text-left", FOCUS)}>
              <span className="flex gap-2 mk-text-small font-semibold text-(--color-heading)">
                <span className="text-[#B0204F]">{"ABCDE"[i]}</span> {p.name}
              </span>
              <span className="mt-1 block mk-text-small text-muted">{p.text}</span>
            </button>
          </li>
        ))}
      </Rail>
    </div>
  );
}

const ICONS: [string, string][] = [["icon-default", "Default"], ["icon-dark", "Dark"], ["icon-clear-light", "Clear, light"], ["icon-clear-dark", "Clear, dark"], ["icon-tinted-light", "Tinted, light"], ["icon-tinted-dark", "Tinted, dark"]];

/** The app icon's looks, one large. They take turns until you pick one. */
export function IconLab() {
  const root = useRef<HTMLDivElement>(null);
  const { playing, running, setPlaying } = useAutoplay(root);
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setI((n) => (n + 1) % ICONS.length), 2000);
    return () => clearInterval(timer);
  }, [running]);
  return (
    <div ref={root} className="grid gap-5 lg:grid-cols-[1fr_1.2fr] lg:gap-8">
      <div className="brand-art relative grid h-[240px] place-items-center overflow-hidden rounded-panel sm:h-[320px]" style={themeArt(HERO_STYLES[2]!)}>
        <PauseButton playing={playing} onClick={() => setPlaying(!playing)} what="the app icons" className="absolute right-3 top-3" />
        {ICONS.map(([file, name], n) => (
          // eslint-disable-next-line @next/next/no-img-element -- already sized for this page
          <img key={file} src={`/brand/guide/${file}.webp`} alt={n === i ? `App icon, ${name.toLowerCase()}` : ""} width={200} height={200} loading="lazy" className={cx("col-start-1 row-start-1 size-[152px] transition-[opacity,scale] sm:size-[200px] duration-300 motion-reduce:transition-none", n === i ? "opacity-100" : "scale-95 opacity-0")} />
        ))}
      </div>
      <Choices
        label="App icon look"
        value={i}
        onPick={(n) => {
          setPlaying(false);
          setI(n);
        }}
        className="grid grid-cols-3 gap-3"
        item="brand-theme grid content-center justify-items-center rounded-panel px-2 py-4"
        items={ICONS.map(([file, name]) => (
          <span key={file} className="block text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- already sized for this page */}
            <img src={`/brand/guide/${file}.webp`} alt="" width={72} height={72} loading="lazy" className="mx-auto" />
            <span className="mt-2 block mk-text-small text-(--color-heading)">{name}</span>
          </span>
        ))}
      />
    </div>
  );
}

/** Foli AI's mark, large and alive: it thinks by itself and answers when you point at it or press it. */
export function FoliStage() {
  const root = useRef<HTMLDivElement>(null);
  const { playing, running, setPlaying } = useAutoplay(root);
  const [replied, setReplied] = useState(0);
  const [bursting, setBursting] = useState(false);
  useEffect(() => {
    if (!replied) return;
    setBursting(true);
    const timer = setTimeout(() => setBursting(false), 1200);
    return () => clearTimeout(timer);
  }, [replied]);
  return (
    <div ref={root} className="mk-panel relative grid items-center gap-4 rounded-panel px-6 py-5 sm:gap-8 sm:grid-cols-[1.2fr_1fr] sm:px-10">
      <PauseButton playing={playing} onClick={() => setPlaying(!playing)} what="Foli AI’s mark" className="absolute right-3 top-3" />
      <button type="button" onClick={() => setReplied((n) => n + 1)} onPointerEnter={(e) => e.pointerType === "mouse" && setReplied((n) => n + 1)} aria-label="Make Foli AI’s mark burst" title="Make it burst" className={cx("mx-auto grid size-[200px] cursor-pointer place-items-center rounded-panel transition-colors hover:bg-(--color-surface)", FOCUS)}>
        <AiMark size={150} thinking={running && !bursting} replied={replied} />
      </button>
      <div>
        <p className="mk-text-h3">Drifting: thinking.<br />Burst: the answer.</p>
        <p className="mt-2 mk-text-small text-muted">Point at it or press it.</p>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-2.5 mk-text-small font-semibold text-(--color-heading)">
            <AiMark size={16} thinking={running && !bursting} replied={replied} /> Work with Foli AI
          </span>
          <span className="inline-flex h-12 items-center gap-2.5 rounded-panel bg-(--color-heading) px-4 mk-text-small font-semibold text-white">
            <AiMark size={18} thinking={running && !bursting} replied={replied} /> Ask Foli AI
          </span>
        </div>
      </div>
    </div>
  );
}
