"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { container, cx } from "../ui";
import { SECTIONS, type SectionId } from "./data";

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-focus";

/** The scroller: from 1024 px the site scrolls inside its panel, below that in the window (SiteShell). */
const panel = () => (window.matchMedia("(min-width: 1024px)").matches ? document.querySelector<HTMLElement>(".mk-content") : null);

/**
 * The page's sections, held at the top while the page scrolls: tabs from 768 px, a "Jump to section" menu below.
 * They are plain #links, so each one is a history entry, works without script and can be opened directly.
 * Scrolling only moves the highlight; it never touches the address.
 */
export function SectionNav() {
  const [current, setCurrent] = useState<SectionId>("overview");
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const line = window.innerHeight * 0.35;
      let next: SectionId = SECTIONS[0].id;
      for (const s of SECTIONS) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top <= line) next = s.id;
      }
      setCurrent(next);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    // Capture: the panel's scroll events don't bubble.
    document.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      document.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
    };
  }, []);

  // Back and Forward between sections. Browsers restore the window's scroll, but not a panel's.
  useEffect(() => {
    const onPop = () => {
      const el = panel();
      if (!el) return;
      const id = decodeURIComponent(location.hash.slice(1));
      requestAnimationFrame(() => {
        if (id) document.getElementById(id)?.scrollIntoView();
        else el.scrollTop = 0;
      });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // The phone menu closes on Escape and on a tap outside it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = menu.current;
      if (e.key !== "Escape" || !el?.open) return;
      el.open = false;
      el.querySelector("summary")?.focus();
    };
    const onDown = (e: PointerEvent) => {
      const el = menu.current;
      if (el?.open && !el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, []);

  // Keep the current tab in view where the row scrolls sideways.
  const row = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const el = row.current;
    const tab = el?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!el || !tab || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = tab.offsetLeft - (el.clientWidth - tab.offsetWidth) / 2;
  }, [current]);

  const label = SECTIONS.find((s) => s.id === current)!.label;
  return (
    <div className={cx(container, "brand-nav sticky top-[72px] z-40 lg:top-2")}>
      <nav aria-label="Brand guidelines sections">
        <ul ref={row} className="brand-nav-bar relative hidden gap-1 overflow-x-auto rounded-panel p-1 [scrollbar-width:none] md:flex [&::-webkit-scrollbar]:hidden">
          {SECTIONS.map((s) => (
            <li key={s.id} className="flex-none xl:flex-1">
              <a
                href={`#${s.id}`}
                aria-current={s.id === current ? "location" : undefined}
                className={cx("brand-nav-tab flex h-9 items-center justify-center whitespace-nowrap rounded-control px-2.5 mk-text-small pointer-coarse:h-11", FOCUS)}
              >
                {s.label}
              </a>
            </li>
          ))}
        </ul>

        <details ref={menu} className="group relative md:hidden">
          <summary className={cx("brand-nav-bar flex h-12 cursor-pointer list-none items-center gap-2 rounded-panel px-4 mk-text-small [&::-webkit-details-marker]:hidden", FOCUS)}>
            <span className="text-muted">Jump to section</span>
            <span className="ml-auto min-w-[8.5rem] text-right font-semibold text-(--color-heading)">{label}</span>
            <ChevronDown size={16} aria-hidden className="flex-none text-muted transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <ul className="brand-nav-menu absolute inset-x-0 top-full mt-2 max-h-[60dvh] overflow-y-auto rounded-panel p-1.5">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  aria-current={s.id === current ? "location" : undefined}
                  onClick={() => {
                    if (menu.current) menu.current.open = false;
                    // The link moves the page; the heading takes focus so reading goes on from there.
                    requestAnimationFrame(() => document.getElementById(s.id)?.focus({ preventScroll: true }));
                  }}
                  className={cx("brand-nav-tab flex min-h-11 items-center rounded-small px-3 mk-text-small", FOCUS)}
                >
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </details>
      </nav>
    </div>
  );
}
