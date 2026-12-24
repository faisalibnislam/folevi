// The native UI layer's one door (docs/IOS_POLISH_PLAN.md §4): screens call these, never `window.foleviNative`
// directly. Inside the iPhone and iPad app (and the Android app, where it has the piece) each one is the
// system's own: haptics, action sheets, alerts, the date and colour pickers, the share sheet, the keyboard's
// moves. Everywhere else (the website, the Mac app, an older app) the same call does Folevi's own version, so
// a caller never needs a second path.
//
// Menus stay Folevi's (components/ui/Menu.tsx, in Folevi's fonts, owner's decision D1); only the lifted
// preview of a long press is native (lib/native/lift.ts).

import { inAndroidApp, inIosApp, nativeApp, type Haptic, type NativeAction, type NativeBridge, type NativeKeyboardFrame, type NativeRect } from "@/lib/nativeApp";

export type { NativeKeyboardFrame, NativeRect } from "@/lib/nativeApp";

/** Which native pieces this app has (an older build has fewer; the website none). */
export function hasNative(piece: "actionSheet" | "alert" | "pickDate" | "pickColor" | "share" | "lift" | "keyboard"): boolean {
  const b = nativeApp();
  if (!b) return false;
  switch (piece) {
    case "lift":
      return typeof b.liftArm === "function" && typeof b.lift === "function" && typeof b.liftDrop === "function";
    case "keyboard":
      return typeof b.onKeyboard === "function";
    default:
      return typeof b[piece] === "function";
  }
}

// ---------------------------------------------------------------------------------------------- haptics

/**
 * What just happened, felt in the hand (§2.5). A sheet snapping to a detent is felt by nothing, as on iOS.
 * - "menu": a long press opened a menu
 * - "choose": a choice moved (a segmented control, a radio row, a sort)
 * - "toggle", "check": a switch flipped, a task checked
 * - "threshold": a swipe crossed its full-swipe point
 * - "lift", "land": a drag picked something up, put it down
 * - "refresh": pull to refresh let go past its point
 * - "destructive": something was deleted or moved to the Trash
 * - "failed", "done": something failed, or finished
 */
export type FeelMoment = "menu" | "choose" | "toggle" | "check" | "threshold" | "lift" | "land" | "refresh" | "destructive" | "failed" | "done";

export const FEEL: Record<FeelMoment, Haptic> = {
  menu: "medium",
  choose: "selection",
  toggle: "light",
  check: "light",
  threshold: "rigid",
  lift: "light",
  land: "soft",
  refresh: "medium",
  destructive: "warning",
  failed: "error",
  done: "success",
};

/** Kinds an app built before the native UI layer doesn't know: played as the nearest one it does. */
const OLDER: Partial<Record<Haptic, Haptic>> = { rigid: "medium", soft: "light", selection: "light" };

function play(bridge: NativeBridge, kind: Haptic) {
  // (hapticPrepare arrived with the new kinds: without it, the app is older.)
  bridge.haptic(typeof bridge.hapticPrepare === "function" ? kind : (OLDER[kind] ?? kind));
}

/** Feels `moment` in the iOS and Android apps; nothing elsewhere. */
export function feel(moment: FeelMoment): void {
  const b = nativeApp();
  if (b) play(b, FEEL[moment]);
}

/** Readies the haptic for `moment` (call on touchstart of a control that will fire it), so it plays on time. */
export function prepareFeel(moment: FeelMoment): void {
  nativeApp()?.hapticPrepare?.(FEEL[moment]);
}

// ----------------------------------------------------------------------------------- where on screen

/** An element's or a rectangle's place on screen in the visual viewport's CSS pixels (what the app draws in). */
export function screenRect(of: Element | DOMRect | NativeRect): NativeRect {
  const r: NativeRect = of instanceof Element ? of.getBoundingClientRect() : of;
  const vv = typeof window !== "undefined" ? window.visualViewport : null;
  const ox = vv?.offsetLeft ?? 0;
  const oy = vv?.offsetTop ?? 0;
  // (A DOMRect's x and y are its left and top, also with a negative size.)
  const x = Math.min(r.x, r.x + r.width);
  const y = Math.min(r.y, r.y + r.height);
  return { x: Math.round((x - ox) * 100) / 100, y: Math.round((y - oy) * 100) / 100, width: Math.round(Math.abs(r.width) * 100) / 100, height: Math.round(Math.abs(r.height) * 100) / 100 };
}

const anchorOf = (anchor?: Element | DOMRect | NativeRect | null): NativeRect | undefined => (anchor ? screenRect(anchor) : undefined);

// ------------------------------------------------------------------------- alerts and action sheets

export interface ConfirmOptions {
  title: string;
  message?: string;
  /** The confirming button's words ("Delete", "Sign out"). */
  confirm: string;
  cancel?: string;
  /** Red, and felt as a warning when confirmed. */
  destructive?: boolean;
  /**
   * "alert" (the default): a centred alert. "sheet": an action sheet from the bottom (on iPad a popover from
   * `anchor`), as iOS asks before discarding or deleting from a menu.
   */
  style?: "alert" | "sheet";
  anchor?: Element | DOMRect | NativeRect | null;
}

/** Asks before doing something: true when confirmed. A native alert in the app; Folevi's dialog elsewhere. */
export async function confirmAction(o: ConfirmOptions): Promise<boolean> {
  const b = nativeApp();
  const cancel: NativeAction = { id: "cancel", title: o.cancel ?? "Cancel", style: "cancel" };
  const ok: NativeAction = { id: "confirm", title: o.confirm, style: o.destructive ? "destructive" : "default" };
  let chosen: string | null | undefined;
  if (b && o.style === "sheet" && typeof b.actionSheet === "function") {
    chosen = await b.actionSheet({ title: o.title, message: o.message, actions: [ok, cancel], anchor: anchorOf(o.anchor) }).catch(() => undefined);
  } else if (b && typeof b.alert === "function") {
    chosen = await b.alert({ title: o.title, message: o.message, actions: [cancel, ok] }).then((r) => r?.id ?? null, () => undefined);
  }
  if (chosen === undefined) {
    const { showConfirm } = await import("./fallbacks");
    chosen = (await showConfirm(o)) ? "confirm" : null;
  }
  const yes = chosen === "confirm";
  if (yes && o.destructive) feel("destructive");
  return yes;
}

export interface AskTextOptions {
  title: string;
  message?: string;
  /** What the field starts with (a rename: the current name, all selected). */
  value?: string;
  placeholder?: string;
  /** The field's label, for the dialog version and screen readers. Defaults to the placeholder or the title. */
  label?: string;
  confirm?: string;
  cancel?: string;
  capitalize?: "none" | "words" | "sentences";
  /** Longest text accepted (the dialog's field enforces it; the alert's is trimmed to it). */
  maxLength?: number;
}

/** One line of text (a rename, a new name): the trimmed text, or null when cancelled or left empty. */
export async function askText(o: AskTextOptions): Promise<string | null> {
  const b = nativeApp();
  const max = o.maxLength ?? 80;
  if (b && typeof b.alert === "function") {
    const r = await b
      .alert({
        title: o.title,
        message: o.message,
        actions: [
          { id: "cancel", title: o.cancel ?? "Cancel", style: "cancel" },
          { id: "confirm", title: o.confirm ?? "Save" },
        ],
        field: { value: o.value ?? "", placeholder: o.placeholder ?? "", capitalize: o.capitalize ?? "sentences" },
      })
      .catch(() => undefined);
    if (r !== undefined) {
      const text = r?.id === "confirm" ? (r.text ?? "").trim().slice(0, max) : "";
      return text || null;
    }
  }
  const { showAskText } = await import("./fallbacks");
  return showAskText({ ...o, maxLength: max });
}

export interface ChoiceAction {
  id: string;
  title: string;
  destructive?: boolean;
}

/**
 * A short list of things to do with something (an action sheet): the chosen id, or null when dismissed.
 * For a menu of a thing's options use the web Menu; this is for a question with a few answers.
 */
export async function chooseAction(o: { title?: string; message?: string; actions: ChoiceAction[]; cancel?: string; anchor?: Element | DOMRect | NativeRect | null }): Promise<string | null> {
  const b = nativeApp();
  if (b && typeof b.actionSheet === "function") {
    const actions: NativeAction[] = [...o.actions.map((a) => ({ id: a.id, title: a.title, style: a.destructive ? ("destructive" as const) : ("default" as const) })), { id: "\u0000cancel", title: o.cancel ?? "Cancel", style: "cancel" }];
    const r = await b.actionSheet({ title: o.title, message: o.message, actions, anchor: anchorOf(o.anchor) }).catch(() => undefined);
    if (r !== undefined) {
      const picked = r && r !== "\u0000cancel" ? r : null;
      if (picked && o.actions.find((a) => a.id === picked)?.destructive) feel("destructive");
      return picked;
    }
  }
  const { showChoice } = await import("./fallbacks");
  const picked = await showChoice(o);
  if (picked && o.actions.find((a) => a.id === picked)?.destructive) feel("destructive");
  return picked;
}

// ---------------------------------------------------------------------------------------------- pickers

export type PickDateMode = "date" | "time" | "dateAndTime";

export interface PickDateOptions {
  /** YYYY-MM-DD ("date"), HH:MM ("time") or YYYY-MM-DDTHH:MM ("dateAndTime"), local time. */
  value?: string | null;
  mode: PickDateMode;
  min?: string;
  max?: string;
  title?: string;
  /** Offers "Clear" (resolves { value: null }). */
  clearable?: boolean;
}

const DATE_SHAPE: Record<PickDateMode, RegExp> = {
  date: /^\d{4}-\d{2}-\d{2}$/,
  time: /^\d{2}:\d{2}$/,
  dateAndTime: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
};

/** Whether `value` is the shape `mode` uses. */
export const isPickedValue = (mode: PickDateMode, value: unknown): value is string => typeof value === "string" && DATE_SHAPE[mode].test(value);

/**
 * A date, a time or both: the system's picker in a sheet in the app, Folevi's calendar and time list in a
 * dialog elsewhere. Resolves { value } (null: cleared) or null when dismissed.
 */
export async function pickDate(o: PickDateOptions): Promise<{ value: string | null } | null> {
  const b = nativeApp();
  if (b && typeof b.pickDate === "function") {
    const r = await b.pickDate({ value: o.value ?? null, mode: o.mode, min: o.min, max: o.max, title: o.title, clearable: !!o.clearable }).catch(() => undefined);
    if (r !== undefined) {
      if (!r) return null;
      if (r.value === null) return o.clearable ? { value: null } : null;
      return isPickedValue(o.mode, r.value) ? { value: r.value } : null;
    }
  }
  const { showPickDate } = await import("./fallbacks");
  return showPickDate(o);
}

/**
 * A custom colour from the system's colour picker: "#rrggbb", or null when closed. Only in the app
 * (`hasNative("pickColor")`); elsewhere it resolves null and the caller keeps its own swatches.
 */
export async function pickColor(o: { value?: string; title?: string } = {}): Promise<string | null> {
  const b = nativeApp();
  if (!b || typeof b.pickColor !== "function") return null;
  const r = await b.pickColor(o).catch(() => null);
  return typeof r === "string" && /^#[0-9a-f]{6}$/i.test(r) ? r.toLowerCase() : null;
}

/**
 * The share sheet: the app's own (from `anchor` on iPad), else the browser's, else the link is copied.
 * Resolves "shared", "copied" or "cancelled".
 */
export async function shareContent(o: { title?: string; text?: string; url?: string; anchor?: Element | DOMRect | NativeRect | null }): Promise<"shared" | "copied" | "cancelled"> {
  const b = nativeApp();
  const data = { title: o.title, text: o.text, url: o.url };
  if (b && typeof b.share === "function") {
    const r = await b.share({ ...data, anchor: anchorOf(o.anchor) }).catch(() => undefined);
    if (r !== undefined) return r ? "shared" : "cancelled";
  }
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share(data);
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
    }
  }
  const text = o.url ?? o.text ?? o.title ?? "";
  if (text && typeof navigator !== "undefined" && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return "copied";
    } catch {
      /* no clipboard either */
    }
  }
  return "cancelled";
}

// ---------------------------------------------------------------------------------------------- keyboard

/**
 * iOS's keyboard curve as CSS (UIKit's curve 7, a spring with no overshoot, close to this over its 250 ms):
 * a bar that moves with the keyboard uses it with the frame's `duration`, so both land in the same frame.
 */
export const KEYBOARD_EASE = "cubic-bezier(0.19, 0.9, 0.24, 1)";

/** The CSS transition for something that moves with the keyboard to `frame`. */
export function keyboardTransition(frame: NativeKeyboardFrame, property = "transform"): string {
  if (frame.duration <= 0) return "none";
  return `${property} ${Math.round(frame.duration)}ms ${frame.curve === "linear" ? "linear" : KEYBOARD_EASE}`;
}

let appKeyboard = 0;
if (typeof window !== "undefined") {
  window.addEventListener("keyboardWillShow", (e) => (appKeyboard = Number((e as Event & { keyboardHeight?: number }).keyboardHeight) || 0));
  window.addEventListener("keyboardWillHide", () => (appKeyboard = 0));
}

/** Whether the app has its on-screen keyboard up, with its own bar of writing tools on it (an iPad with a hardware keyboard: no). */
export const appKeyboardUp = (): boolean => appKeyboard > 120;

/** The keyboard's height from what the browser shows (no app): the part of the window the visual viewport lost. */
function viewportKeyboard(): number {
  const vv = window.visualViewport;
  if (!vv) return 0;
  const covered = window.innerHeight - vv.height - vv.offsetTop;
  return covered > 40 ? Math.round(covered) : 0;
}

/**
 * Every move of the keyboard. In the app: its frame, duration and curve before it moves (and each frame while a
 * finger drags it down). Elsewhere: Capacitor's keyboard events or the visual viewport, without a duration.
 * Returns the function that stops.
 */
export function onKeyboardFrame(listener: (frame: NativeKeyboardFrame) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const b = nativeApp();
  if (b && typeof b.onKeyboard === "function") return b.onKeyboard(listener);
  let last = -1;
  const report = (height: number, duration = 0) => {
    if (height === last) return;
    last = height;
    listener({ height, duration, curve: duration ? "keyboard" : "linear", visible: height > 0 });
  };
  // Capacitor's Keyboard plugin (the Android app, an older iOS app): heights before the move.
  const willShow = (e: Event) => report(Math.round(Number((e as Event & { keyboardHeight?: number }).keyboardHeight) || viewportKeyboard()), 250);
  const willHide = () => report(0, 250);
  window.addEventListener("keyboardWillShow", willShow);
  window.addEventListener("keyboardWillHide", willHide);
  // The Android app shrinks its web view by the keyboard's height, so the visual viewport soon says nothing covers
  // the page: read there, the keyboard would seem gone and a sheet riding it would drop behind it. The plugin's
  // events alone say where it is.
  const viewport = inAndroidApp() ? null : window.visualViewport;
  const fromViewport = () => report(viewportKeyboard());
  viewport?.addEventListener("resize", fromViewport);
  // (Safari also slides the page up under its address bar for the keyboard, which changes how much is covered.)
  viewport?.addEventListener("scroll", fromViewport);
  return () => {
    window.removeEventListener("keyboardWillShow", willShow);
    window.removeEventListener("keyboardWillHide", willHide);
    viewport?.removeEventListener("resize", fromViewport);
    viewport?.removeEventListener("scroll", fromViewport);
  };
}

/** Lets a drag down in a view that scrolls take the keyboard away with the finger (the note editor), or not. */
/**
 * Takes the keyboard away from `field` (a sheet closing while its field has the focus). In the iPhone app the web
 * view first gets its full height back while the keyboard still covers the bottom, so the page is laid out and
 * drawn there before the keyboard uncovers it (else that part showed blank for a moment); the focus goes a beat
 * later. Elsewhere the focus simply goes now.
 */
export function letKeyboardGo(field: HTMLElement): void {
  const leave = nativeApp()?.keyboardWillLeave;
  if (typeof leave !== "function") return field.blur();
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    window.removeEventListener("resize", onResize);
    if (document.activeElement === field) field.blur();
  };
  // Once the page has been laid out at its full height and drawn (the resize, then two frames), or at the latest
  // after 300 ms: the keyboard then uncovers a page that's already there.
  const onResize = () => requestAnimationFrame(() => requestAnimationFrame(go));
  window.addEventListener("resize", onResize, { once: true });
  const before = window.innerHeight;
  void leave()
    .then(() => {
      // Already at full height (no resize coming): go now.
      if (window.innerHeight === before) window.setTimeout(() => window.innerHeight === before && go(), 60);
    })
    .catch(go);
  window.setTimeout(go, 300);
}

/** Input types that never bring up the on-screen keyboard. */
const NOT_TYPED = new Set(["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"]);

/** Whether `el` brings up the on-screen keyboard when it has the focus (a text input, a text area, editable text). */
export function isTextField(el: Element | null | undefined): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !NOT_TYPED.has(el.type));
}

/** The text field inside `container` that has the focus (and so the on-screen keyboard), if any. */
export function focusedFieldIn(container: Element | null | undefined): HTMLElement | null {
  if (typeof document === "undefined" || !container) return null;
  const a = document.activeElement;
  return a && container.contains(a) && isTextField(a) ? a : null;
}

/**
 * Closing something while a text field in it has the keyboard: lets the keyboard go (letKeyboardGo) and runs
 * `then` once the field has lost the focus, at the latest after 350 ms, so what closes is still there while the
 * keyboard leaves. With no field typing in it, or outside the app (the focus goes at once there), `then` runs now.
 */
export function afterKeyboardGoes(container: Element | null | undefined, then: () => void): void {
  const field = focusedFieldIn(container);
  if (!field) return then();
  letKeyboardGo(field);
  if (document.activeElement !== field) return then();
  let done = false;
  let timer = 0;
  const finish = () => {
    if (done) return;
    done = true;
    field.removeEventListener("blur", finish);
    window.clearTimeout(timer);
    then();
  };
  field.addEventListener("blur", finish);
  timer = window.setTimeout(finish, 350);
}

/**
 * Something placed above the bottom of the page with `var(--kb-ride, 0px)` in its `bottom` (the note's floating bar,
 * its tools over the note), kept above the on-screen keyboard in the iOS and Android apps and moving with it. The
 * iOS app shrinks the web view only after the keyboard has come up, and grows it back as the keyboard starts
 * leaving (the Android app shrinks it as the keyboard sets off), so `--kb-ride` holds the part of the keyboard the
 * web view doesn't account for yet, changed on the keyboard's own duration and curve. `stretch`: it's held at its top too, so its bottom edge moves (a transition on `bottom`) instead of the
 * whole of it (a transform). `onMove` runs once each move has landed. Elsewhere it does nothing (`--kb-inset`, set
 * by useKeyboardInset, lifts it there). Returns the function that stops.
 */
export function rideKeyboard(el: HTMLElement, { stretch = false, onMove }: { stretch?: boolean; onMove?: () => void } = {}): () => void {
  if (typeof window === "undefined" || !(inIosApp() || inAndroidApp())) return () => undefined;
  let screenH = window.innerHeight;
  let keyboard = 0;
  let anim: Animation | null = null;
  let timer = 0;
  // The lift is worked out by the stylesheet, from the keyboard's height and the screen's, less what the web view
  // has already shrunk by (100dvh follows the web view in the same layout pass): all of the keyboard while the
  // web view still fills the screen, nothing once it has shrunk, and never a frame out of place in between.
  const LIFT = "max(0px, calc(var(--kb-k) - (var(--kb-screen) - 100dvh)))";
  const place = (ms: number, curve: string) => {
    const moving = ms > 0 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const easing = curve === "linear" ? "linear" : KEYBOARD_EASE;
    anim?.cancel();
    anim = null;
    window.clearTimeout(timer);
    const before = el.getBoundingClientRect().bottom;
    if (stretch) el.style.transition = moving ? `bottom ${Math.round(ms)}ms ${easing}` : "";
    if (keyboard) {
      el.style.setProperty("--kb-k", `${keyboard}px`);
      el.style.setProperty("--kb-screen", `${screenH}px`);
      el.style.setProperty("--kb-ride", LIFT);
    } else {
      el.style.removeProperty("--kb-k");
      el.style.removeProperty("--kb-screen");
      el.style.removeProperty("--kb-ride");
    }
    if (!moving) return onMove?.();
    if (stretch) {
      // (The transition only for the keyboard's own move: the web view's resize after it must not animate.)
      timer = window.setTimeout(() => {
        el.style.transition = "";
        onMove?.();
      }, ms);
      return;
    }
    const shift = before - el.getBoundingClientRect().bottom;
    if (Math.abs(shift) <= 0.5) return onMove?.();
    anim = el.animate([{ transform: `translateY(${shift}px)` }, { transform: "none" }], { duration: ms, easing });
    anim.onfinish = () => onMove?.();
  };
  const off = onKeyboardFrame((f) => {
    const next = f.visible ? Math.round(f.height) : 0;
    if (next === keyboard) return;
    keyboard = next;
    place(f.duration, f.curve);
  });
  const onResize = () => {
    // The screen's own height, taken while no keyboard is up (a turn, a window resized).
    if (!keyboard) screenH = window.innerHeight;
    onMove?.();
  };
  window.addEventListener("resize", onResize);
  return () => {
    off();
    window.removeEventListener("resize", onResize);
    window.clearTimeout(timer);
    anim?.cancel();
    el.style.removeProperty("--kb-k");
    el.style.removeProperty("--kb-screen");
    el.style.removeProperty("--kb-ride");
    if (stretch) el.style.transition = "";
  };
}

// ---------------------------------------------------------------------------------------------- popovers

/** How long a menu or popover takes to open and to leave. */
export const POP_MS = 150;

/** How a menu or popover opens, everywhere (globals.css folio-rise; Reduce Motion makes it a fade there). */
export const POP_IN = "animate-[folio-rise_150ms_var(--ease-folio)]";

/**
 * A popover or panel leaving: it fades out over POP_MS, shrinking a touch (Reduce Motion: the fade alone), as a
 * menu does (Menu.tsx). `done` runs after, once no field in it has the focus any more (at the latest 350 ms after
 * the fade), so a keyboard let go from it (afterKeyboardGoes) leaves before it goes; it's left faded until then.
 * Returns the function that stops (and puts it back).
 */
export function popOut(el: HTMLElement, done: () => void): () => void {
  let stopped = false;
  let timer = 0;
  let field: HTMLElement | null = null;
  const finish = () => {
    window.clearTimeout(timer);
    field?.removeEventListener("blur", finish);
    if (!stopped) done();
  };
  const faded = () => {
    field = focusedFieldIn(el);
    if (!field) return finish();
    field.addEventListener("blur", finish, { once: true });
    timer = window.setTimeout(finish, 350);
  };
  el.style.pointerEvents = "none";
  const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const anim =
    typeof el.animate === "function"
      ? el.animate(reduce ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(0.96)" }], {
          duration: POP_MS,
          easing: reduce ? "linear" : "ease-out",
          fill: "forwards",
        })
      : null;
  if (anim) anim.onfinish = faded;
  else faded();
  return () => {
    stopped = true;
    window.clearTimeout(timer);
    field?.removeEventListener("blur", finish);
    anim?.cancel();
    el.style.pointerEvents = "";
  };
}

export function setKeyboardInteractiveDismiss(on: boolean): void {
  nativeApp()?.keyboard?.({ interactiveDismiss: on });
}
