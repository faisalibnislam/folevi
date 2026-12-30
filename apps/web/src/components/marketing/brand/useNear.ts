"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * True while an element is within a screen or so of the viewport. The heavy pictures are only drawn then, and taken
 * away again once they're far off. (Not `content-visibility: auto`, which does the same in CSS: together with the
 * logo's SVG animation it crashed the page in Chrome 156, 2026-12-30.)
 */
export function useNear(ref: RefObject<HTMLElement | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(Boolean(e?.isIntersecting)), { rootMargin: "900px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return near;
}
