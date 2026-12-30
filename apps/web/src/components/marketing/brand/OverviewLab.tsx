"use client";

import { Cloud, Globe, HardDrive, Laptop, Smartphone, Tablet, Users, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cx } from "../ui";
import { Choices } from "./choices";
import { PauseButton } from "./Loop";
import { useAutoplay } from "./useAutoplay";

const WAYS = [
  { name: "The free apps", hub: "Your own drive", icon: HardDrive, text: "iCloud Drive, Dropbox or Google Drive. No account." },
  { name: "With Folevi Cloud", hub: "Folevi Cloud", icon: Cloud, text: "Adds the web app, sharing and teams." },
];
type Spot = { icon: LucideIcon; name: string; x: number; y: number; cloud?: boolean };
const SPOTS: Spot[] = [
  { icon: Laptop, name: "Mac", x: 14, y: 24 },
  { icon: Smartphone, name: "iPhone", x: 86, y: 24 },
  { icon: Tablet, name: "iPad", x: 50, y: 88 },
  { icon: Globe, name: "Web app", x: 12, y: 76, cloud: true },
  { icon: Users, name: "Your team", x: 88, y: 76, cloud: true },
];

/** What syncs with what: the free apps on a person's own drive, then what Folevi Cloud adds. */
export function HowItFits() {
  const root = useRef<HTMLDivElement>(null);
  const { playing, running, setPlaying } = useAutoplay(root);
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setI((n) => 1 - n), 5000);
    return () => clearInterval(timer);
  }, [running]);
  const way = WAYS[i]!;
  const Hub = way.icon;
  return (
    <div ref={root}>
      <Choices
        label="Ways to use Folevi"
        value={i}
        onPick={(n) => {
          setPlaying(false);
          setI(n);
        }}
        items={WAYS.map((w) => w.name)}
      />
      <div className="mk-panel relative mt-4 h-[300px] overflow-hidden rounded-panel sm:h-[320px]" data-run={running} role="img" aria-label={`${way.name}: ${SPOTS.filter((s) => i || !s.cloud).map((s) => s.name).join(", ")}, connected through ${way.hub}.`}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
          {SPOTS.map((s) => (
            <g key={s.name} className={cx("transition-opacity duration-300", s.cloud && !i && "opacity-0")}>
              <line x1={s.x} y1={s.y} x2="50" y2="44" stroke="var(--color-line-strong)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
              <line x1={s.x} y1={s.y} x2="50" y2="44" className="brand-flow" vectorEffect="non-scaling-stroke" />
            </g>
          ))}
        </svg>
        <div aria-hidden className="absolute left-1/2 top-[44%] grid -translate-x-1/2 -translate-y-1/2 justify-items-center gap-2 rounded-container bg-(--color-heading) px-5 py-4 text-white shadow-(--shadow-floating)">
          <Hub key={way.hub} size={26} className="brand-enter" />
          <span className="whitespace-nowrap mk-text-small font-semibold">{way.hub}</span>
        </div>
        {SPOTS.map((s) => {
          const I = s.icon;
          return (
            <div key={s.name} aria-hidden className={cx("absolute grid -translate-x-1/2 -translate-y-1/2 justify-items-center gap-1.5 rounded-panel bg-(--color-surface) px-4 py-3 shadow-[var(--shadow-edge),var(--shadow-resting)] transition-[opacity,scale] duration-300 motion-reduce:transition-none", s.cloud && !i && "scale-90 opacity-0")} style={{ left: `clamp(48px, ${s.x}%, calc(100% - 48px))`, top: `${s.y}%` }}>
              <I size={20} />
              <span className="whitespace-nowrap mk-text-caption font-semibold text-(--color-heading)">{s.name}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex items-start justify-between gap-4">
        <p className="mk-text-body text-ink max-sm:min-h-[3.2em]">{way.text}</p>
        <PauseButton playing={playing} onClick={() => setPlaying(!playing)} what="the diagram" />
      </div>
    </div>
  );
}
