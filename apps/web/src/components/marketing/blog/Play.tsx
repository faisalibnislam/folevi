"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/**
 * Starts a blog picture's CSS animation once it is on screen (blog.css). It arms the picture only when motion is
 * allowed and the picture isn't a still card cover (ScaledPreview's data-demo-still), so without JavaScript, under
 * reduced motion and in thumbnails the picture is simply drawn in its final state.
 */
export function Play({ motion, className, style, role, label, children }: { motion: string; className?: string; style?: CSSProperties; role?: "img"; label?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "armed" | "play">("idle");

  useEffect(() => {
    const el = ref.current;
    if (!el || el.closest("[data-demo-still]") || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setState("armed");
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        setState("play");
        io.disconnect();
      },
      // Any part of it a little way up the screen, so a picture taller than the screen still starts.
      { rootMargin: "0px 0px -20% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} role={role} aria-label={label} data-motion={motion} data-armed={state === "idle" ? undefined : ""} data-play={state === "play" ? "" : undefined} className={className} style={style}>
      {children}
    </div>
  );
}
