// The phone layout in a phone's browser, fitted to what shows above the on-screen keyboard.
//
// Safari doesn't make the page shorter for its keyboard: it covers the foot of the page and slides the rest up
// under the address bar to show the caret. A layout pinned to the page's edges then loses its top bar, and the bar
// of writing tools lands behind the keyboard or in the middle of the text. Here the layout is pinned to the visual
// viewport instead (the part of the page that shows), so its bars, its scrolling and the line being written all
// stay in sight. The rule is in globals.css (`[data-phone-frame]` under `data-kb-fit`).
//
// Where the browser makes the page shorter itself (`interactive-widget=resizes-content` in app/(app)/layout.tsx:
// Chrome on Android, newer Safaris), nothing is covered and this does nothing. The apps have their own (bars.ts).
import { nativeApp } from "@/lib/nativeApp";
import { touchPrimary } from "@/lib/platform";

/** Less than this isn't a keyboard: the address bar moving, or iOS's bar for a hardware keyboard. */
const KEYBOARD_MIN = 120;

export interface VisibleFrame {
  top: number;
  height: number;
}

/** What shows of the page while the keyboard covers part of it, or null (no keyboard, or the page is zoomed). */
export function visibleFrame(pageHeight: number, vv: { height: number; offsetTop: number; scale: number }): VisibleFrame | null {
  if (Math.abs(vv.scale - 1) > 0.01) return null;
  if (pageHeight - vv.height < KEYBOARD_MIN) return null;
  return { top: Math.max(0, Math.round(vv.offsetTop)), height: Math.round(vv.height) };
}

/** Whether the phone layout follows the visible part of the page here: a touch browser, not one of the apps. */
export const fitsVisibleFrame = (): boolean => typeof window !== "undefined" && Boolean(window.visualViewport) && !nativeApp() && touchPrimary();

/** Keeps `data-kb-fit`, `--vv-top` and `--vv-height` on <html> while the keyboard is up. Returns what stops it. */
export function followVisibleFrame(): () => void {
  const vv = typeof window === "undefined" ? null : window.visualViewport;
  if (!vv || !fitsVisibleFrame()) return () => undefined;
  const root = document.documentElement;
  const clear = () => {
    root.removeAttribute("data-kb-fit");
    root.style.removeProperty("--vv-top");
    root.style.removeProperty("--vv-height");
  };
  const update = () => {
    const frame = visibleFrame(window.innerHeight, vv);
    if (!frame) {
      const was = root.hasAttribute("data-kb-fit");
      clear();
      // iOS 26 can leave the page slid up by a few points once the keyboard has gone.
      if (was && vv.scale <= 1.01) window.scrollTo(0, 0);
      return;
    }
    root.style.setProperty("--vv-top", `${frame.top}px`);
    root.style.setProperty("--vv-height", `${frame.height}px`);
    root.setAttribute("data-kb-fit", "");
  };
  update();
  vv.addEventListener("resize", update);
  vv.addEventListener("scroll", update);
  window.addEventListener("resize", update);
  return () => {
    vv.removeEventListener("resize", update);
    vv.removeEventListener("scroll", update);
    window.removeEventListener("resize", update);
    clear();
  };
}
