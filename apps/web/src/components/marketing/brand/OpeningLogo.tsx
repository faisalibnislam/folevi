"use client";

import { useEffect, useRef, useState } from "react";
import { FoleviLoader } from "@/components/brand/FoleviLoader";
import { LETTER_PATHS, MARK_DARK_SRC, MARK_SRC } from "@/components/brand/FoleviMark";
import { cx } from "../ui";
import { PauseButton } from "./Loop";
import { useAutoplay } from "./useAutoplay";

/*
 * The logo writing itself: the app's writing F (FoleviLoader), drawn inside the logo's circle, then the name; the whole
 * logo stands for a few seconds, and it starts again. The animation and the mark share one 512-unit drawing, so the
 * written F lands on the real one. The real logo is underneath the whole time.
 *
 * It runs from the first paint on CSS and SVG clocks (brand.css, "The opening"), so it never flashes the finished
 * logo first. Paused, or with reduced motion, only the logo shows.
 */
export function WritingLogo({ mark = false, reversed = false, what, className, button }: { /** The round mark alone. */ mark?: boolean; reversed?: boolean; /** What the Pause button names. */ what: string; className?: string; button?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const { playing, seen, setPlaying } = useAutoplay(root);
  /** Each Play starts from the first stroke. */
  const [run, setRun] = useState(0);
  const [ready, setReady] = useState(false);

  // Both clocks stop while it's off screen, and start again together (Safari starts the drawing's late).
  useEffect(() => {
    const overlay = root.current?.querySelector<HTMLElement>(".brand-open-mark");
    const svg = overlay?.querySelector<SVGSVGElement>("svg.folevi-loader");
    if (!overlay || !svg) return;
    if (!ready) {
      if (seen) setReady(true);
      else return;
    }
    if (!seen) return svg.pauseAnimations();
    const time = overlay.getAnimations?.()[0]?.currentTime;
    if (typeof time === "number") svg.setCurrentTime(time / 1000);
    svg.unpauseAnimations();
  }, [seen, ready, run, playing]);

  return (
    <>
      <PauseButton
        playing={playing}
        what={what}
        onClick={() => {
          setPlaying(!playing);
          if (!playing) setRun((n) => n + 1);
        }}
        className={cx("absolute z-10", button)}
      />
      <div ref={root} className={cx("brand-open relative", className)} data-reversed={reversed || undefined} data-mark={mark || undefined} data-run={run ? "" : undefined} data-off={playing ? undefined : ""} data-rest={ready && !seen ? "" : undefined}>
        <div key={run} className="relative">
          <svg viewBox={mark ? "0 0 512 512" : "0 0 2021 512"} className="brand-open-logo block h-auto w-full" role="img" aria-label={`Folevi${mark ? " mark" : " logo"}${reversed ? ", reversed" : ""}`}>
            <image href={reversed ? MARK_DARK_SRC : MARK_SRC} width="512" height="512" />
            {mark ? null : LETTER_PATHS.map((d) => <path key={d.slice(0, 16)} d={d} fill={reversed ? "#fff" : "#0B0B0C"} />)}
          </svg>
          <div className="brand-open-mark" aria-hidden>
            <svg viewBox="0 0 512 512" className="absolute inset-0 size-full">
              <circle cx="256" cy="256" r="256" fill={reversed ? "#fff" : "#000"} />
            </svg>
            <div className="brand-open-f">
              <FoleviLoader title="" />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
