"use client";

import { Pause, Play, Repeat, RotateCcw, Spline } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { FoleviLoader } from "@/components/brand/FoleviLoader";
import { Slider } from "@/components/ui/Slider";
import { cx } from "../ui";
import { Choices } from "./choices";
import { Rail } from "./Rail";

/*
 * Folevi's logo animation, as the app plays it: the same component (components/brand/FoleviLoader.tsx), with its
 * own strokes, timing and easing. This only drives its clock (SVG's own timeline), so nothing is redrawn here.
 */

/** One loop of the loading screen, in seconds, and the moment the finished letter stands still. */
const LOOP = 3.9;
const REST = 2.9;

const MOMENTS = [
  { at: 0.6, from: 0.25, name: "Down the stem", time: "0.25 to 0.87 s" },
  { at: 1.38, from: 0.99, name: "Across the top", time: "0.99 to 1.67 s" },
  { at: 2.02, from: 1.79, name: "The middle bar", time: "1.79 to 2.23 s" },
  { at: 2.45, from: 2.23, name: "A small settle", time: "2.23 to 2.68 s" },
  { at: REST, from: 2.68, name: "The finished F", time: "Holds until 3.25 s" },
  { at: 3.52, from: 3.25, name: "Lift and fade", time: "3.25 to 3.75 s" },
] as const;

const SPEEDS = [
  { name: "Full speed", rate: 1 },
  { name: "Half", rate: 0.5 },
  { name: "Quarter", rate: 0.25 },
];

const momentAt = (t: number) => [...MOMENTS].reverse().find((m) => t >= m.from) ?? MOMENTS[0];

const svgOf = (root: RefObject<HTMLElement | null>) => root.current?.querySelector<SVGSVGElement>("svg.folevi-loader") ?? null;

export function LogoMotion() {
  const stage = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [speed, setSpeed] = useState(0);
  const [pen, setPen] = useState(false);
  const [strokes, setStrokes] = useState<string[]>([]);
  const [time, setTime] = useState(REST);
  /** The drawing shows once its clock is ours; until then (and without script) the still F does. */
  const [live, setLive] = useState(false);

  const seek = useCallback((t: number) => {
    const svg = svgOf(stage);
    svg?.pauseAnimations();
    svg?.setCurrentTime(t);
    setTime(t);
  }, []);

  useEffect(() => {
    seek(REST);
    setLive(true);
    // The pen's three strokes, read from the drawing itself.
    setStrokes([...(svgOf(stage)?.querySelectorAll("mask path") ?? [])].map((p) => p.getAttribute("d") ?? ""));
  }, [seek]);

  // The drawing's clock, wound by hand so it can run slow: once through to the finished letter, or round and round.
  useEffect(() => {
    const svg = svgOf(stage);
    if (!playing || !svg) return;
    let before = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      // Read every time: Replay, a frame or the slider may have moved it.
      const at = svg.getCurrentTime() % LOOP;
      const next = at + (Math.max(0, now - before) / 1000) * SPEEDS[speed]!.rate;
      before = now;
      // A moment to pass, not a window to land in: a slow device can skip a few frames.
      if (!loop && at < REST && next >= REST) {
        seek(REST);
        setPlaying(false);
        return;
      }
      seek(next % LOOP);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, loop, speed, seek]);

  // Starts by itself when it comes into view and rests while it's out of view. Once the visitor has paused it, or
  // asked their device for less motion, it moves only on request.
  const hands = useRef(false);
  const now = useRef({ playing, loop });
  useEffect(() => {
    now.current = { playing, loop };
  }, [playing, loop]);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    let started = false;
    let resume = false;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e) return;
        if (!e.isIntersecting) {
          resume = now.current.playing && now.current.loop;
          // A single pass goes back to the finished letter, never left half drawn.
          if (now.current.playing && !now.current.loop) seek(REST);
          setPlaying(false);
        } else if (resume) {
          setPlaying(true);
        } else if (!started && !hands.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          started = true;
          seek(0);
          setPlaying(true);
        }
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seek]);

  const replay = () => {
    hands.current = true;
    seek(0);
    setPlaying(true);
  };
  const toggle = () => {
    hands.current = true;
    if (playing) setPlaying(false);
    else if (Math.abs(time - REST) < 0.02) replay();
    else setPlaying(true);
  };
  const scrub = (ms: number) => {
    hands.current = true;
    setPlaying(false);
    seek(ms / 1000);
  };
  const moment = momentAt(time);
  const btn = "mk-btn mk-btn-secondary h-10 px-4 mk-text-small pointer-coarse:h-11";

  return (
    <div>
      <div ref={stage} data-live={live || undefined} data-playing={playing || undefined} className="brand-motion mk-panel relative grid h-[340px] place-items-center rounded-panel sm:h-[380px]">
        <div>
          <FoleviLoader title="Opening your folio…" />
          {pen ? (
            <svg viewBox="150 90 260 340" className="brand-path absolute left-1/2 top-0 h-[272px] w-[208px] -translate-x-1/2 overflow-visible" aria-hidden>
              {strokes.map((d, i) => {
                const [x, y] = (d.match(/-?[\d.]+/g) ?? []).map(Number);
                return (
                  <g key={d}>
                    <path d={d} />
                    <circle cx={x} cy={y} r="14" fill="#C2255C" />
                    <text x={x} y={(y ?? 0) + 6} fontSize={17}>{i + 1}</text>
                  </g>
                );
              })}
            </svg>
          ) : null}
        </div>
        <p className="absolute left-5 top-4 mk-text-body font-semibold text-(--color-heading)" aria-hidden>{moment.name}</p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={toggle} className="mk-btn mk-btn-primary h-10 min-w-[96px] px-4 mk-text-small pointer-coarse:h-11">
          {playing ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}
          {playing ? "Pause" : "Play"}
        </button>
        <button type="button" onClick={replay} className={btn}>
          <RotateCcw size={16} aria-hidden />
          Replay
        </button>
        <button type="button" aria-pressed={loop} onClick={() => setLoop((v) => !v)} className={cx(btn, "brand-toggle")}>
          <Repeat size={16} aria-hidden />
          <span className="max-sm:sr-only">Loop, as in the app</span>
        </button>
        <button type="button" aria-pressed={pen} onClick={() => setPen((v) => !v)} className={cx(btn, "brand-toggle")}>
          <Spline size={16} aria-hidden />
          <span className="max-sm:sr-only">Show the pen’s path</span>
        </button>
        <Choices label="Speed" value={speed} onPick={setSpeed} items={SPEEDS.map((s) => s.name)} />
        <span className="ml-auto mk-text-small tabular-nums text-muted">
          {time.toFixed(2)} of {LOOP.toFixed(1)} s
        </span>
      </div>

      <Slider
        aria-label="Position in the logo animation"
        aria-valuetext={`${time.toFixed(1)} seconds, ${moment.name}`}
        min={0}
        max={LOOP * 1000}
        step={20}
        value={Math.round(time * 1000)}
        onValueChange={scrub}
        className="mt-3 block w-full"
      />

      <Rail as="ol" label="Moments of the animation" item={136} active={MOMENTS.indexOf(moment)} className="mt-5 grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {MOMENTS.map((m) => (
          <li key={m.name}>
            <button
              type="button"
              onClick={() => scrub(m.at * 1000)}
              aria-current={m.name === moment.name ? "step" : undefined}
              className="brand-frame block w-full rounded-panel p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <Frame at={m.at} />
              <span className="mt-2 block mk-text-small font-semibold text-(--color-heading)">{m.name}</span>
              <span className="block mk-text-caption tabular-nums text-muted">{m.time}</span>
            </button>
          </li>
        ))}
      </Rail>
    </div>
  );
}

/** One moment of the animation, held still. */
function Frame({ at }: { at: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    const svg = svgOf(ref);
    svg?.pauseAnimations();
    svg?.setCurrentTime(at);
    setLive(true);
  }, [at]);
  return (
    <span ref={ref} data-live={live || undefined} className="brand-motion brand-motion-frame grid h-[104px] place-items-center" aria-hidden>
      <FoleviLoader title="" />
    </span>
  );
}
