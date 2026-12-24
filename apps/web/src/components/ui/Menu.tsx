"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronRight } from "lucide-react";
import { keyLabel } from "@/lib/shortcuts";
import { visibleBottom } from "@/lib/hooks/useVisualViewport";
import { nativeApp } from "@/lib/nativeApp";
import { isIphoneApp, safeInsets } from "@/lib/iphone";
import { popupSpan } from "./topLayer";
import { POP_IN, POP_MS, feel } from "@/lib/native/ui";
import { heldLiftRect, placeAroundLift, shiftHeldLift, reportLiftPlacement } from "@/lib/native/lift";
import { SPRINGS, prefersReducedMotion } from "@/lib/native/physics";
import { springFrames } from "@/components/iphone/sheetMotion";

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** A choice among several (e.g. Personal or a workspace): shows a check and is announced as checked. */
  checked?: boolean;
  /** With `checked`: one of several choices that can be on together (a part linking to several screens), so it
   * is announced as a checkbox (menuitemcheckbox) rather than a radio item. */
  multi?: boolean;
  /** A second, quieter line under the label (e.g. your name and plan). */
  description?: string;
  /** Quiet text at the end of the row (e.g. your role in a workspace). */
  detail?: string;
  /** Sits under the item above it (a workspace under its account). */
  indent?: boolean;
  /** A count at the end of the row (unread notifications in another place); 0 shows nothing. */
  badge?: number;
  /** A dot at the end of the row (something waiting there, without a count). */
  dot?: boolean;
  /** Means nothing inside the iPhone, iPad and Android apps (a new browser tab, Back, Reload): left out there. */
  desktopOnly?: boolean;
  /** What assistive tech calls the row when the words shown differ (the open account's row shows your name and
   * is "Personal"). */
  name?: string;
  /** A row of a list of places (the account menu): "place" for an account or the library (a large mark, two
   * lines), "sub" for one under it (a workspace). Both keep the check column. */
  row?: "place" | "sub";
  /** The second line is an email: it's cut in the middle, so the start and the domain both stay readable. */
  middle?: boolean;
  /**
   * A submenu: the row opens these to its side (pointing at it, → or Return, a tap) instead of doing something
   * itself; ← or Escape goes back. (Its `onSelect` isn't called.)
   */
  submenu?: (MenuItem | "separator")[];
  /** With `checked`: the check goes at the end of the row on every platform, so no column is kept for it before the
   * icons (a setting that's on or off, in a menu of actions). */
  checkAt?: "end";
}

/** An email (or any line) cut in the middle when it doesn't fit: the start shrinks, the end ("@domain") stays. */
function middleCut(text: string): ReactNode {
  const at = text.lastIndexOf("@");
  const split = at > 0 && text.length - at <= 20 ? at : Math.max(0, text.length - 10);
  return (
    <>
      <span className="min-w-0 truncate">{text.slice(0, split)}</span>
      <span className="flex-none whitespace-pre">{text.slice(split)}</span>
    </>
  );
}

/** A small caps label above a group of items (not focusable). */
export interface MenuHeading {
  heading: string;
}

export type MenuEntry = MenuItem | MenuHeading | "separator";

function isHeading(entry: MenuEntry): entry is MenuHeading {
  return typeof entry !== "string" && "heading" in entry;
}

/** Items that only make sense in a browser or the Mac app, by their words, where a caller hasn't marked them. */
const DESKTOP_ONLY = new Set(["Open in new tab", "Open in new browser tab", "Open in new window", "Back", "Forward", "Reload"]);

/**
 * The entries a menu shows here: inside the iOS and Android apps without the desktop's items (new tabs and
 * windows, Back, Forward, Reload; docs/IOS_POLISH_PLAN.md §7), and without the separators and headings that
 * leaves with nothing between them.
 */
export function menuEntriesHere(items: MenuEntry[], inApp: boolean = nativeApp() !== null): MenuEntry[] {
  if (!inApp) return items;
  const kept = items.filter((it) => it === "separator" || isHeading(it) || !(it.desktopOnly ?? DESKTOP_ONLY.has(it.label)));
  const out: MenuEntry[] = [];
  for (let i = 0; i < kept.length; i++) {
    const it = kept[i]!;
    if (it === "separator" || isHeading(it)) {
      // A break (or a heading) only between items: not first, not doubled, not last.
      const next = kept.slice(i + 1).find((n) => n === "separator" || !isHeading(n));
      const prev = out[out.length - 1];
      if (it === "separator" && (!prev || prev === "separator" || next === undefined || next === "separator")) continue;
      if (isHeading(it) && (next === undefined || next === "separator")) continue;
    }
    out.push(it);
  }
  while (out.length && (out[out.length - 1] === "separator" || isHeading(out[out.length - 1]!))) out.pop();
  return out;
}

/** The iPhone, iPad and Android apps draw menus as iOS does (globals.css, "iOS polish WP3"). */
const appMenus = () => typeof document !== "undefined" && document.documentElement.matches('[data-iphone], [data-native="ios"]');
/** The iPhone layout: its menus grow out of what opened them on a spring. On the iPad (the tablet layout) they rise
 * in as every popover does (POP_IN), and all of them leave with the same fade (popOut's). */
const phoneMenus = () => typeof document !== "undefined" && document.documentElement.matches("[data-iphone]");
/**
 * Folevi for Mac (docs/MAC_POLISH_PLAN.md §3.14, globals.css "Mac polish WM4"): menus open on mouse-down and a
 * press, drag and release picks an item, as AppKit's do; the row under the pointer is the one the keyboard is on;
 * typing a name's first letters moves there; closing fades over 150 ms.
 */
const macMenus = () => typeof document !== "undefined" && document.documentElement.getAttribute("data-desktop") === "mac";
/** How far a pressed pointer moves before its release counts as choosing (a press and release in place is a click). */
const PRESS_DRAG = 4;
/** Pointing at a submenu's row opens it after this long; pointing at another row closes it after the longer wait
 * (the pointer may only be passing over that row on its way into the submenu). */
const SUBMENU_OPEN_MS = 100;
const SUBMENU_CLOSE_MS = 250;

/** The heading an item sits under ("Sort by"), up to the next separator. */
function headingOver(items: MenuEntry[], index: number): string | null {
  for (let i = index - 1; i >= 0; i--) {
    const entry = items[i]!;
    if (entry === "separator") return null;
    if (isHeading(entry)) return entry.heading;
  }
  return null;
}

/**
 * Whether a menu keeps a column before its icons for checkmarks (the Mac and the apps put a check there): only in a
 * list of choices, where every item can be checked and wants its check there. A menu of actions with one toggle among
 * them (a folder's "Always fully encrypted") shows that check at the end of its row instead, so its icons line up with
 * every other menu's and no empty column runs down its left (the owner, 2026-11-26).
 */
export function menuKeepsCheckColumn(items: MenuEntry[]): boolean {
  const rows = items.filter((it): it is MenuItem => it !== "separator" && !isHeading(it));
  return rows.length > 0 && rows.every((it) => it.checked !== undefined && it.checkAt !== "end");
}

/** The element an event happened on, or the one holding the text node it happened on. */
const elementOf = (t: EventTarget | null): Element | null => (t instanceof Element ? t : t instanceof Node ? t.parentElement : null);

/**
 * Menu button following the WAI-ARIA menu pattern: arrow keys move, Enter/Space select, Escape closes
 * and returns focus to the trigger. The menu opens in the top layer (Popover API), positioned against the
 * trigger, so no panel, scroll area or stacking order can clip or cover it; it flips and shifts to stay in
 * the window.
 */
export function MenuButton({
  label,
  trigger,
  items,
  align = "end",
  side = "bottom",
  className,
  triggerClassName,
  menuClassName,
  variant,
  clear = false,
  tooltip,
}: {
  label: string;
  /** The trigger's tooltip when it should say less than its label (a title row's "…": "More"). */
  tooltip?: string;
  trigger: ReactNode;
  items: MenuEntry[];
  /** "switcher": the account menu's look (places, then actions; components/app/accountMenu.css). */
  variant?: "switcher";
  /** Never cover the button: a menu taller than the room above or below it scrolls inside that room. */
  clear?: boolean;
  align?: "start" | "end";
  /** Open below the trigger (default) or above it (for controls at the bottom of the screen). */
  side?: "bottom" | "top";
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  // Rendered at the end of the enclosing modal dialog (so it isn't inert) or <body>.
  const [host, setHost] = useState<HTMLElement | null>(null);
  const id = useId();
  // On the Mac the menu opens as the button goes down (the click that follows doesn't close it again), and where
  // the press started, for press, drag and release.
  const [press, setPress] = useState<{ x: number; y: number } | null>(null);
  const pressed = useRef(false);

  const show = () => {
    // In an inverted part of the page (.ui-invert, the Vault) the menu renders there too, so it takes its colours.
    setHost(buttonRef.current?.closest<HTMLElement>("dialog, .ui-invert") ?? document.body);
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  return (
    // Positioned by the caller (absolute, fixed…) or relative, as the menu's anchor.
    <div ref={wrapRef} className={/\b(absolute|fixed|sticky)\b/.test(className ?? "") ? className : `relative ${className ?? ""}`}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        title={tooltip ?? label}
        onPointerDown={(e) => {
          if (!macMenus() || e.pointerType !== "mouse" || e.button !== 0 || e.ctrlKey || open) return;
          pressed.current = true;
          setPress({ x: e.clientX, y: e.clientY });
          show();
        }}
        // (Opened by that press: the button doesn't take the focus back from the menu, so the keyboard stays in it.)
        onMouseDown={(e) => {
          if (pressed.current) e.preventDefault();
        }}
        onClick={() => {
          if (pressed.current) {
            pressed.current = false;
            return;
          }
          setPress(null);
          if (open) close(false);
          else show();
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            show();
          } else if (e.key === "Escape" && open) {
            // Focus stays here when every item is unavailable: Escape still closes the menu (and only that).
            e.preventDefault();
            e.stopPropagation();
            close();
          }
        }}
        className={triggerClassName ?? "inline-flex h-8 min-w-8 items-center justify-center rounded-chip text-muted transition-colors hover:bg-accent-soft hover:text-heading pointer-coarse:h-11 pointer-coarse:min-w-11"}
      >
        {trigger}
      </button>
      {open && host ? (
        <MenuPanel
          id={id}
          label={label}
          items={items}
          host={host}
          // Opened by holding a card or row on a touch screen (lib/touchContextMenu.ts marks what lifted): beside
          // that, not over it from its hidden "…".
          anchor={() => (wrapRef.current?.closest<HTMLElement>("[data-held-lift]") ?? wrapRef.current)?.getBoundingClientRect() ?? null}
          beside={() => clear || !!wrapRef.current?.closest("[data-held-lift]")}
          ignore={buttonRef}
          align={align}
          side={side}
          menuClassName={menuClassName}
          variant={variant}
          press={press}
          onClose={(refocus) => {
            pressed.current = false;
            setPress(null);
            close(refocus);
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * A right-click (or Shift+F10 / context-menu key) menu at a point: the same menu as MenuButton's, opened
 * where the pointer is. Escape or an outside click closes it and focus returns to where it was.
 */
export function ContextMenu({ at, label, items, onClose, host }: { at: { x: number; y: number }; label: string; items: (MenuItem | "separator")[]; onClose: () => void; /** Where it renders: inside an open dialog it must be in the dialog to be usable. */ host?: HTMLElement }) {
  const id = useId();
  // Whatever had focus when the menu opened (the card), to return to on Escape.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));
  const [macPress] = useState(() => (macMenus() ? at : null));
  return (
    <MenuPanel
      id={id}
      label={label}
      items={items}
      host={host ?? document.body}
      anchor={() => new DOMRect(at.x, at.y, 0, 0)}
      align="start"
      side="bottom"
      // (The Mac opens a context menu as the button goes down: releasing it over an item picks that.)
      press={macPress}
      onClose={(refocus) => {
        onClose();
        // (Escape says nothing of the focus: on the phone it goes back too, to the held note.)
        if ((refocus ?? isIphoneApp()) && opener?.isConnected) opener.focus({ preventScroll: true });
      }}
    />
  );
}

function MenuPanel({
  id,
  label,
  items,
  host,
  anchor,
  ignore,
  align,
  side,
  menuClassName,
  onClose,
  beside,
  press,
  variant,
  tree,
  level = 0,
  focusFirst = true,
  onDone,
  onPointerIn,
}: {
  id: string;
  /** A submenu: the id of the menu it belongs to (all of its panels count as "inside" for clicks). */
  tree?: string;
  /** 0 for the menu, 1 for a submenu of it: placed beside its row (`anchor`), ← and Escape go back to that row. */
  level?: number;
  /** Put the keyboard on the first item as it opens (a submenu opened by pointing at its row leaves it there). */
  focusFirst?: boolean;
  /** Closes the whole menu (a submenu's `onClose` only goes back to its row); the menu's own is `onClose`. */
  onDone?: (refocus?: boolean) => void;
  /** The pointer came into this submenu (its row's menu stops counting down to close it). */
  onPointerIn?: () => void;
  variant?: "switcher";
  label: string;
  items: MenuEntry[];
  host: HTMLElement;
  anchor: () => DOMRect | null;
  /** Clicks here don't count as "outside" (the trigger toggles the menu itself). */
  ignore?: RefObject<HTMLElement | null>;
  align: "start" | "end";
  side: "bottom" | "top";
  menuClassName?: string;
  onClose: (refocus?: boolean) => void;
  /** Keep clear of the anchor (a lifted card): scroll inside the room beside it rather than cover it. */
  beside?: () => boolean;
  /** On the Mac: where the press that opened it started, while that button is still down (press, drag, release). */
  press?: { x: number; y: number } | null;
}) {
  const besideRef = useRef(beside);
  besideRef.current = beside;
  const [inApp] = useState(() => nativeApp() !== null);
  items = menuEntriesHere(items, inApp);
  // A leading column for the checkmarks when any item can be checked there (iOS puts them before the words).
  const checks = menuKeepsCheckColumn(items);
  const treeId = tree ?? id;
  const nested = level > 0;
  const done = onDone ?? onClose;
  const inTree = (el: Element | null) => el?.closest("[data-menu-tree]")?.getAttribute("data-menu-tree") === treeId;
  // The submenu open from one of this menu's rows, if any (`focus`: opened from the keyboard or a tap, so its
  // first item takes the keyboard; `n` makes it open afresh when → asks again for one the pointer opened).
  const [sub, setSub] = useState<{ index: number; focus: boolean; n: number } | null>(null);
  const subRef = useRef(sub);
  subRef.current = sub;
  const subTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastPointer = useRef<string>("mouse");
  useEffect(() => () => clearTimeout(subTimer.current), []);
  const rowEl = (i: number) => menuRef.current?.querySelector<HTMLElement>(`[data-index="${i}"]`) ?? null;
  const openSub = (i: number, focus: boolean) => {
    clearTimeout(subTimer.current);
    setSub((s) => (s && s.index === i && !focus ? s : { index: i, focus, n: (s?.n ?? 0) + 1 }));
  };
  /** Back from the submenu to its row (with the keyboard there when `refocus`). */
  const closeSub = (refocus?: boolean) => {
    clearTimeout(subTimer.current);
    const was = subRef.current;
    setSub(null);
    if (refocus && was) {
      skipFocus.current = false;
      setActive(was.index);
      rowEl(was.index)?.focus();
    }
  };
  // A submenu opened by pointing leaves the keyboard on its row until the pointer or the keyboard moves into it.
  const skipFocus = useRef(!focusFirst);
  const actionable = items.map((it, i) => (it === "separator" || isHeading(it) || it.disabled ? -1 : i)).filter((i) => i >= 0);
  const [active, setActive] = useState(actionable[0] ?? 0);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const fullWidth = /(^|\s)w-full(\s|$)/.test(menuClassName ?? "");
  const anchorRef = useRef(anchor);
  anchorRef.current = anchor;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [mac] = useState(macMenus);
  // The Mac: the row under the pointer (or the one the arrows moved to) is the highlighted one, and only that.
  // (Opened from the keyboard, the first item is highlighted at once; from the pointer, none until it moves.)
  const [lit, setLit] = useState<number | null>(() => (mac && document.documentElement.dataset.input === "key" ? (actionable[0] ?? null) : null));
  const typed = useRef({ text: "", at: 0 });

  // Press, drag and release (the Mac): the button that opened the menu is still down; letting it go over an item
  // chooses that item, letting it go elsewhere after a drag closes the menu, and letting it go where it was
  // pressed leaves the menu open (that was a click).
  const pressRef = useRef(press);
  pressRef.current = press;
  useEffect(() => {
    const start = pressRef.current;
    if (!mac || !start || nested) return;
    let moved = false;
    const onMove = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > PRESS_DRAG) moved = true;
    };
    const onUp = (e: PointerEvent) => {
      stopListening();
      if (!moved) return;
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const item = under instanceof Element ? under.closest<HTMLButtonElement>(".ui-menu-item") : null;
      // (Over this menu or one of its submenus.)
      if (item && inTreeRef.current(item)) {
        if (!item.disabled) item.click();
        return;
      }
      if (!inTreeRef.current(under) && !ignore?.current?.contains(under)) onCloseRef.current(false);
    };
    const stopListening = () => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    return stopListening;
  }, [mac, ignore, nested]);

  // A click outside the menu (and its submenus) closes it. (A submenu leaves that to its menu.)
  const inTreeRef = useRef(inTree);
  inTreeRef.current = inTree;
  useEffect(() => {
    if (nested) return;
    const onDown = (e: MouseEvent) => {
      if (!inTreeRef.current(elementOf(e.target)) && !ignore?.current?.contains(e.target as Node)) onCloseRef.current(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [ignore, nested]);

  // Place the menu next to its anchor (then flip/shift once its size is known), and keep it there.
  useLayoutEffect(() => {
    const place = () => {
      const a = anchorRef.current();
      const menu = menuRef.current;
      if (!a || !menu) return;
      const gap = a.width || a.height ? 8 : 2;
      const margin = 8;
      // A submenu: beside its row, its first item level with the row, on the right where there's room (else the
      // left), inside the window.
      if (nested) {
        const w = menu.offsetWidth;
        const h = menu.offsetHeight;
        const pad = parseFloat(getComputedStyle(menu).paddingTop) || 6;
        const bottom = visibleBottom();
        const safeTop = safeInsets().top;
        const span = popupSpan(a, margin);
        let left = a.right + pad + 2;
        const flip = left + w > span.max;
        if (flip) left = a.left - pad - 2 - w;
        left = span.clamp(left, w);
        const maxHeight = bottom - margin * 2 - safeTop;
        const top = Math.max(margin + safeTop, Math.min(a.top - pad, bottom - Math.min(h, maxHeight) - margin));
        setPos({ position: "fixed", left, top, maxHeight, margin: 0, right: "auto", bottom: "auto", transformOrigin: `${flip ? "right" : "left"} top` });
        return;
      }
      // Opened by holding something (lib/touchContextMenu.ts): never over what lifted (in the app it's the app's
      // picture, drawn above the page), below, above or beside it, on screen (WP0, lib/native/lift.ts).
      const held = heldLiftRect();
      if (held) {
        const span = popupSpan(held, margin);
        const view = { left: span.min, top: margin + safeInsets().top, right: span.max, bottom: visibleBottom() - margin };
        const size = { width: fullWidth ? held.right - held.left : menu.offsetWidth, height: Math.max(menu.offsetHeight, menu.scrollHeight) };
        const p = placeAroundLift(held, size, view, align);
        setPos({ position: "fixed", left: p.left, top: p.top, width: fullWidth ? size.width : undefined, maxHeight: p.maxHeight, margin: 0, right: "auto", bottom: "auto", transformOrigin: p.origin });
        // (Moved up, as iOS moves its preview, when that lets the whole menu fit under it.)
        shiftHeldLift(p.shift ?? 0);
        reportLiftPlacement(p);
        return;
      }
      const w = fullWidth ? a.width : menu.offsetWidth;
      const h = menu.offsetHeight;
      // Above the on-screen keyboard, where there is one.
      const bottom = visibleBottom();
      const below = bottom - a.bottom - gap - margin;
      const above = a.top - gap - margin;
      const up = side === "top" ? !(above < h && below > above) : below < h && above > below;
      const left = popupSpan(a, margin).clamp(align === "end" ? a.right - w : a.left, w);
      let top = up ? a.top - gap - h : a.bottom + gap;
      // (In the iPhone app, below the status bar.)
      const safeTop = safeInsets().top;
      // Beside a lifted card: in the roomier side of it, scrolling there if it's too long, unless that side is
      // too small to be a menu at all.
      const room = up ? a.top - gap - margin - safeTop : below;
      if (besideRef.current?.() && h > room && room >= 160) {
        top = up ? margin + safeTop : a.bottom + gap;
        setPos({ position: "fixed", left, top, width: fullWidth ? w : undefined, maxHeight: room, margin: 0, right: "auto", bottom: "auto", transformOrigin: `${align === "end" ? "right" : "left"} ${up ? "bottom" : "top"}` });
        return;
      }
      // A menu taller than the screen scrolls inside, from the top of the room (never starting above the screen,
      // where its first items couldn't be reached).
      const maxHeight = bottom - margin * 2 - safeTop;
      top = Math.max(margin + safeTop, Math.min(top, bottom - Math.min(h, maxHeight) - margin));
      setPos({ position: "fixed", left, top, width: fullWidth ? w : undefined, maxHeight, margin: 0, right: "auto", bottom: "auto", transformOrigin: `${align === "end" ? "right" : "left"} ${up ? "bottom" : "top"}` });
    };
    try {
      if (menuRef.current && !menuRef.current.matches(":popover-open")) menuRef.current.showPopover();
    } catch {
      /* Popover API missing: the menu still renders, positioned fixed. */
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.visualViewport?.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.visualViewport?.removeEventListener("resize", place);
    };
  }, [host, align, side, fullWidth, nested]);

  useEffect(() => {
    if (pos && !skipFocus.current) menuRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.focus();
  }, [active, pos]);
  /** The keyboard moved to `i`: on the Mac that row is the highlighted one too. */
  const moveTo = (i: number) => {
    skipFocus.current = false;
    setActive(i);
    if (mac) setLit(i);
  };

  // On the iPhone (§2.4): the menu grows out of what opened it on a spring (scale 0.5 to 1). In the apps, when it
  // closes a picture of it shrinks to 0.96 and fades over 150 ms while whatever was chosen goes ahead. Reduce
  // Motion: fades.
  const entered = useRef(false);
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!pos || entered.current || !menu || !phoneMenus()) return;
    entered.current = true;
    if (prefersReducedMotion()) {
      menu.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "linear" });
      return;
    }
    const { progress, ms } = springFrames(SPRINGS.menu);
    menu.animate(
      progress.map((k, i) => ({ transform: `scale(${0.5 + 0.5 * k})`, opacity: Math.min(1, (i / Math.max(1, progress.length - 1)) * 3.2) })),
      { duration: ms, easing: "linear" },
    );
  }, [pos]);
  useLayoutEffect(() => {
    const menu = menuRef.current;
    const opened = performance.now();
    return () => {
      // (A menu shown for a moment only, React's development double mount, has nothing to fade.)
      const macFade = macMenus();
      if (!menu || !(appMenus() || macFade) || performance.now() - opened < 80 || !host.isConnected) return;
      const ghost = menu.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("id");
      ghost.removeAttribute("role");
      // (Still drawn as the app's menu while it fades: globals.css styles [data-menu-ghost] as [role="menu"].)
      ghost.setAttribute("data-menu-ghost", "");
      ghost.setAttribute("aria-hidden", "true");
      ghost.inert = true;
      ghost.style.pointerEvents = "none";
      host.appendChild(ghost);
      try {
        ghost.showPopover();
      } catch {
        /* Popover API missing: it's fixed in place already. */
      }
      // (The Mac's menus only fade, as AppKit's: 150 ms.)
      const fade = macFade
        ? ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: POP_MS, easing: "ease-out", fill: "forwards" })
        : prefersReducedMotion()
        ? ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: POP_MS, easing: "linear", fill: "forwards" })
        : ghost.animate([{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(0.96)" }], { duration: POP_MS, easing: "ease-out", fill: "forwards" });
      fade.onfinish = () => ghost.remove();
      fade.oncancel = () => ghost.remove();
    };
  }, [host]);

  return createPortal(
    <div
      ref={menuRef}
      id={id}
      role="menu"
      aria-label={label}
      popover="manual"
      data-checks={checks || undefined}
      data-variant={variant}
      data-menu-tree={treeId}
      data-submenu={nested || undefined}
      onPointerEnter={onPointerIn}
      style={pos ?? { position: "fixed", left: 0, top: 0, margin: 0, right: "auto", bottom: "auto", visibility: "hidden" }}
      className={`ui-pop z-[100] min-w-56 overflow-y-auto border-0 p-1.5 text-ink origin-top ${POP_IN} ${(menuClassName ?? "").replace(/(^|\s)w-full(?=\s|$)/g, " ")}`}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        // Keys pressed in an open submenu are its own (React passes them on through its portal to this panel).
        if (!menuRef.current?.contains(e.target as Node)) return;
        const at = actionable.indexOf(active);
        const current = items[active];
        if (e.key === "ArrowRight" && current && current !== "separator" && !isHeading(current) && current.submenu && !current.disabled) {
          e.preventDefault();
          openSub(active, true);
          return;
        }
        if (nested && e.key === "ArrowLeft") {
          e.preventDefault();
          e.stopPropagation();
          onClose(true);
          return;
        }
        // (On the Mac the first arrow press lands on the first or last item when none is highlighted yet.)
        const from = mac && lit === null ? -1 : at;
        if (e.key === "ArrowDown") {
          e.preventDefault();
          moveTo(actionable[(from + 1) % actionable.length]!);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          moveTo(actionable[from < 0 ? actionable.length - 1 : (at - 1 + actionable.length) % actionable.length]!);
        } else if (e.key === "Home") {
          e.preventDefault();
          moveTo(actionable[0]!);
        } else if (e.key === "End") {
          e.preventDefault();
          moveTo(actionable[actionable.length - 1]!);
        } else if (e.key === "Escape" || e.key === "Tab") {
          e.preventDefault();
          // Don't let Escape also clear a selection or close a panel behind the menu.
          e.stopPropagation();
          // (Escape in a submenu goes back to its row; Tab leaves the whole menu.)
          if (nested && e.key === "Escape") onClose(true);
          else done();
        } else if (mac && e.key.length === 1 && e.key !== " " && !e.metaKey && !e.ctrlKey && !e.altKey) {
          // Type-to-select (the Mac): the next item starting with what's typed; the same letter again moves on.
          e.preventDefault();
          const now = Date.now();
          typed.current = { text: now - typed.current.at > 700 ? e.key : typed.current.text + e.key, at: now };
          const text = typed.current.text.toLowerCase();
          const same = [...text].every((c) => c === text[0]);
          const needle = same ? text[0]! : text;
          const begin = same || from < 0 ? from + 1 : from;
          for (let k = 0; k < actionable.length; k++) {
            const i = actionable[(begin + k + actionable.length) % actionable.length]!;
            const entry = items[i];
            if (entry && entry !== "separator" && !isHeading(entry) && entry.label.toLowerCase().startsWith(needle)) {
              moveTo(i);
              break;
            }
          }
        }
      }}
    >
      {items.map((item, i) =>
        item === "separator" ? (
          <div key={`sep-${i}`} role="separator" className="ui-menu-sep" />
        ) : isHeading(item) ? (
          // Seen only: the items under it say it in their descriptions (a menu may only hold items, groups and separators).
          <div key={`heading-${i}`} aria-hidden className="ui-caps px-2.5 pb-1 pt-2">
            {item.heading}
          </div>
        ) : (
          <button
            key={`${item.label}-${i}`}
            type="button"
            role={item.checked === undefined ? "menuitem" : item.multi ? "menuitemcheckbox" : "menuitemradio"}
            aria-checked={item.checked}
            aria-haspopup={item.submenu ? "menu" : undefined}
            aria-expanded={item.submenu ? sub?.index === i : undefined}
            aria-controls={item.submenu && sub?.index === i ? `${id}-sub` : undefined}
            // The label names the item; the quieter lines are read as its description.
            aria-label={item.name ?? (item.description || item.detail ? item.label : undefined)}
            aria-description={[headingOver(items, i), item.description, item.detail, item.badge ? `${item.badge} unread` : null, item.dot && !item.badge ? "something new" : null].filter(Boolean).join(" · ") || undefined}
            data-index={i}
            data-row={item.row}
            data-highlighted={mac ? lit === i || undefined : undefined}
            tabIndex={i === active ? 0 : -1}
            disabled={item.disabled}
            onMouseMove={
              mac
                ? () => {
                    if (item.disabled || lit === i) return;
                    setLit(i);
                    setActive(i);
                  }
                : undefined
            }
            onMouseLeave={mac ? () => setLit((l) => (l === i ? null : l)) : undefined}
            onPointerDown={(e) => {
              lastPointer.current = e.pointerType;
            }}
            // (The row with focus is the one the keys act on, however it got there: → opens its submenu.)
            onFocus={() => {
              if (active !== i) setActive(i);
            }}
            onPointerEnter={(e) => {
              // Pointing (a mouse or trackpad, not a finger): a submenu's row opens it, another row closes the one open.
              if (e.pointerType !== "mouse") return;
              clearTimeout(subTimer.current);
              if (item.submenu && !item.disabled) {
                if (subRef.current?.index !== i) subTimer.current = setTimeout(() => openSub(i, false), subRef.current ? SUBMENU_CLOSE_MS : SUBMENU_OPEN_MS);
              } else if (subRef.current) subTimer.current = setTimeout(() => setSub(null), SUBMENU_CLOSE_MS);
            }}
            onClick={(e) => {
              if (item.submenu) {
                // A tap on an open submenu's row closes it again; the keyboard (Return, Space) and a tap put the
                // keyboard in it; a click keeps it open where pointing opened it.
                const touch = lastPointer.current !== "mouse";
                lastPointer.current = "mouse";
                if (touch && subRef.current?.index === i) closeSub(false);
                else openSub(i, e.detail === 0 || touch);
                return;
              }
              // Focus goes back to the menu button first, so a dialog the item opens returns it there when it closes.
              done(true);
              if (item.danger) feel("destructive");
              else if (item.checked !== undefined) feel("choose");
              item.onSelect();
            }}
            // A row with a second line (a workspace and its plan) gets room to breathe.
            className={`ui-menu-item disabled:opacity-40 pointer-coarse:min-h-11 ${item.description ? "!gap-3 py-2" : ""} ${item.indent ? "!pl-8" : ""} ${item.danger ? "!text-danger" : ""}`}
          >
            {/* The checkmark: at the end on the desktop; in the apps, in a column before the words (globals.css); an
                item that asks for it at the end has it there everywhere. */}
            {item.checkAt === "end" || (!checks && item.checked !== undefined) ? (
              <span data-menu-part="check-end" aria-hidden className="order-last flex-none text-heading">
                {item.checked ? <Check size={14} strokeWidth={2.5} /> : null}
              </span>
            ) : checks ? (
              <span data-menu-part="check" aria-hidden className={item.checked ? "order-last flex-none text-heading" : "hidden"}>
                {item.checked ? <Check size={14} strokeWidth={2.5} /> : null}
              </span>
            ) : null}
            {item.icon ? <span data-menu-part="icon" className="text-muted" aria-hidden>{item.icon}</span> : null}
            {item.description ? (
              <span data-menu-part="label" className="min-w-0 flex-1 leading-tight">
                <span className="block truncate">{item.label}</span>
                {item.middle ? (
                  <span data-menu-part="description" className="mt-0.5 flex min-w-0 text-footnote text-muted">{middleCut(item.description)}</span>
                ) : (
                  <span data-menu-part="description" className="mt-0.5 block truncate text-footnote text-muted">{item.description}</span>
                )}
              </span>
            ) : (
              <span data-menu-part="label" className="flex-1">{item.label}</span>
            )}
            {item.detail ? <span data-menu-part="detail" className="flex-none text-footnote text-muted">{item.detail}</span> : null}
            {item.badge ? (
              <span data-menu-part="badge" aria-hidden className="grid h-4 min-w-4 flex-none place-items-center rounded-chip bg-coral px-1 text-caption-2 font-semibold leading-none text-white">
                {item.badge > 99 ? "99+" : item.badge}
              </span>
            ) : item.dot ? (
              <span data-menu-part="badge" aria-hidden className="h-2 w-2 flex-none rounded-tiny bg-coral" />
            ) : null}
            {item.shortcut ? <span data-menu-part="shortcut" className="text-footnote text-faint pointer-coarse:hidden">{keyLabel(item.shortcut)}</span> : null}
            {item.submenu ? (
              <span data-menu-part="chevron" aria-hidden className="flex-none text-muted">
                <ChevronRight size={14} />
              </span>
            ) : null}
          </button>
        ),
      )}
      {(() => {
        // The open submenu, beside its row (its own panel, in the same place in the page as this one).
        const parent = sub ? items[sub.index] : undefined;
        if (!sub || !parent || parent === "separator" || isHeading(parent) || !parent.submenu) return null;
        const at = sub.index;
        return (
          <MenuPanel
            key={`sub-${at}-${sub.n}`}
            id={`${id}-sub`}
            label={parent.label}
            items={parent.submenu}
            host={host}
            anchor={() => rowEl(at)?.getBoundingClientRect() ?? null}
            align="start"
            side="bottom"
            variant={variant}
            tree={treeId}
            level={level + 1}
            focusFirst={sub.focus}
            onClose={(refocus) => closeSub(refocus)}
            onDone={done}
            onPointerIn={() => clearTimeout(subTimer.current)}
          />
        );
      })()}
    </div>,
    host,
  );
}
