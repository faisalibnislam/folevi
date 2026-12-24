// @vitest-environment jsdom
// Text the iPhone and iPad put in or take out without a key press (components/editor/iosInput.ts): dictation's new
// lines, a held Delete, Select All, corrections. Before December 2026 the words after the caret were lost in a to-do,
// a toggle and a callout. (The same was run in Safari's engine; here the handlers are pinned.)
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { UndoRedo } from "@tiptap/extensions";
import { TextSelection } from "@tiptap/pm/state";
import { ALL_MARKS, ALL_NODES } from "@/components/editor/extensions";
import { BlockIdentity, BlockKeymap, MarkdownShortcuts, undoStep } from "@/components/editor/plugins";
import { IosInput, beforeIosInput, caretToTappedLine, iosEngine, tappedWord, wordEdge } from "@/components/editor/iosInput";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const was = { userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints };
const be = (as: { userAgent: string; maxTouchPoints: number }) => {
  for (const [k, v] of Object.entries(as)) Object.defineProperty(navigator, k, { value: v, configurable: true });
};
beforeAll(() => be({ userAgent: IPHONE, maxTouchPoints: 5 }));
afterAll(() => be(was));

let n = 0;
const line = (type: string, text = "", marks?: JSONContent["marks"]): JSONContent => ({ type, attrs: { id: `I${++n}`, depth: 0 }, content: text ? [{ type: "text", text, ...(marks ? { marks } : {}) }] : [] });
// Closed after each test: an open editor's timer can fire once the page is gone, which fails the whole run.
const open: Editor[] = [];
afterEach(() => open.splice(0).forEach((e) => e.destroy()));
function make(content: JSONContent[]) {
  const element = document.createElement("div");
  document.body.append(element);
  const e = new Editor({ element, extensions: [...ALL_NODES, ...ALL_MARKS, UndoRedo, BlockIdentity, BlockKeymap, MarkdownShortcuts, IosInput], content: { type: "doc", content } });
  open.push(e);
  return e;
}
const shape = (e: Editor) => {
  const out: string[] = [];
  e.state.doc.forEach((b) => out.push(`${b.type.name}:${b.textContent}`));
  return out;
};
const caret = (e: Editor, block: number, offset: number) => {
  let pos = 1 + offset;
  for (let i = 0; i < block; i++) pos += e.state.doc.child(i).nodeSize;
  e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, pos)));
};
function before(e: Editor, inputType: string, data: string | null = null) {
  let prevented = false;
  const handled = beforeIosInput(e.view, { inputType, data, preventDefault: () => (prevented = true) });
  expect(prevented).toBe(handled);
  return handled;
}
/** A correction as ProseMirror hands it on: `text` over the last `count` letters before the caret. */
function correct(e: Editor, count: number, text: string) {
  const to = e.state.selection.from;
  const from = to - count;
  const insert = () => e.state.tr.insertText(text, from, to);
  if (!e.view.someProp("handleTextInput", (f) => f(e.view, from, to, text, insert))) e.view.dispatch(insert());
}

describe("a new line without a key press", () => {
  test.each([["todo", "todo:milk"], ["toggle", "paragraph:milk"], ["callout", "paragraph:milk"], ["paragraph", "paragraph:milk"]])("%s keeps the words after the caret", (type, after) => {
    const e = make([line(type, "Buy milk")]);
    caret(e, 0, 4);
    expect(before(e, "insertParagraph")).toBe(true);
    expect(shape(e)).toEqual([`${type}:Buy `, after]);
  });

  test("text and a new line at once", () => {
    const e = make([line("todo", "Buy milk")]);
    caret(e, 0, 4);
    expect(before(e, "insertText", "eggs\nbread ")).toBe(true);
    expect(shape(e)).toEqual(["todo:Buy eggs", "todo:bread milk"]);
  });

  test("after a key press ProseMirror does it, except in code", () => {
    const e = make([line("todo", "Buy milk"), line("codeBlock", "ab")]);
    const input = (e.view as unknown as { input: { lastIOSEnter: number } }).input;
    caret(e, 0, 4);
    input.lastIOSEnter = Date.now();
    expect(before(e, "insertParagraph")).toBe(false);
    // Two Returns leave a blank line in code; the third leaves the block.
    caret(e, 1, 2);
    for (const expected of [["codeBlock:ab\n"], ["codeBlock:ab\n\n"], ["codeBlock:ab", "paragraph:"]]) {
      input.lastIOSEnter = Date.now();
      expect(before(e, "insertParagraph")).toBe(true);
      expect(input.lastIOSEnter).toBe(0);
      expect(shape(e).slice(1)).toEqual(expected);
    }
  });

  test("Shift-Return is a line break in the line", () => {
    const e = make([line("todo", "ab")]);
    caret(e, 0, 1);
    expect(before(e, "insertLineBreak")).toBe(true);
    expect(e.state.doc.childCount).toBe(1);
    expect(e.state.doc.child(0).child(1).type.name).toBe("hardBreak");
  });
});

describe("a word and its space in one go (swipe typing)", () => {
  const swipe = (e: Editor, text: string) => {
    const { from, to } = e.state.selection;
    const insert = () => e.state.tr.insertText(text, from, to);
    if (!e.view.someProp("handleTextInput", (f) => f(e.view, from, to, text, insert))) e.view.dispatch(insert());
  };
  test("the space still makes the shortcut", () => {
    const e = make([line("paragraph", "-")]);
    caret(e, 0, 1);
    swipe(e, " Milk");
    expect(shape(e)).toEqual(["bulleted:Milk"]);
  });
  test("ordinary words go in as they came, several too, and Bold stays on", () => {
    const e = make([line("paragraph", "Buy")]);
    caret(e, 0, 3);
    e.view.dispatch(e.state.tr.addStoredMark(e.state.schema.marks.bold!.create()));
    swipe(e, " milk and ");
    expect(shape(e)).toEqual(["paragraph:Buy milk and "]);
    expect(e.state.doc.child(0).lastChild!.marks.map((m) => m.type.name)).toEqual(["bold"]);
  });
});

describe("Delete without a key press", () => {
  test.each(["deleteContentBackward", "deleteWordBackward", "deleteSoftLineBackward"])("%s at the start of a to-do keeps its words", (type) => {
    const e = make([line("todo", "one two"), line("todo", "three four")]);
    caret(e, 1, 0);
    expect(before(e, type)).toBe(true);
    expect(shape(e)).toEqual(["todo:one two", "paragraph:three four"]);
  });

  test("inside a line it is the page's to do", () => {
    const e = make([line("todo", "one two")]);
    caret(e, 0, 3);
    expect(before(e, "deleteWordBackward")).toBe(false);
    expect(shape(e)).toEqual(["todo:one two"]);
  });
});

describe("a tap by the end of a word", () => {
  // Each block is a line 20 px tall, each letter 10 px wide (jsdom lays nothing out).
  const laidOut = (e: Editor) => {
    const { doc } = e.state;
    e.view.coordsAtPos = (pos) => {
      const $p = doc.resolve(pos);
      const top = $p.index(0) * 30;
      return { left: $p.parentOffset * 10, right: $p.parentOffset * 10, top, bottom: top + 20 };
    };
    e.view.posAtCoords = ({ left, top }) => {
      let start = 0;
      const index = Math.floor(top / 30);
      if (index >= doc.childCount) return null;
      for (let i = 0; i < index; i++) start += doc.child(i).nodeSize;
      return { pos: start + 1 + Math.min(Math.round(left / 10), doc.child(index).content.size), inside: start, affinity: 1 as const };
    };
    return e;
  };
  const at = (e: Editor) => `${e.state.selection.$from.index(0)}:${e.state.selection.$from.parentOffset}`;

  test("iOS put the caret on the next line: it goes to the word tapped", () => {
    const e = laidOut(make([line("paragraph", "Folevi link here"), line("paragraph", "Second")]));
    caret(e, 1, 0);
    const word = tappedWord(e.view, { clientX: 108, clientY: 10 })!;
    expect(caretToTappedLine(e.view, word)).toBe(true);
    expect(at(e)).toBe("0:11");
    // Once there it stays: iOS and this don't take turns.
    expect(caretToTappedLine(e.view, word)).toBe(false);
  });
  test("a caret on the line tapped, selected words and a tap under the text are left alone", () => {
    const e = laidOut(make([line("paragraph", "Folevi link here"), line("paragraph", "Second")]));
    const word = tappedWord(e.view, { clientX: 108, clientY: 10 })!;
    caret(e, 0, 3);
    expect(caretToTappedLine(e.view, word)).toBe(false);
    expect(tappedWord(e.view, { clientX: 10, clientY: 200 })).toBeNull();
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 20, 22)));
    expect(caretToTappedLine(e.view, word)).toBe(false);
  });
  test("the nearer end of the word", () => {
    expect([0, 2, 5, 6, 8, 11].map((o) => wordEdge("Folevi link", o))).toEqual([0, 0, 6, 6, 7, 11]);
    expect(wordEdge("বাংলা লেখা", 4)).toBe(5);
  });
});

describe("Select All", () => {
  const selectStart = (e: Editor) => {
    const event = new Event("selectstart", { bubbles: true, cancelable: true });
    e.view.dom.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const picked = (e: Editor) => e.state.doc.textBetween(e.state.selection.from, e.state.selection.to, "|");
  test("takes all of the note's text, whatever it starts or ends with, and ends in letters so iOS shows it", () => {
    const divider = (): JSONContent => ({ type: "divider", attrs: { id: `I${++n}`, depth: 0 } });
    for (const content of [[line("todo", "T"), line("paragraph", "One")], [divider(), line("bulleted", "T"), line("paragraph", "One"), divider()]]) {
      const e = make(content);
      expect(selectStart(e)).toBe(true);
      expect(e.state.selection).toBeInstanceOf(TextSelection);
      expect(picked(e)).toBe("T|One");
    }
  });
  test("a note with no text is the page's to select", () => {
    expect(selectStart(make([line("paragraph")]))).toBe(false);
  });
  test("a finger selecting from the note's margin is left alone", () => {
    const e = make([line("paragraph", "One")]);
    e.view.dom.dispatchEvent(new Event("touchstart", { bubbles: true }));
    expect(selectStart(e)).toBe(false);
    e.view.dom.dispatchEvent(new Event("touchend", { bubbles: true }));
    expect(selectStart(e)).toBe(true);
  });
});

describe("corrections", () => {
  test("Undo gives back the word as typed, not the whole line", () => {
    const e = make([line("paragraph")]);
    caret(e, 0, 0);
    e.view.dispatch(e.state.tr.insertText("see teh"));
    correct(e, 3, "the");
    expect(shape(e)).toEqual(["paragraph:see the"]);
    undoStep(e);
    expect(shape(e)).toEqual(["paragraph:see teh"]);
  });
  test("a linked word stays linked; one only partly linked is not made a link", () => {
    const link = [{ type: "link", attrs: { href: "https://folevi.com" } }];
    const e = make([line("paragraph", "teh", link)]);
    caret(e, 0, 3);
    correct(e, 3, "the");
    expect(e.state.doc.child(0).firstChild!.text).toBe("the");
    expect(e.state.doc.child(0).firstChild!.marks.map((m) => m.type.name)).toEqual(["link"]);
    const part = make([{ type: "paragraph", attrs: { id: "P", depth: 0 }, content: [{ type: "text", text: "te", marks: link }, { type: "text", text: "h" }] }]);
    caret(part, 0, 3);
    correct(part, 3, "them");
    expect(part.state.doc.child(0).lastChild!.marks).toHaveLength(0);
  });
});

test("only the iPhone and iPad's engine", () => {
  expect(iosEngine({ userAgent: IPHONE })).toBe(true);
  expect(iosEngine({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15", maxTouchPoints: 5 })).toBe(true);
  expect(iosEngine({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15", maxTouchPoints: 0 })).toBe(false);
  expect(iosEngine({ userAgent: "Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36", maxTouchPoints: 5 })).toBe(false);
});
