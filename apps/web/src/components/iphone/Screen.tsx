"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { useAppRouter, type Route } from "@/lib/app/router";
import { GlassCircle } from "./Glass";
import { SCROLL_TOP_EVENT } from "./chrome";
import { markBackButton } from "./transitions";
import { currentTab, saveScroll, scrollToRestore } from "./tabStacks";
import { historyNavSnapshot } from "@/lib/app/historyNav";

export interface IphoneScreenOptions {
  /** The large title (and the small one in the bar once it scrolls away). Defaults to the view's title. */
  title?: string;
  /** A large title at the top of the content (default), or only the small one in the bar (a note). */
  large?: boolean;
  /** A line under the large title ("Today · Friday"). */
  subtitle?: ReactNode;
  /** A small caption above the large title (the workspace you're in, on Home). */
  eyebrow?: ReactNode;
  /** Shown in the bar's middle instead of the small title, all the time ("2 selected" in Select mode). */
  status?: ReactNode;
  /** Replaces the Back button (the avatar on Home, Tasks and Calendar). */
  leading?: ReactNode;
  /** The screen's actions, top right (a glass pill). */
  trailing?: ReactNode;
  /** Sits in the middle of the bar until the small title takes its place (a note's folder chip). */
  center?: ReactNode;
  /** A tab's first screen: no Back button. */
  root?: boolean;
  /** Where Back goes when there's no page to go back to (opened from a link). */
  back?: string;
  /** How far the content scrolls before the small title shows (defaults to the large title's height). */
  collapseAt?: number;
  /**
   * The fade behind the bar once content scrolls under it: the canvas colour, only a blur, or (over a note, "page")
   * a short frost in the note page's own colour that eases out below the buttons, with the bar's glass and ink in
   * the page's light or dark (pagePaint).
   */
  edge?: "canvas" | "clear" | "page";
  /** Content under the large title that scrolls with it (a search field, chips). */
  header?: ReactNode;
  /** The screen scrolls inside its content (a note's page) instead of as a whole. */
  innerScroll?: boolean;
  /** The grey of grouped lists behind the content (Settings). */
  grouped?: boolean;
}

/** A CSS colour as sRGB bytes (through a 1 px canvas, which takes any CSS colour); null when transparent. */
function colorBytes(css: string): [number, number, number, number] | null {
  if (!css || css === "transparent") return null;
  const cx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!cx) return null;
  cx.fillStyle = "rgba(0, 0, 0, 0)";
  cx.fillStyle = css;
  cx.fillRect(0, 0, 1, 1);
  const d = cx.getImageData(0, 0, 1, 1).data;
  return d[3] ? [d[0]!, d[1]!, d[2]!, d[3]! / 255] : null;
}

/**
 * What a note's page paints where it meets the bar (the sheet, else the scroller, else the canvas behind), and
 * whether it reads dark (white text has more contrast on it than black: WCAG luminance under 0.179). The same rule
 * as the iOS app's (RebuildNote's PageScroll, FoleviDesign's PhoneNotePage).
 */
export function pagePaint(root: HTMLElement): { color: string; dark: boolean } | null {
  const scroller = root.querySelector<HTMLElement>("[data-iphone-scroll]");
  if (!scroller) return null;
  const layers = [scroller.querySelector<HTMLElement>(":scope > .fb-sheet"), scroller, document.body, document.documentElement];
  let rgb = [0, 0, 0];
  let a = 0;
  for (const el of layers) {
    if (!el || a > 0.995) continue;
    const c = colorBytes(getComputedStyle(el).backgroundColor);
    if (!c) continue;
    const w = (1 - a) * c[3];
    rgb = rgb.map((v, i) => v + w * c[i]!);
    a += w;
  }
  if (a < 0.5) return null;
  rgb = rgb.map((v) => v / a);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * lin(rgb[0]!) + 0.7152 * lin(rgb[1]!) + 0.0722 * lin(rgb[2]!);
  return { color: `rgb(${rgb.map((v) => Math.round(v)).join(" ")})`, dark: luminance < 0.179 };
}

/** Where Back leads without history: a note's folder is unknown here, so Home (lists) or the tab's root. */
function parentOf(route: Route): string {
  switch (route.name) {
    case "settings":
      return "/settings";
    case "folder":
    case "tag":
      return "/documents";
    case "review":
      return "/documents";
    default:
      return "/documents";
  }
}

/**
 * One screen of the iPhone app's navigation stack: a glass bar over the content (Back or the screen's own
 * leading control, the small title once the large one scrolls away, the screen's actions) and the content,
 * which scrolls under the bar and the floating tab bar. Taps on the current tab scroll it back to the top.
 */
export function IphoneScreen({ options, fallbackTitle, children, overlay, tint }: { options: IphoneScreenOptions; fallbackTitle?: string; children: ReactNode; overlay?: ReactNode; tint?: string }) {
  const { title = fallbackTitle ?? "", large = true, subtitle, eyebrow, status, leading, trailing, center, root, back, collapseAt, edge = "canvas", header, innerScroll, grouped } = options;
  const { route, canBack, back: goBackInHistory, navigate } = useAppRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const fitTitle = useRef<(() => void) | null>(null);
  const smallRef = useRef<HTMLParagraphElement>(null);
  const leadRef = useRef<HTMLDivElement>(null);
  const trailRef = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [page, setPage] = useState<{ color: string; dark: boolean } | null>(null);
  const { pathname, search } = useAppRouter();

  // Over a note: what its page paints under the bar, measured again when its look changes in place (a page colour
  // or theme picked, the app's appearance). Measured before the first paint, so the bar opens in the page's tone
  // instead of flipping to it a frame later.
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (edge !== "page" || !el) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const next = pagePaint(el);
      setPage((prev) => (prev?.color === next?.color && prev?.dark === next?.dark ? prev : next));
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    const late = window.setTimeout(soon, 400);
    const inPage = new MutationObserver(soon);
    inPage.observe(el, { attributes: true, subtree: true, attributeFilter: ["style", "data-sheet", "data-palette", "data-text"] });
    const app = new MutationObserver(soon);
    app.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(late);
      inPage.disconnect();
      app.disconnect();
    };
  }, [edge, pathname]);
  const href = `${pathname}${search.size ? `?${search.toString()}` : ""}`;
  const hrefRef = useRef(href);
  useEffect(() => {
    hrefRef.current = href;
  }, [href]);

  // Coming back to this screen (Back, or its tab picked again) scrolls it to where it was; leaving it keeps
  // how far it was scrolled (tabStacks.ts). Its content may still be loading, so keep trying for a moment.
  const place = useRef<{ tab: ReturnType<typeof currentTab>; at: number } | null>(null);
  useEffect(() => {
    place.current = { tab: currentTab(), at: historyNavSnapshot().at };
    const target = scrollToRestore(href);
    let frame = 0;
    if (target !== null) {
      const started = performance.now();
      const step = () => {
        const scroller = innerScroll ? rootRef.current?.querySelector<HTMLElement>("[data-iphone-scroll]") : mainRef.current;
        if (scroller) {
          scroller.scrollTop = target;
          if (Math.abs(scroller.scrollTop - target) < 2) return;
        }
        if (performance.now() - started < 1200) frame = requestAnimationFrame(step);
      };
      step();
    }
    return () => cancelAnimationFrame(frame);
    // Once per screen: its address can change in place (another task view), which isn't coming back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The small title shows once the large one has scrolled under the bar; the bar's fade once anything has.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    let frame = 0;
    const measure = (target: EventTarget | null) => {
      const scroller = target instanceof HTMLElement ? target : mainRef.current;
      if (!scroller || !el.contains(scroller)) return;
      // Only the screen's own scrolling counts (not a carousel scrolling sideways, not a list inside a card).
      if (scroller !== mainRef.current && !scroller.hasAttribute("data-iphone-scroll")) return;
      const top = scroller.scrollTop;
      // (Kept as it scrolls, not when the screen goes: a screen drawn again while loading has scrolled nowhere.)
      if (place.current) saveScroll(place.current.tab, place.current.at, hrefRef.current, top);
      const t = titleRef.current;
      const at = Math.max(8, collapseAt ?? (t && mainRef.current ? t.offsetTop + t.offsetHeight - (parseFloat(getComputedStyle(mainRef.current).paddingTop) || 0) : 60));
      setCollapsed(top > at - 12);
      // The bar's material once anything has passed under it (iOS: after a few points).
      setScrolled(top > 4);
      // The small title fades in over the last 12 points of the large one going under the bar, with the
      // scroll (not on a timer), as UIKit's navigation bar does.
      const small = smallRef.current;
      if (small && !small.hasAttribute("data-status")) small.style.setProperty("--title-in", String(Math.min(1, Math.max(0, (top - (at - 12)) / 12))));
      // The large title fades as it goes under the bar (from its top reaching the bar to where the small one
      // takes over), so it never shows beside or behind the bar's buttons.
      if (t) {
        const h = t.offsetHeight;
        t.style.opacity = String(1 - Math.min(1, Math.max(0, (top - (at - h)) / Math.max(1, h - 12))));
      }
    };
    const onScroll = (e: Event) => {
      cancelAnimationFrame(frame);
      const target = e.target;
      frame = requestAnimationFrame(() => measure(target));
    };
    el.addEventListener("scroll", onScroll, { capture: true, passive: true });
    const toTop = () => {
      const scroller = innerScroll ? el.querySelector<HTMLElement>("[data-iphone-scroll]") : mainRef.current;
      scroller?.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    };
    window.addEventListener(SCROLL_TOP_EVENT, toTop);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener(SCROLL_TOP_EVENT, toTop);
    };
  }, [collapseAt, innerScroll]);

  // The small title stays centred on the screen but never runs under the bar's buttons: as wide as the room
  // between them allows on its narrower side.
  useEffect(() => {
    const small = smallRef.current;
    const lead = leadRef.current;
    const trail = trailRef.current;
    if (!small || !lead || !trail) return;
    const fit = () => {
      // In the bar's own coordinates: the screen may be mid-slide (transformed) when this runs.
      const base = (small.offsetParent ?? small.parentElement ?? document.body).getBoundingClientRect();
      const mid = base.width / 2;
      // (A `display: contents` wrapper has no box of its own: its children count.)
      const boxes = (el: Element): Element[] => [...el.children].flatMap((c) => (getComputedStyle(c).display === "contents" ? boxes(c) : [c]));
      // (Only what's laid out in the bar itself: not a menu or anything else positioned elsewhere from inside it.)
      const kids = (el: HTMLElement) =>
        boxes(el)
          .filter((c) => !/absolute|fixed/.test(getComputedStyle(c).position))
          .map((c) => c.getBoundingClientRect())
          .filter((r) => r.width > 0);
      const l = kids(lead);
      const r = kids(trail);
      const left = (l.length ? Math.max(...l.map((x) => x.right)) : lead.getBoundingClientRect().left) - base.left;
      const right = (r.length ? Math.min(...r.map((x) => x.left)) : trail.getBoundingClientRect().right) - base.left;
      const centred = 2 * Math.min(mid - left, right - mid) - 16;
      const natural = (small.firstElementChild as HTMLElement | null)?.scrollWidth ?? 0;
      // Too long to sit centred: it moves to the middle of the room there is, as UIKit's title does.
      if (natural > centred && right - left - 16 > centred) {
        small.style.left = `${(left + right) / 2}px`;
        small.style.maxWidth = `${Math.max(60, right - left - 16)}px`;
      } else {
        small.style.left = "";
        small.style.maxWidth = `${Math.max(60, centred)}px`;
      }
    };
    fit();
    fitTitle.current = fit;
    // Measured while the screen slides in, the buttons can be somewhere else for a moment (a push moves the bar's
    // two sides on their own): measured again once the move is over.
    const settled = setTimeout(fit, 700);
    const ro = new ResizeObserver(fit);
    ro.observe(lead);
    ro.observe(trail);
    for (const c of [...lead.children, ...trail.children]) ro.observe(c);
    const mo = new MutationObserver(fit);
    mo.observe(lead, { childList: true, subtree: true });
    mo.observe(trail, { childList: true, subtree: true });
    mo.observe(small, { childList: true, subtree: true, characterData: true });
    window.addEventListener("resize", fit);
    return () => {
      clearTimeout(settled);
      fitTitle.current = null;
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);
  // ...and whenever the small title comes in, so it's placed for where the buttons are now.
  useEffect(() => {
    if (collapsed) fitTitle.current?.();
  }, [collapsed]);

  const goBack = useCallback(() => {
    // Writing: the keyboard goes first (what was typed is saved as always).
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && (active.isContentEditable || active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)) active.blur();
    if (canBack) {
      markBackButton();
      goBackInHistory();
    } else navigate(back ?? parentOf(route), { replace: true });
  }, [canBack, goBackInHistory, navigate, back, route]);

  // A tab's first screen opened on top of others in its tab (Completed tasks from Tasks) has Back.
  // (Never Home: it's the bottom of its tab, even when the web view's history holds pages from before the app's
  // interface started, such as first-run setup.)
  const stacked = Boolean(root && canBack && route.name !== "documents");
  const showBack = (!root && !leading) || stacked;
  const smallTitle = large ? collapsed : collapsed && Boolean(title);
  return (
    <div
      ref={rootRef}
      // Over a note the bar's glass and ink, and the note's own bars at the bottom, are the page's light or dark,
      // whatever the app's appearance (globals.css, [data-page-tone]).
      data-page-tone={edge === "page" && page ? (page.dark ? "dark" : "light") : undefined}
      className={`relative flex min-h-0 flex-1 flex-col pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] ${tint ? "ui-view-tint" : ""} ${grouped ? "bg-[var(--iphone-grouped)]" : ""}`}
      style={tint ? ({ ["--view-tint" as string]: tint } as React.CSSProperties) : undefined}
    >
      {/* The bar's material once content scrolls under it: frosted, in the screen's own colour (a folder's
          tint, Settings' grey), with a hairline at its foot; over a note, a short frost in its page's colour
          easing out below the buttons (globals.css, .iphone-bar). */}
      <div
        aria-hidden
        data-iphone-bar-fade=""
        data-surface={tint ? "tint" : grouped ? "grouped" : edge === "clear" ? "clear" : edge === "page" && page ? "page" : "canvas"}
        data-on={scrolled ? "" : undefined}
        style={edge === "page" && page ? ({ ["--bar-page" as string]: page.color } as React.CSSProperties) : undefined}
        className="iphone-bar"
      />
      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center gap-2 px-4 pt-[calc(env(safe-area-inset-top)+8px)] pl-[calc(16px+env(safe-area-inset-left))] pr-[calc(16px+env(safe-area-inset-right))]">
        <div ref={leadRef} className="pointer-events-auto flex min-w-max flex-1 basis-0 items-center">
          {(stacked ? null : leading) ??
            (showBack ? (
              <GlassCircle label="Back" data-back="" onClick={goBack}>
                <ChevronLeft size={24} strokeWidth={2.2} aria-hidden className="-ml-0.5" />
              </GlassCircle>
            ) : null)}
        </div>
        {/* It gives way to the bar's two sides, which are never narrower than their buttons: a long folder name is cut
            short before it reaches them. (Text at 200%: no room for it at all.) */}
        <div className="pointer-events-auto flex h-11 min-w-0 max-w-[56%] flex-initial items-center justify-center max-[299px]:hidden">
          {center ? <div className={`min-w-0 transition-[opacity,transform] duration-200 ${smallTitle ? "pointer-events-none -translate-y-1 opacity-0" : "opacity-100"}`}>{center}</div> : null}
        </div>
        {/* The small title, centred on the screen (not between the bar's two sides, which differ in width). */}
        <p
          ref={smallRef}
          aria-hidden={status ? undefined : !smallTitle}
          data-status={status ? "" : undefined}
          style={status ? ({ ["--title-in" as string]: 1 } as React.CSSProperties) : undefined}
          className={`iphone-small-title pointer-events-none absolute left-1/2 top-[calc(env(safe-area-inset-top)+8px)] flex h-11 -translate-x-1/2 items-center text-headline font-semibold leading-[22px] text-heading`}
        >
          <span className="truncate">{status ?? title}</span>
        </p>
        <div ref={trailRef} className="pointer-events-auto flex min-w-max flex-1 basis-0 items-center justify-end gap-2">
          {trailing}
        </div>
      </header>
      <main
        id="main"
        ref={mainRef}
        tabIndex={-1}
        className={`min-h-0 flex-1 outline-none ${innerScroll ? "flex flex-col overflow-hidden" : "overflow-y-auto overscroll-contain pb-[calc(max(10px,env(safe-area-inset-bottom)-10px)+96px)] max-[311px]:pb-[calc(max(10px,env(safe-area-inset-bottom)-10px)+172px)] pt-[calc(env(safe-area-inset-top)+60px)]"}`}
      >
        {innerScroll ? (
          // (A note's own title is its heading.)
          edge === "page" ? null : <h1 className="sr-only">{title}</h1>
        ) : large ? (
          <div className="px-5 pb-1.5 pt-1">
            {eyebrow ? <p className="ui-caption-caps truncate">{eyebrow}</p> : null}
            <h1 ref={titleRef} className="ui-large-title">
              {title}
            </h1>
            {subtitle ? <div className="mt-0.5 text-subheadline leading-5 text-muted">{subtitle}</div> : null}
          </div>
        ) : (
          <h1 className="sr-only">{title}</h1>
        )}
        {header}
        {children}
      </main>
      {overlay}
    </div>
  );
}
