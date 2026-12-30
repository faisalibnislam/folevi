"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "../ui";
import { useFollow } from "./useFollow";

export const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-focus";

/** Arrow keys move a radio group's choice, as native radios do. */
export function onArrows(e: KeyboardEvent<HTMLElement>, count: number, index: number, pick: (i: number) => void) {
  const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  const next = (index + step + count) % count;
  pick(next);
  (e.currentTarget.querySelectorAll('[role="radio"]')[next] as HTMLElement | undefined)?.focus();
}

/** One choice out of a few. `plain` draws your own children; otherwise it's the app's segmented control. */
export function Choices({ label, items, value, onPick, className, item }: { label: string; items: ReactNode[]; value: number; onPick: (i: number) => void; className?: string; /** Class of each choice, for ones that aren't a segmented control. */ item?: string }) {
  const row = useRef<HTMLDivElement>(null);
  useFollow(row, value);
  return (
    <div ref={row} role="radiogroup" aria-label={label} onKeyDown={(e) => onArrows(e, items.length, value, onPick)} className={item ? className : cx("mk-seg w-fit max-w-full", className)}>
      {items.map((node, i) => (
        <button key={i} type="button" role="radio" aria-checked={i === value} tabIndex={i === value ? 0 : -1} onClick={() => onPick(i)} className={cx("hover:text-(--color-heading)", item ?? "mk-seg-item min-h-9 px-4 mk-text-small font-semibold pointer-coarse:min-h-11", FOCUS)}>
          {node}
        </button>
      ))}
    </div>
  );
}
