"use client";

import { Pause, Play } from "lucide-react";
import { createContext, useContext, useRef, type ReactNode } from "react";
import { cx } from "../ui";
import { useAutoplay } from "./useAutoplay";

const Running = createContext(false);
/** Whether the loop around this should be moving now. */
export const useRunning = () => useContext(Running);

/** A small Pause or Play button for something that loops. */
export function PauseButton({ playing, onClick, what, className }: { playing: boolean; onClick: () => void; what: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${playing ? "Pause" : "Play"} ${what}`}
      title={playing ? "Pause" : "Play"}
      className={cx("grid size-9 flex-none place-items-center rounded-control bg-(--color-surface-raised) text-(--color-heading) shadow-(--shadow-control) outline-none transition-colors hover:bg-(--color-surface-sunken) focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:size-11", className)}
    >
      {playing ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />}
    </button>
  );
}

/** Things that loop by CSS (brand.css, [data-run]) or by useRunning: while on screen, until paused. */
export function Loop({ what, className, button = "right-3 bottom-3", children }: { what: string; className?: string; button?: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const { playing, running, setPlaying } = useAutoplay(root);
  return (
    <div ref={root} data-run={running} className={cx("brand-loop relative", className)}>
      <Running.Provider value={running}>{children}</Running.Provider>
      <PauseButton playing={playing} onClick={() => setPlaying(!playing)} what={what} className={cx("absolute z-10", button)} />
    </div>
  );
}
