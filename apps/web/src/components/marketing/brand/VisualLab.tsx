"use client";

import { useEffect, useRef, useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { useSiteTheme } from "../SiteShell";
import { cx } from "../ui";
import { themeArt } from "./art";
import { Choices } from "./choices";
import { PauseButton } from "./Loop";
import { useAutoplay } from "./useAutoplay";

/** A value that swings between two ends by itself until someone takes hold of it. */
function useSwing(from: number, to: number, seconds: number) {
  const root = useRef<HTMLDivElement>(null);
  const auto = useAutoplay(root);
  const [value, setValue] = useState(from);
  const { running, setPlaying } = auto;
  useEffect(() => {
    if (!running) return;
    let frame = 0;
    const start = performance.now();
    const tick = (t: number) => {
      setValue(from + ((to - from) * (1 - Math.cos((((t - start) / 1000) * Math.PI * 2) / seconds))) / 2);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running, from, to, seconds]);
  const take = (v: number) => {
    setPlaying(false);
    setValue(v);
  };
  return { root, value, take, ...auto };
}

/** One artwork, from a note's sharp cover to a page's blurred light. */
export function ArtLab() {
  const { art } = useSiteTheme();
  const { root, value, take, playing, setPlaying } = useSwing(0, 40, 9);
  const px = Math.round(value);
  const tint = `color-mix(in oklab, ${art.accent ?? art.ink} 42%, black)`;
  const shown = Math.min(1, value / 26);
  return (
    <div ref={root}>
      <div className="relative h-[240px] overflow-hidden rounded-panel sm:h-[320px]">
        <div className="brand-art absolute inset-0" style={themeArt(art)} />
        {/* The blur is worked out on a copy a quarter of the size, then enlarged: a sixteenth of the work. */}
        <div className="brand-art absolute origin-top-left will-change-[filter]" style={{ ...themeArt(art), top: -96, left: -96, width: "calc(25% + 48px)", height: "calc(25% + 48px)", transform: "scale(4)", filter: `blur(${(value / 4).toFixed(2)}px) saturate(${(1 + value / 160).toFixed(2)})`, opacity: Math.min(1, value / 3) }} />
        <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, transparent 25%, ${tint})`, opacity: 1 - shown }} />
        <p className="absolute bottom-6 left-6 mk-text-h2 sm:bottom-9 sm:left-10" style={{ color: "#fff", opacity: 1 - shown }}>Spring launch</p>
        <div aria-hidden className="absolute inset-x-[18%] top-[22%] rounded-container bg-(--color-surface) p-6 shadow-[var(--shadow-edge),var(--shadow-resting)]" style={{ opacity: shown, translate: `0 ${(1 - shown) * 24}px`, height: "100%" }}>
          <p className="mk-text-h3">Ask your notes</p>
        </div>
        <PauseButton playing={playing} onClick={() => setPlaying(!playing)} what="the blur" className="absolute right-3 top-3" />
      </div>
      <div className="mt-3 flex items-center gap-4">
        <span className="mk-text-small text-muted">Cover</span>
        <Slider aria-label="Blur" aria-valuetext={`${px} pixels of blur`} min={0} max={40} step={1} value={px} onValueChange={take} className="block min-w-0 flex-1" />
        <span className="mk-text-small text-muted">Backdrop</span>
        <span className="w-12 text-right mk-text-small font-semibold tabular-nums text-(--color-heading)">{px} px</span>
      </div>
    </div>
  );
}

/** Corners inside corners: change the gap and the inner corner follows, or doesn't. */
export function NestLab() {
  const { root, value, take, playing, setPlaying } = useSwing(0, 18, 8);
  const [follow, setFollow] = useState(0);
  const gap = Math.round(value);
  const inner = follow === 0 ? Math.max(0, 18 - gap) : 18;
  const z = 5;
  return (
    <div ref={root} className="mk-panel relative rounded-panel p-5 sm:p-8">
      <PauseButton playing={playing} onClick={() => setPlaying(!playing)} what="the corners" className="absolute right-3 top-3 z-10 sm:bottom-8 sm:right-8 sm:top-auto" />
      <div className="relative h-[170px] overflow-hidden sm:h-[190px]" role="img" aria-label={`An outer corner of 18 pixels with an inner corner of ${inner} pixels, ${gap} pixels apart.`}>
        <svg viewBox="0 0 520 220" preserveAspectRatio="xMinYMin slice" className="absolute inset-0 size-full">
          <rect x="2" y="2" width="1200" height="900" rx={18 * z} fill="var(--color-line-strong)" />
          <rect x={2 + gap * z} y={2 + gap * z} width="1200" height="900" rx={inner * z} fill="var(--color-surface)" stroke="var(--color-heading)" strokeWidth="2" />
        </svg>
        <p className="absolute left-1/2 top-1/2 mk-text-h3 tabular-nums">18 − {gap} = {Math.max(0, 18 - gap)}</p>
      </div>
      <div className="mt-5 flex items-center gap-4">
        <span className="mk-text-small text-muted">Gap</span>
        <Slider aria-label="Gap between the corners" aria-valuetext={`${gap} pixels`} min={0} max={18} step={1} value={gap} onValueChange={take} className="block min-w-0 flex-1" />
        <span className="w-12 text-right mk-text-small font-semibold tabular-nums text-(--color-heading)">{gap} px</span>
      </div>
      <Choices label="Inner corner" value={follow} onPick={setFollow} className="mt-4" items={["By the rule", "Same twice"]} />
    </div>
  );
}

const LEVELS: [string, string][] = [["raised", "A selected tab"], ["resting", "A card on the page"], ["lifted", "A card under the pointer"], ["floating", "Menus and toolbars"], ["overlay", "Dialogs"]];

/** One card climbing through the shadow levels. */
export function DepthLab() {
  const root = useRef<HTMLDivElement>(null);
  const { playing, running, setPlaying } = useAutoplay(root);
  const [i, setI] = useState(1);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setI((n) => (n + 1) % LEVELS.length), 1500);
    return () => clearInterval(timer);
  }, [running]);
  return (
    <div ref={root} className="mk-panel relative rounded-panel p-5 sm:p-8">
      <PauseButton playing={playing} onClick={() => setPlaying(!playing)} what="the shadows" className="absolute right-3 top-3" />
      <div className="grid h-[180px] place-items-center sm:h-[238px]">
        <div className="grid h-32 w-52 place-items-center rounded-container bg-(--color-surface) transition-[box-shadow,translate] duration-300 motion-reduce:transition-none" style={{ boxShadow: `var(--shadow-edge), var(--shadow-${LEVELS[i]![0]})`, translate: `0 ${-i * 5}px` }}>
          <span className="text-center">
            <span className="block mk-text-h4 capitalize">{LEVELS[i]![0]}</span>
            <span className="block mk-text-small text-muted">{LEVELS[i]![1]}</span>
          </span>
        </div>
      </div>
      <Choices
        label="Shadow level"
        value={i}
        onPick={(n) => {
          setPlaying(false);
          setI(n);
        }}
        className="brand-rail brand-rail-auto mt-5 flex gap-2 sm:flex-wrap"
        item={cx("mk-btn mk-btn-secondary brand-pick h-9 px-3 mk-text-small pointer-coarse:h-11")}
        items={LEVELS.map(([n]) => n[0]!.toUpperCase() + n.slice(1))}
      />
    </div>
  );
}
