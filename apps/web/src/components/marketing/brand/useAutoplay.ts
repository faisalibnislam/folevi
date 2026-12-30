"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * Plays by itself while it's on screen, until the visitor pauses it. With reduced motion it waits for Play.
 * `running` is whether it should move right now; `playing` is what the Pause or Play button shows.
 */
export function useAutoplay(ref: RefObject<HTMLElement | null>) {
  const [playing, setPlaying] = useState(true);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setSeen(Boolean(e?.isIntersecting)), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return { playing, running: playing && seen, seen, setPlaying };
}
