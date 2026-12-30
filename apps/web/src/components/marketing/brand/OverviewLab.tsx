"use client";

import { Check, Cloud, Lock } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { FoleviMark } from "@/components/brand/FoleviMark";
import type { CoverArt } from "@/lib/cover";
import { useSiteTheme } from "../SiteShell";
import { SYNC_PLACES, SyncMark } from "../SyncMarks";
import { cx } from "../ui";
import { themeArt } from "./art";
import { Choices, FOCUS } from "./choices";
import { PauseButton } from "./Loop";
import { useAutoplay } from "./useAutoplay";

/*
 * What syncs with what, told with one note: a task ticked on one device goes up to the drive (or to Folevi Cloud) and
 * comes down on the others. It runs by itself, and pressing a device ticks a task there. Drawn in fixed pixels on a
 * wide stage and a tall one (phones), each scaled to the width it gets (brand.css .brand-sync).
 */

const TASKS = ["Book venue", "Send invites", "Print badges"];
/** How long a change takes to reach the hub, and then the other devices. */
const LEG = 950;
const BEAT = 3300;

type Id = "web" | "mac" | "ipad" | "iphone";
const NAMES: Record<Id, string> = { web: "Web app", mac: "Mac", ipad: "iPad", iphone: "iPhone" };
/** Natural size of each drawing. */
const SIZE: Record<Id, readonly [number, number]> = { web: [290, 214], mac: [360, 230], ipad: [170, 228], iphone: [110, 228] };

/** Where a device stands: middle, bottom edge, scale. */
type Place = readonly [x: number, y: number, s: number];
type Stage = { hub: readonly [x: number, y: number]; at: Record<Id, Place> };
const HUB_HALF = 46;
const WIDE: readonly [Stage, Stage] = [
  { hub: [500, 76], at: { web: [40, 440, 0.8], mac: [318, 440, 1], ipad: [622, 440, 1], iphone: [800, 440, 1] } },
  { hub: [500, 76], at: { web: [158, 440, 0.94], mac: [478, 440, 0.94], ipad: [752, 440, 0.94], iphone: [904, 440, 0.94] } },
];
const TALL: readonly [Stage, Stage] = [
  { hub: [200, 300], at: { web: [40, 186, 0.5], mac: [200, 196, 0.8], ipad: [128, 584, 0.8], iphone: [284, 584, 0.8] } },
  { hub: [200, 300], at: { web: [101, 176, 0.62], mac: [299, 176, 0.52], ipad: [128, 584, 0.8], iphone: [284, 584, 0.8] } },
];
/** Room for the name under a device. */
const NAME = 30;

/** The way from a device to the hub, leaving from the side that faces it. */
function way({ hub: [hx, hy], at }: Stage, id: Id): string {
  const [x, y, s] = at[id];
  const above = y < hy;
  const from = above ? y + NAME : y - SIZE[id][1] * s;
  const to = above ? hy - HUB_HALF : hy + HUB_HALF;
  const bend = (to - from) * 0.62;
  return `M${x} ${from} C${x} ${from + bend} ${hx} ${to - bend} ${hx} ${to}`;
}

const WAYS = [
  { name: "The free apps", hub: "Your own drive", text: "iCloud Drive, Dropbox or Google Drive. No account.", ids: ["mac", "ipad", "iphone"] as Id[], turns: ["mac", "iphone", "ipad"] as Id[] },
  { name: "With Folevi Cloud", hub: "Folevi Cloud", text: "Adds the web app, sharing and teams.", ids: ["web", "mac", "ipad", "iphone"] as Id[], turns: ["web", "iphone", "web"] as Id[] },
];
const NONE: Record<Id, number> = { web: 0, mac: 0, ipad: 0, iphone: 0 };

/** The note itself, the same one on every device. */
function Note({ art, done, small, narrow }: { art: CoverArt; done: number; small?: boolean; narrow?: boolean }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white text-left">
      <div className={cx("brand-art flex-none", small ? "h-20" : "h-16")} style={themeArt(art)} />
      <div className={narrow ? "px-2 pt-2.5" : small ? "px-2.5 pt-2.5" : "px-4 pt-3"}>
        <p className={cx("whitespace-nowrap font-display font-semibold leading-tight text-[#17171A]", narrow ? "text-[13px]" : small ? "text-[15px]" : "text-[19px]")}>Spring launch</p>
        <ul className={small ? "mt-2 grid gap-1.5" : "mt-2.5 grid gap-2"}>
          {TASKS.map((task, i) => (
            <li key={task} data-done={i < done} className={cx("brand-task flex items-center text-[#3F3F46]", small ? "gap-1.5 text-[11px]" : "gap-2 text-[13px]")}>
              <span className={cx("brand-task-box relative grid flex-none place-items-center rounded-chip", small ? "size-3" : "size-4")}>
                <Check size={small ? 9 : 11} strokeWidth={3.5} />
              </span>
              <span className="brand-task-text relative whitespace-nowrap leading-tight">{task}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const Dots = () => <span className="flex gap-1">{["#FF5F57", "#FEBC2E", "#28C840"].map((c) => <i key={c} className="size-[7px] rounded-chip" style={{ background: c }} />)}</span>;

const DRAW: Record<Id, (note: ReactNode) => ReactNode> = {
  mac: (note) => (
    <>
      <span className="mx-auto flex h-[216px] w-[326px] overflow-hidden rounded-t-panel bg-[#0B0B0C] p-2">
        <span className="flex flex-1 overflow-hidden rounded-small bg-white">
          <span className="flex w-[78px] flex-none flex-col gap-2 bg-[#F1F1F3] px-2.5 py-2.5">
            <Dots />
            <span className="mt-1.5 h-[7px] w-10 rounded-chip bg-[#D9D9DE]" />
            <span className="h-[7px] w-12 rounded-chip bg-[#C6C6CD]" />
            <span className="h-[7px] w-8 rounded-chip bg-[#D9D9DE]" />
          </span>
          {note}
        </span>
      </span>
      <span className="brand-sync-base block h-3.5 w-full rounded-b-panel" />
    </>
  ),
  web: (note) => (
    <span className="flex size-full flex-col overflow-hidden rounded-panel bg-white shadow-(--shadow-floating)">
      <span className="flex h-7 flex-none items-center gap-2 bg-[#F1F1F3] px-2.5">
        <Dots />
        <span className="mx-auto flex h-[17px] w-32 items-center justify-center gap-1 rounded-small bg-white text-[11px] text-[#52525B]"><Lock size={8} />folevi.com</span>
      </span>
      {note}
    </span>
  ),
  ipad: (note) => (
    <span className="flex size-full overflow-hidden rounded-container bg-[#0B0B0C] p-2">
      <span className="flex flex-1 overflow-hidden rounded-control bg-white">{note}</span>
    </span>
  ),
  iphone: (note) => (
    <span className="relative flex size-full overflow-hidden rounded-container bg-[#0B0B0C] p-1.5">
      <span className="flex flex-1 overflow-hidden rounded-panel bg-white">{note}</span>
      <span className="absolute left-1/2 top-2.5 h-2 w-8 -translate-x-1/2 rounded-chip bg-[#0B0B0C]" />
    </span>
  ),
};

/** What syncs with what: the free apps on a person's own drive, then what Folevi Cloud adds. */
export function HowItFits() {
  const root = useRef<HTMLDivElement>(null);
  const { playing, running, setPlaying } = useAutoplay(root);
  const { art } = useSiteTheme();
  const [i, setI] = useState(0);
  const [done, setDone] = useState(NONE);
  const [trip, setTrip] = useState<{ n: number; from: Id; leg: "up" | "down" } | null>(null);
  /** How many tasks are ticked in the note, wherever it was ticked last. */
  const count = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const stop = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);
  useEffect(() => stop, [stop]);

  const go = useCallback((n: number) => {
    stop();
    count.current = 0;
    setTrip(null);
    setDone(NONE);
    setI(n);
  }, [stop]);

  /** Pause stops at once: a change on its way has arrived. */
  const settle = () => {
    stop();
    setTrip(null);
    setDone({ web: count.current, mac: count.current, ipad: count.current, iphone: count.current });
  };

  /** Tick the next task on one device (after the last one, clear them), and send it round. */
  const tick = useCallback((from: Id) => {
    stop();
    const all = (n: number) => ({ web: n, mac: n, ipad: n, iphone: n });
    const before = count.current;
    const now = (count.current = (before + 1) % (TASKS.length + 1));
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setDone(all(now));
    setDone({ ...all(before), [from]: now });
    setTrip((t) => ({ n: (t?.n ?? 0) + 1, from, leg: "up" }));
    timers.current = [
      setTimeout(() => setTrip((t) => t && { ...t, leg: "down" }), LEG),
      setTimeout(() => setDone(all(now)), LEG * 2 - 90),
      setTimeout(() => setTrip(null), LEG * 2 + 500),
    ];
  }, [stop]);

  useEffect(() => {
    if (!running) return;
    let turn = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      const from = WAYS[i]!.turns[turn++];
      if (from && count.current < TASKS.length) {
        tick(from);
        timer = setTimeout(next, BEAT);
      } else go(1 - i);
    };
    timer = setTimeout(next, 1100);
    return () => clearTimeout(timer);
  }, [running, i, tick, go]);

  const now = WAYS[i]!;
  const moving = trip ? (trip.leg === "up" ? [trip.from] : now.ids.filter((id) => id !== trip.from)) : [];
  const accent = art.accent ?? "#006E58";
  return (
    <div ref={root}>
      <Choices
        label="Ways to use Folevi"
        value={i}
        onPick={(n) => {
          setPlaying(false);
          go(n);
        }}
        items={WAYS.map((w) => w.name)}
      />
      <div role="group" aria-label={`${now.name}: ${now.ids.map((id) => NAMES[id]).join(", ")}, connected through ${now.hub}.`} className="brand-sync relative mt-4 overflow-hidden rounded-panel" style={{ "--accent": accent, "--leg": `${LEG}ms` } as CSSProperties}>
        <div className="brand-sync-in">
          {([["wide", WIDE, "0 0 1000 490"], ["tall", TALL, "0 0 400 630"]] as const).map(([kind, stages, box]) => (
            <svg key={`${kind}${i}`} viewBox={box} className={cx("brand-sync-lines absolute inset-0 size-full", kind === "wide" ? "max-sm:hidden" : "sm:hidden")} fill="none" aria-hidden>
              {now.ids.map((id) => {
                const d = way(stages[i]!, id);
                return (
                  <g key={id}>
                    <path d={d} pathLength={1} className="brand-sync-line" />
                    {trip && moving.includes(id) ? <path key={`${trip.n}${trip.leg}`} d={d} pathLength={1} className="brand-sync-glow" data-leg={trip.leg} /> : null}
                  </g>
                );
              })}
            </svg>
          ))}
          {trip ? moving.map((id) => (
            <span key={`${trip.n}${trip.leg}${id}`} aria-hidden className="brand-sync-slip absolute left-0 top-0 block w-10 overflow-hidden rounded-chip bg-white p-[3px]" data-leg={trip.leg} style={{ "--wide": `path("${way(WIDE[i]!, id)}")`, "--tall": `path("${way(TALL[i]!, id)}")` } as CSSProperties}>
              <span className="brand-art block h-3.5 rounded-chip" style={themeArt(art)} />
              <span className="mt-[3px] flex items-center gap-[3px]"><i className="size-[7px] rounded-chip" style={{ background: accent }} /><i className="h-[3px] flex-1 rounded-chip bg-[#C6C6CD]" /></span>
            </span>
          )) : null}
          <div aria-hidden className="brand-sync-hub absolute">
            {trip?.leg === "down" ? <span key={trip.n} className="brand-sync-ring absolute inset-0 rounded-container" /> : null}
            <div className="relative grid h-[92px] min-w-[176px] content-center justify-items-center gap-2 rounded-container bg-white px-5 shadow-(--shadow-floating)">
              <span key={i} className="brand-enter flex h-8 items-center gap-3">
                {i ? <><FoleviMark size={30} /><Cloud size={30} strokeWidth={1.6} style={{ color: accent }} /></> : SYNC_PLACES.map((p) => <SyncMark key={p.name} name={p.name} size={26} />)}
              </span>
              <span className="whitespace-nowrap mk-text-small font-semibold text-(--color-heading)">{now.hub}</span>
            </div>
          </div>
          {(Object.keys(NAMES) as Id[]).map((id) => {
            const on = now.ids.includes(id);
            const [w, h] = SIZE[id];
            const [a, b] = [WIDE[i]!.at[id], TALL[i]!.at[id]];
            const spot = { width: w, height: h, "--x": `${a[0]}px`, "--y": `${a[1]}px`, "--s": a[2], "--tx": `${b[0]}px`, "--ty": `${b[1]}px`, "--ts": b[2] } as CSSProperties;
            return (
              <button
                key={id}
                type="button"
                disabled={!on}
                aria-hidden={!on}
                aria-label={`Tick a task on the ${NAMES[id]}`}
                onClick={() => {
                  setPlaying(false);
                  tick(id);
                }}
                className={cx("brand-sync-device absolute rounded-container", FOCUS)}
                data-off={!on}
                data-from={trip?.from === id && trip.leg === "up"}
                style={spot}
              >
                <span aria-hidden className="brand-sync-body flex size-full flex-col">{DRAW[id](<Note art={art} done={done[id]} small={id === "iphone" || id === "ipad"} narrow={id === "iphone"} />)}</span>
                {id === "web" ? <span aria-hidden className="brand-sync-sam absolute rounded-small px-2 py-1 text-[12px] font-semibold leading-none text-white" style={{ "--row": Math.max(0, done.web - 1) } as CSSProperties}>Sam</span> : null}
                <span aria-hidden className="brand-sync-name absolute left-1/2 whitespace-nowrap font-semibold text-(--color-heading)">{NAMES[id]}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-3 flex items-start justify-between gap-4">
        <p className="mk-text-body text-ink max-sm:min-h-[4.8em]">{now.text} <span className="text-(--color-text-muted)">Press a device to tick a task.</span></p>
        <PauseButton
          playing={playing}
          onClick={() => {
            if (playing) settle();
            setPlaying(!playing);
          }}
          what="the diagram"
        />
      </div>
    </div>
  );
}
