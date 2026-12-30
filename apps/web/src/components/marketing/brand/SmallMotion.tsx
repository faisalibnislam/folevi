"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cx } from "../ui";
import { Choices } from "./choices";
import { CopyValue } from "./copy";
import { tokens } from "./data";
import { useAutoplay } from "./useAutoplay";

function PlayButton({ playing, onClick, what, disabled }: { playing: boolean; onClick: () => void; /** "Foli AI’s mark" */ what: string; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="mk-btn mk-btn-secondary h-10 min-w-[104px] px-4 mk-text-small disabled:pointer-events-none disabled:opacity-50 pointer-coarse:h-11">
      {playing ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}
      {playing ? "Pause" : "Play"}
      <span className="sr-only"> {what}</span>
    </button>
  );
}

const SPEEDS = [
  { ms: tokens.motion.fast, use: "Hover, press" },
  { ms: tokens.motion.base, use: "Small moves" },
  { ms: tokens.motion.slow, use: "Panels, menus" },
  { ms: tokens.motion.page, use: "Theme colors" },
];

/** The easing curve as a picture: the dot crosses at a steady pace while its height follows the curve. */
export function Curve() {
  const root = useRef<HTMLDivElement>(null);
  const { playing, running, setPlaying } = useAutoplay(root);
  const [there, setThere] = useState(false);
  const [curve, setCurve] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setThere((v) => !v), 1700);
    return () => clearInterval(timer);
  }, [running]);
  const ease = curve === 0 ? tokens.motion.easing : "linear";
  // Coming back is instant, so every run reads from left to right.
  const move = (timing: string) => (there ? `transform 1200ms ${timing}` : "none");
  return (
    <div ref={root}>
      <div className="mk-panel relative h-[230px] rounded-panel p-7">
        <div className="relative h-full" aria-hidden>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            <path d="M0 100H100M0 100V0" fill="none" stroke="var(--color-line-strong)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
            <path d={curve === 0 ? "M0 100C20 30 20 0 100 0" : "M0 100L100 0"} fill="none" stroke="var(--color-heading)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="absolute inset-0" style={{ transform: there ? "translateX(100%)" : "none", transition: move("linear") }}>
            <div className="absolute inset-0" style={{ transform: there ? "translateY(-100%)" : "none", transition: move(ease) }}>
              <span className="absolute -bottom-2 -left-2 size-4 rounded-chip bg-(--mk-violet-strong)" />
            </div>
          </div>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <PlayButton playing={playing} onClick={() => setPlaying(!playing)} what="the curve" />
        <Choices label="Curve" value={curve} onPick={setCurve} items={["Folevi’s curve", "Straight"]} />
        <CopyValue value={tokens.motion.easing} label="Easing curve" />
      </div>
    </div>
  );
}

/** The four durations side by side, on the one easing curve: across, a pause, and back. */
export function Speeds() {
  const root = useRef<HTMLDivElement>(null);
  const { playing, running, setPlaying } = useAutoplay(root);
  const [there, setThere] = useState(false);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setThere((v) => !v), 1200);
    return () => clearInterval(timer);
  }, [running]);
  return (
    <div ref={root}>
      <div className="mk-panel grid h-[230px] content-center gap-3 rounded-panel px-5">
        {SPEEDS.map((s) => (
          <div key={s.ms} className="grid grid-cols-[104px_1fr] items-center gap-3">
            <span className="mk-text-caption font-semibold tabular-nums text-(--color-heading)">{s.ms} ms<span className="block font-normal text-muted">{s.use}</span></span>
            <span className="relative block h-2 rounded-tiny bg-(--color-line)" aria-hidden>
              <span
                className={cx("absolute top-1/2 size-4 -translate-y-1/2 rounded-chip bg-(--color-heading)", there ? "left-[calc(100%-16px)]" : "left-0")}
                style={{ transition: `left ${s.ms}ms ${tokens.motion.easing}` }}
              />
            </span>
          </div>
        ))}
      </div>
      <div className="mt-4">
        <PlayButton playing={playing} onClick={() => setPlaying(!playing)} what="the four speeds" />
      </div>
    </div>
  );
}
