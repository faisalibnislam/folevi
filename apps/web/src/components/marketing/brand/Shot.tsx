"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "../ui";
import { Choices, FOCUS } from "./choices";
import { Loop, PauseButton } from "./Loop";
import { useAutoplay } from "./useAutoplay";

type Note = { at: [number, number]; text: ReactNode };

/** The numbered notes beside a screen. Point at one and its number lights up on the picture. */
function Notes({ title, notes, on, setOn, children }: { title: string; notes: Note[]; on: number | null; setOn: (i: number | null) => void; children?: ReactNode }) {
  return (
    <figcaption>
      <h3 className="mk-text-h4">{title}</h3>
      {children}
      <ol className="mt-1.5 sm:flex sm:flex-wrap sm:gap-x-4">
        {notes.map((n, i) => (
          <li key={i}>
            <button type="button" aria-pressed={on === i} onClick={() => setOn(i)} onPointerEnter={(e) => e.pointerType === "mouse" && setOn(i)} onPointerLeave={(e) => e.pointerType === "mouse" && setOn(null)} onFocus={() => setOn(i)} onBlur={() => setOn(null)} className={cx("brand-line -mx-3 grid grid-cols-[16px_1fr] max-sm:w-[calc(100%+24px)] sm:mx-0 sm:px-2 pointer-coarse:min-h-11 pointer-coarse:items-center gap-2 rounded-control px-3 py-1.5 text-left mk-text-small text-ink", FOCUS)}>
              <span className="font-semibold tabular-nums text-(--color-heading)">{i + 1}</span>
              <span>{n.text}</span>
            </button>
          </li>
        ))}
      </ol>
    </figcaption>
  );
}

const Pins = ({ notes, on }: { notes: Note[]; on: number | null }) =>
  notes.map((n, i) => (
    <span key={i} aria-hidden data-on={on === i || undefined} className="brand-pin mk-text-caption font-semibold tabular-nums" style={{ left: `${n.at[0]}%`, top: `${n.at[1]}%` }}>
      {i + 1}
    </span>
  ));

/** On phones a wide screen keeps a readable size and is swiped; choosing a note brings its number into view. */
function Pan({ on, notes, label, children }: { on: number | null; notes: Note[]; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pans, setPans] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPans(el.scrollWidth > el.clientWidth + 2));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (on === null || !el || el.scrollWidth <= el.clientWidth) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: (notes[on]!.at[0] / 100) * el.scrollWidth - el.clientWidth / 2, behavior: calm ? "auto" : "smooth" });
  }, [on, notes]);
  return (
    <div ref={ref} className="brand-pan" role="group" aria-label={label} tabIndex={pans ? 0 : undefined}>
      <div className="brand-pan-inner relative">{children}</div>
    </div>
  );
}

const LAYOUT = "content-start gap-4";

/** A screen with numbered notes. The numbers tie each note to its place on the picture. */
export function Shot({ children, title, notes  }: { children: ReactNode; title: string; notes: Note[] }) {
  const [on, setOn] = useState<number | null>(null);
  return (
    <figure className={cx("grid", LAYOUT)}>
      <Loop what={`the ${title.toLowerCase()} example`} className="min-w-0" button="-bottom-4 right-4">
        <Pan on={on} notes={notes} label={title}>
          {children}
          <Pins notes={notes} on={on} />
        </Pan>
      </Loop>
      <Notes title={title} notes={notes} on={on} setOn={setOn} />
    </figure>
  );
}

/** One screen in light and dark, taking turns until you pick one. */
export function ThemedShot({ light, dark, title, notes }: { light: ReactNode; dark: ReactNode; title: string; notes: Note[] }) {
  const root = useRef<HTMLDivElement>(null);
  const { playing, running, setPlaying } = useAutoplay(root);
  const [theme, setTheme] = useState(0);
  const [on, setOn] = useState<number | null>(null);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setTheme((t) => 1 - t), 4000);
    return () => clearInterval(timer);
  }, [running]);
  return (
    <figure className={cx("grid", LAYOUT)}>
      <div ref={root} className="relative min-w-0">
        <Pan on={on} notes={notes} label={title}>
          <div className="grid">
            {[light, dark].map((screen, i) => (
              <div key={i} aria-hidden={i !== theme} className={cx("col-start-1 row-start-1 transition-opacity duration-500 motion-reduce:transition-none", i !== theme && "opacity-0")}>
                {screen}
              </div>
            ))}
          </div>
          <Pins notes={notes} on={on} />
        </Pan>
        <PauseButton playing={playing} onClick={() => setPlaying(!playing)} what="the change of theme" className="absolute -bottom-4 right-4" />
      </div>
      <Notes title={title} notes={notes} on={on} setOn={setOn}>
        <Choices
          label="Appearance of the app"
          value={theme}
          onPick={(i) => {
            setPlaying(false);
            setTheme(i);
          }}
          className="mt-2"
          items={["Light", "Dark"]}
        />
      </Notes>
    </figure>
  );
}
