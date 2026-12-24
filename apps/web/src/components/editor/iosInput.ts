// Text the iPhone and iPad put in and take out without a key press the editor hears (docs/audit/EDITOR-AUDIT.md, E1 to E12).
//
// ProseMirror runs its Return and Backspace handlers on key presses. Dictation ("new line"), some keyboards and a held
// Delete change the page without one, and ProseMirror then reads the change back out of the page. In a line with a box,
// an arrow or a button of its own (a to-do, a toggle, a callout, code) it can't be read back whole, and the words after
// the caret were lost. `beforeinput` says what is about to happen, so the handlers run then instead.
import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection, Plugin, PluginKey, Selection, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { closeHistory } from "@tiptap/pm/history";

/** What ProseMirror keeps of the last keys (prosemirror-view input.ts; not in its types). */
interface ViewInput {
  lastIOSEnter: number;
  lastIOSEnterFallbackTimeout: ReturnType<typeof setTimeout> | number;
}
const inputOf = (view: EditorView) => (view as unknown as { input: ViewInput }).input;

/** The iPhone and iPad's engine, as ProseMirror tells it (an iPad says it's a Mac; only its touch screen gives it away). */
export function iosEngine(nav: { userAgent: string; maxTouchPoints?: number; vendor?: string } | undefined = typeof navigator === "undefined" ? undefined : navigator): boolean {
  if (!nav || !/AppleWebKit/.test(nav.userAgent) || /Chrome|Android/.test(nav.userAgent)) return false;
  return /Mobile\/\w+/.test(nav.userAgent) || (nav.maxTouchPoints ?? 0) > 2;
}

/** ProseMirror waits this long for the page to change after Return was pressed (its `lastIOSEnter`). */
const RETURN_WINDOW = 225;

/** Runs the editor's own handlers for a key; whether one took it. */
export function runKey(view: EditorView, key: "Enter" | "Backspace", shiftKey = false): boolean {
  const event = new KeyboardEvent("keydown", { key, shiftKey, keyCode: key === "Enter" ? 13 : 8, bubbles: true, cancelable: true } as KeyboardEventInit);
  return Boolean(view.someProp("handleKeyDown", (f) => f(view, event)));
}

/** ProseMirror stops waiting for the page to answer a Return this has already handled. */
function returnHandled(view: EditorView) {
  const input = inputOf(view);
  input.lastIOSEnter = 0;
  clearTimeout(input.lastIOSEnterFallbackTimeout);
}

/** Types `text` as the keyboard would, its line breaks as Return. */
function typeLines(view: EditorView, text: string) {
  text.split(/\r\n|\r|\n/).forEach((line, i) => {
    if (i && !runKey(view, "Enter")) view.dispatch(view.state.tr.insertText("\n"));
    if (!line) return;
    const { from, to } = view.state.selection;
    const insert = () => view.state.tr.insertText(line, from, to);
    if (!view.someProp("handleTextInput", (f) => f(view, from, to, line, insert))) view.dispatch(insert());
  });
}

/** Words and spaces that came in one go, typed one after another. False when there is nothing to take apart. */
export function typeInPieces(view: EditorView, text: string): boolean {
  if (text.length < 2 || text.length > 200 || !/^\s|\s$/.test(text) || !/\S/.test(text)) return false;
  for (const piece of text.match(/\s|\S+/g) ?? []) {
    const { from, to } = view.state.selection;
    const insert = () => view.state.tr.insertText(piece, from, to);
    if (!view.someProp("handleTextInput", (f) => f(view, from, to, piece, insert))) view.dispatch(insert().scrollIntoView());
  }
  return true;
}

/** `beforeinput` before the page changes. True: handled here, the page is left alone. */
export function beforeIosInput(view: EditorView, event: Pick<InputEvent, "inputType" | "data" | "preventDefault">): boolean {
  if (!view.editable || view.composing) return false;
  const take = () => {
    returnHandled(view);
    event.preventDefault();
    return true;
  };
  const { inputType, data } = event;
  // Text with line breaks in it, in one go. (Typed letters and corrections have none.)
  if (inputType === "insertText" && data && /[\r\n]/.test(data)) {
    typeLines(view, data);
    return take();
  }
  if (inputType === "insertParagraph" || inputType === "insertLineBreak") {
    const { $from, $to } = view.state.selection;
    const inCode = Boolean($from.parent.type.spec.code) && $from.sameParent($to);
    // Shift-Return on an iPad's keyboard: ProseMirror hears a plain Return there, and split the line.
    if (inputType === "insertLineBreak" && !inCode) return runKey(view, "Enter", true) ? take() : false;
    // After a key press ProseMirror runs the handlers itself, once the page has changed. In code that is one Return too
    // late: the line break is already in the text, and a blank line could not be left in it.
    if (!inCode && inputOf(view).lastIOSEnter > Date.now() - RETURN_WINDOW) return false;
    if (runKey(view, "Enter")) return take();
    if (!inCode) return false;
    view.dispatch(view.state.tr.insertText("\n").scrollIntoView());
    return take();
  }
  if (/^delete(Content|Word|SoftLine|HardLine)Backward$/.test(inputType)) {
    const { selection } = view.state;
    // (At the start of a line. Within one the page's own change is read back as it is.)
    if (!selection.empty || !(selection instanceof TextSelection) || selection.$from.parentOffset > 0) return false;
    return runKey(view, "Backspace") ? take() : false;
  }
  return false;
}

/** The nearer end of the word at `offset` in a line's text, where iOS puts the caret for a tap. */
export function wordEdge(text: string, offset: number): number {
  const word = /[\p{L}\p{M}\p{N}\p{Pc}’']/u;
  let start = offset;
  let end = offset;
  while (start > 0 && word.test(text[start - 1]!)) start--;
  while (end < text.length && word.test(text[end]!)) end++;
  return offset - start < end - offset ? start : end;
}

/** Where a tap on text should put the caret: the nearer end of the word under the finger, or null beside the text. */
export function tappedWord(view: EditorView, tap: { clientX: number; clientY: number }): number | null {
  const at = view.posAtCoords({ left: tap.clientX, top: tap.clientY });
  const on = (pos: number) => {
    const line = view.coordsAtPos(pos);
    return tap.clientY >= line.top - 4 && tap.clientY <= line.bottom + 4;
  };
  if (!at || at.inside < 0 || !on(at.pos)) return null;
  const $at = view.state.doc.resolve(at.pos);
  if (!$at.parent.isTextblock) return null;
  const edge = $at.start() + wordEdge($at.parent.textBetween(0, $at.parent.content.size, undefined, "\ufffc"), $at.parentOffset);
  return on(edge) ? edge : at.pos;
}

/**
 * After a tap, the caret on the line that was tapped. iOS 27 can put it at the start of the next line when the tap is by
 * the end of a word (in any editable text, not only here), and what was typed or formatted next went to that line. A
 * caret anywhere on the tapped line is iOS's own choice and stays. True when it was moved.
 */
export function caretToTappedLine(view: EditorView, word: number): boolean {
  const { selection, doc } = view.state;
  if (!(selection instanceof TextSelection) || !selection.empty || word > doc.content.size) return false;
  const caret = view.coordsAtPos(selection.head);
  const line = view.coordsAtPos(word);
  if (Math.abs(caret.top - line.top) < (line.bottom - line.top) / 2) return false;
  view.dispatch(view.state.tr.setSelection(TextSelection.create(doc, word)));
  return true;
}

/** How long after a tap iOS may still be placing the caret (the first tap in a note also brings the keyboard up). */
const TAP_SETTLES = 600;

/** The note's text from its first letter to its last, or null when it has none. */
export function wholeText(doc: PMNode): TextSelection | null {
  const from = Selection.atStart(doc);
  const to = Selection.atEnd(doc);
  const first = from instanceof TextSelection ? from : TextSelection.findFrom(doc.resolve(0), 1, true);
  const last = to instanceof TextSelection ? to : TextSelection.findFrom(doc.resolve(doc.content.size), -1, true);
  return first && last && last.to > first.from ? TextSelection.create(doc, first.from, last.to) : null;
}

export const IosInput = Extension.create({
  name: "iosInput",
  // Under every other handler of typed text (shortcuts, menus), over the editor's own way of putting it in.
  priority: 10,
  addProseMirrorPlugins() {
    let touching = false;
    const touch = (on: boolean) => () => {
      touching = on;
      if (on) tapped = null;
      return false;
    };
    // The word last tapped, while iOS may still put the caret somewhere for it.
    let tapped: { word: number; at: number } | null = null;
    return [
      new Plugin({
        key: new PluginKey("iosInput"),
        view: (view) => {
          if (!iosEngine()) return {};
          // iOS's Select All does nothing where the note starts or ends with something that isn't text (a to-do's box, a
          // bullet, a picture): WebKit draws the selection together to a caret. All of the note is selected here instead.
          // From the first letter to the last, not as "everything" (AllSelection): that puts the page's own selection at
          // the note's edges again, and Delete then emptied a note that showed nothing selected.
          const doc = view.dom.ownerDocument;
          const selectAll = (event: Event) => {
            if (event.target !== view.dom || touching) return;
            const all = wholeText(view.state.doc);
            if (!all) return;
            event.preventDefault();
            if (!view.state.selection.eq(all)) view.dispatch(view.state.tr.setSelection(all));
          };
          doc.addEventListener("selectstart", selectAll);
          return {
            // The caret placed after the tap was heard (iOS sends the click first when the tap also brings the keyboard).
            update: (now, before) => {
              if (!tapped || now.state.selection.eq(before.selection)) return;
              if (!now.state.doc.eq(before.doc) || Date.now() - tapped.at > TAP_SETTLES) return void (tapped = null);
              const { word } = tapped;
              queueMicrotask(() => tapped && !now.isDestroyed && caretToTappedLine(now, word));
            },
            destroy: () => doc.removeEventListener("selectstart", selectAll),
          };
        },
        props: {
          handleDOMEvents: {
            beforeinput: (view, event) => iosEngine() && beforeIosInput(view, event as InputEvent),
            touchstart: touch(true),
            touchend: touch(false),
            touchcancel: touch(false),
            mousedown: touch(true),
            mouseup: touch(false),
            // (Often iOS has put the caret by the time it sends the click.)
            click: (view, event) => {
              if (!iosEngine() || !event.isTrusted || !(event.target as HTMLElement).isContentEditable) return false;
              const word = tappedWord(view, event);
              tapped = word === null ? null : { word, at: Date.now() };
              if (word !== null) caretToTappedLine(view, word);
              return false;
            },
            keydown: () => {
              tapped = null;
              return false;
            },
          },
          // Return over text selected across lines: ProseMirror stops the page's own change and waits 200 ms, and a letter
          // typed meanwhile took the Return away.
          handleKeyPress: (view, event) => {
            const { selection } = view.state;
            if (!iosEngine() || event.charCode !== 13 || selection instanceof NodeSelection || selection.$from.sameParent(selection.$to)) return false;
            if (!runKey(view, "Enter")) return false;
            returnHandled(view);
            return true;
          },
          // A word put in over another (autocorrect, a suggestion, a selection typed over): its own undo step, so Undo gives
          // back the word as typed, not the whole line. Over linked words it stays linked.
          // Swipe typing and the keyboard's suggestions put a word and its space in together (" Milk", "example.com "):
          // piece by piece, so what a typed space does ("- " a bullet, an address a link) still happens.
          handleTextInput: (view, from, to, text, insert) => {
            if (view.composing) return false;
            if (from === to) return iosEngine() && typeInPieces(view, text);
            const { state } = view;
            const $from = state.doc.resolve(from);
            const link = state.schema.marks.link;
            const linked = link && $from.sameParent(state.doc.resolve(to)) ? link.isInSet(state.doc.resolve(Math.min(from + 1, to)).marks()) : null;
            let whole = Boolean(linked);
            if (linked) state.doc.nodesBetween(from, to, (n) => void (n.isText && !linked.isInSet(n.marks) && (whole = false)));
            const tr = insert();
            if (linked && whole) tr.addMark(from, from + text.length, linked);
            view.dispatch(closeHistory(tr));
            return true;
          },
        },
      }),
    ];
  },
});
