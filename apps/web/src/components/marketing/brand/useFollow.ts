"use client";

import { useEffect, type RefObject } from "react";

/** Keeps the chosen item of a row that scrolls sideways in view, without moving the page. */
export function useFollow(row: RefObject<HTMLElement | null>, active: number | undefined) {
  useEffect(() => {
    const el = row.current;
    const item = active === undefined ? null : (el?.children[active] as HTMLElement | undefined);
    if (!el || !item || el.scrollWidth <= el.clientWidth + 2) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const left = item.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft;
    el.scrollTo({ left: left - (el.clientWidth - item.offsetWidth) / 2, behavior: calm ? "auto" : "smooth" });
  }, [row, active]);
}
