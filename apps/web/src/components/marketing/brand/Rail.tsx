"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "../ui";
import { useFollow } from "./useFollow";

/** A grid that turns into a row to swipe on phones (brand.css .brand-rail). `label` names the row for assistive tech. */
export function Rail({ label, className, item = 240, active, as: As = "div", children }: { label: string; className?: string; /** Each item's width on phones. */ item?: number; /** The item to keep in view. */ active?: number; as?: "div" | "ul" | "ol"; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useFollow(ref, active);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setScrolls(el.scrollWidth > el.clientWidth + 2);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    // A row that scrolls can be reached and moved with the keyboard; a plain grid isn't a stop.
    <As ref={ref as never} aria-label={label} tabIndex={scrolls ? 0 : undefined} role={As === "div" ? "group" : undefined} className={cx("brand-rail outline-none focus-visible:ring-2 focus-visible:ring-focus", className)} style={{ ["--item" as string]: `${item}px` }}>
      {children}
    </As>
  );
}
