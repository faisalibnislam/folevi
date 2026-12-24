// Writing at a computer (the desktop editing audit of 2026-12-24, D1 to D16): the parts that show without a browser's
// own caret. The rest, with real keys and a real mouse, is e2e/desktop-editing.spec.ts.
import { describe, expect, test, vi } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { GapCursor } from "@tiptap/pm/gapcursor";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { ALL_MARKS, ALL_NODES, BlockFormat } from "@/components/editor/extensions";
import { BlockIdentity, BlockKeymap, MarkdownShortcuts, undoStep } from "@/components/editor/plugins";
import { Autolink } from "@/components/editor/autolink";
import { ColumnBlock, ColumnsBlock, ColumnsExtension } from "@/components/editor/columns/columnsExtension";
import { LineDirection, readsRtl } from "@/components/editor/lineDirection";
import { NoteHistory } from "@/components/editor/noteHistory";
import { clipboardBlocks, handleEditorPaste, htmlToBlocks } from "@/components/editor/paste";
import { docToBlocks } from "@/components/editor/convert";
import { clipboardSerializer } from "@/components/editor/clipboardHtml";

let nextId = 0;
type Inline = JSONContent[];
const line = (type: string, text: string | Inline, attrs: Record<string, unknown> = {}): JSONContent => ({
  type,
  attrs: { id: `D${++nextId}`, depth: 0, ...attrs },
  content: typeof text === "string" ? (text ? [{ type: "text", text }] : []) : text,
});
const p = (text: string | Inline, attrs: Record<string, unknown> = {}) => line("paragraph", text, attrs);
const t = (text: string, ...marks: ({ type: string; attrs?: Record<string, unknown> } | string)[]): JSONContent => ({ type: "text", text, marks: marks.map((m) => (typeof m === "string" ? { type: m } : m)) });
const link = { type: "link", attrs: { href: "https://x.com/" } };

function make(content: JSONContent[]) {
  return new Editor({
    extensions: [...ALL_NODES, ColumnsBlock, ColumnBlock, ...ALL_MARKS, BlockFormat, NoteHistory.configure({ depth: 200, newGroupDelay: 600 }), BlockIdentity, BlockKeymap, ColumnsExtension, MarkdownShortcuts, Autolink, LineDirection],
    content: { type: "doc", content },
  });
}
const lines = (e: Editor) => {
  const out: string[] = [];
  e.state.doc.forEach((n) => out.push(`${n.type.name}:${n.textContent}@${n.attrs.depth}`));
  return out;
};
const startOf = (e: Editor, index: number) => {
  let pos = 0;
  for (let i = 0; i < index; i++) pos += e.state.doc.child(i).nodeSize;
  return pos;
};
/** The caret at `offset` in line `index` (from the end when negative). */
const at = (e: Editor, index: number, offset: number) => {
  const size = e.state.doc.child(index).content.size;
  e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, startOf(e, index) + 1 + (offset < 0 ? size + 1 + offset : offset))));
};
const caret = (e: Editor) => `${e.state.selection.$from.index(0)}:${e.state.selection.$from.parentOffset}`;
function type(e: Editor, text: string) {
  for (const ch of text) {
    const { from, to } = e.state.selection;
    if (!e.view.someProp("handleTextInput", (f) => f(e.view, from, to, ch, () => e.state.tr.insertText(ch, from, to)))) e.view.dispatch(e.state.tr.insertText(ch, from, to));
  }
}
const press = (e: Editor, key: string, opts: KeyboardEventInit = {}) => Boolean(e.view.someProp("handleKeyDown", (f) => f(e.view, new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...opts }))));
/** A line's text with its marks: "a [b|bold+link]". */
const marked = (e: Editor, index = 0) => {
  let out = "";
  e.state.doc.child(index).forEach((n) => {
    const text = n.isText ? n.text! : n.type.name === "hardBreak" ? "/" : `<${n.type.name}>`;
    out += n.marks.length ? `[${text}|${n.marks.map((m) => m.type.name).sort().join("+")}]` : text;
  });
  return out;
};
const clipboard = (data: Record<string, string>) => ({ getData: (k: string) => data[k] ?? "", files: [], types: Object.keys(data) }) as unknown as DataTransfer;
const paste = (e: Editor, data: Record<string, string>) => handleEditorPaste(e.view, { clipboardData: clipboard(data), preventDefault: vi.fn() } as unknown as ClipboardEvent, null, { editable: true, insertFiles: () => undefined });

describe("Markdown shortcuts keep what is inside them", () => {
  test("a link, a colour and bold inside stay", () => {
    const e = make([p([t("see "), t("*"), t("the site", link), t(" now")])]);
    at(e, 0, -1);
    type(e, "*");
    expect(marked(e)).toBe("see [the site|italic+link][ now|italic]");
    e.destroy();
    const f = make([p([t("~~a "), t("b", "bold"), t(" "), t("c", { type: "highlight", attrs: { value: "yellow" } }), t("~")])]);
    at(f, 0, -1);
    type(f, "~");
    expect(marked(f)).toBe("[a |strike][b|bold+strike][ |strike][c|highlight+strike]");
    // What is typed next is not struck.
    type(f, "z");
    expect(marked(f)).toBe("[a |strike][b|bold+strike][ |strike][c|highlight+strike][z|highlight]");
    f.destroy();
  });

  test("an address that became a link while the bold was typed stays one", () => {
    const e = make([p("")]);
    at(e, 0, 0);
    type(e, "**visit example.com now** ok");
    expect(marked(e)).toBe("[visit |bold][example.com|bold+link][ now|bold] ok");
    e.destroy();
  });

  test("they work after a line break, and around a mention, a date and a page link", () => {
    const e = make([p([t("one"), { type: "hardBreak" }])]);
    at(e, 0, -1);
    type(e, "**two** x");
    expect(marked(e)).toBe("one/[two|bold] x");
    e.destroy();
    for (const atom of [
      { type: "dateMention", attrs: { date: "2026-12-30" } },
      { type: "mention", attrs: { userId: "u1", label: "Ann" } },
      { type: "pageLink", attrs: { documentId: "d1", label: "Plan" } },
    ]) {
      const f = make([p([t("do it **by "), atom, t(" ok*")])]);
      at(f, 0, -1);
      type(f, "* z");
      expect(marked(f)).toBe(`do it [by |bold][<${atom.type}>|bold][ ok|bold] z`);
      f.destroy();
    }
    const g = make([p([t("**a"), { type: "hardBreak" }, t("b*")])]);
    at(g, 0, -1);
    type(g, "*");
    expect(marked(g)).toBe("[a|bold][/|bold][b|bold]");
    g.destroy();
  });

  test("code takes only text, and never a word's own characters", () => {
    const e = make([p([t("`a "), { type: "dateMention", attrs: { date: "2026-12-30" } }, t(" b")])]);
    at(e, 0, -1);
    type(e, "`");
    expect(marked(e)).toBe("`a <dateMention> b`");
    e.destroy();
    const f = make([p([{ type: "mention", attrs: { userId: "u1", label: "Ann" } }])]);
    at(f, 0, -1);
    type(f, "**b** a_b_c");
    expect(marked(f)).toBe("<mention>**b** a_b_c");
    f.destroy();
  });

  test("⌘Z gives back what was typed, and redo gives the shortcut back, over and over", () => {
    for (const [typed, before, after] of [
      ["- ", "paragraph:- @0", "bulleted:@0"],
      ["## ", "paragraph:## @0", "heading:@0"],
    ] as const) {
      const e = make([p("")]);
      at(e, 0, 0);
      type(e, typed);
      for (let i = 0; i < 3; i++) {
        expect(lines(e)).toEqual([after]);
        expect(undoStep(e)).toBe(true);
        expect(lines(e)).toEqual([before]);
        expect(e.can().redo()).toBe(true);
        e.commands.redo();
      }
      expect(lines(e)).toEqual([after]);
      e.destroy();
    }
    const e = make([p("")]);
    at(e, 0, 0);
    type(e, "a **b**");
    undoStep(e);
    expect(marked(e)).toBe("a **b**");
    e.commands.redo();
    expect(marked(e)).toBe("a [b|bold]");
    type(e, "c");
    expect(marked(e)).toBe("a [b|bold]c");
    e.destroy();
  });

  test("anything typed after ⌘Z means there is nothing to redo", () => {
    const e = make([p("")]);
    at(e, 0, 0);
    type(e, "- ");
    undoStep(e);
    type(e, "x");
    e.commands.redo();
    expect(lines(e)).toEqual(["paragraph:- x@0"]);
    e.destroy();
  });
});

describe("columns and the arrow keys", () => {
  const cols = () => [p("top"), line("columns", ""), line("column", "", { depth: 1 }), p("L1", { depth: 2 }), line("column", "", { depth: 1 }), p("R1", { depth: 2 }), p("bottom")];
  const gap = (e: Editor, index: number) => e.view.dispatch(e.state.tr.setSelection(new GapCursor(e.state.doc.resolve(startOf(e, index)))));

  test("the caret never rests between a row and its first column: it goes on the way it was going", () => {
    const e = make(cols());
    at(e, 0, -1);
    gap(e, 2);
    expect(caret(e)).toBe("3:0");
    type(e, "X");
    expect(lines(e)).toEqual(["paragraph:top@0", "columns:@0", "column:@1", "paragraph:XL1@2", "column:@1", "paragraph:R1@2", "paragraph:bottom@0"]);
    at(e, 3, 0);
    gap(e, 2);
    expect(caret(e)).toBe("0:3");
    e.destroy();
  });

  test("a row the note begins with leaves room for a line above it", () => {
    const e = make(cols().slice(1));
    at(e, 2, 0);
    gap(e, 1);
    expect(e.state.selection).toBeInstanceOf(GapCursor);
    expect(e.state.selection.head).toBe(0);
    e.destroy();
  });

  test("a column that starts with a divider has it selected", () => {
    const e = make([p("top"), line("columns", ""), line("column", "", { depth: 1 }), { type: "divider", attrs: { id: "hr", depth: 2 } }, line("column", "", { depth: 1 }), p("R1", { depth: 2 })]);
    at(e, 0, -1);
    gap(e, 2);
    expect((e.state.selection as NodeSelection).node?.type.name).toBe("divider");
    e.destroy();
  });
});

describe("keys at the edges", () => {
  test("⌥⇧↓ on the last line and ⌥⇧↑ on the first are taken, and change nothing", () => {
    const e = make([p("one"), p("last words here")]);
    at(e, 1, 5);
    expect(press(e, "ArrowDown", { altKey: true, shiftKey: true })).toBe(true);
    expect(caret(e)).toBe("1:5");
    at(e, 0, 1);
    expect(press(e, "ArrowUp", { altKey: true, shiftKey: true })).toBe(true);
    expect(caret(e)).toBe("0:1");
    expect(lines(e)).toEqual(["paragraph:one@0", "paragraph:last words here@0"]);
    e.destroy();
  });

  test("← and → leave an empty to-do, toggle and callout", () => {
    for (const kind of ["todo", "toggle", "callout"]) {
      const e = make([p("A"), line(kind, ""), p("Z")]);
      at(e, 1, 0);
      expect(press(e, "ArrowRight")).toBe(true);
      expect(caret(e)).toBe("2:0");
      at(e, 1, 0);
      expect(press(e, "ArrowLeft")).toBe(true);
      expect(caret(e)).toBe("0:1");
      // With words in it the browser's own arrows do.
      type(e, "x");
      expect(press(e, "ArrowLeft")).toBe(false);
      e.destroy();
    }
  });
});

describe("redo", () => {
  test("the caret stays in the line that was redone", () => {
    const e = make([line("bulleted", "a one"), line("bulleted", "b two"), p("c")]);
    at(e, 1, 2);
    press(e, "Tab");
    expect(lines(e)[1]).toBe("bulleted:b two@1");
    e.commands.undo();
    e.commands.redo();
    expect(lines(e)[1]).toBe("bulleted:b two@1");
    expect(caret(e)).toBe("1:2");
    e.destroy();
  });

  test("typing redone leaves the caret after it", () => {
    const e = make([p("one"), p("two")]);
    at(e, 0, -1);
    type(e, "abc");
    at(e, 1, 1);
    e.commands.undo();
    e.commands.redo();
    expect(lines(e)[0]).toBe("paragraph:oneabc@0");
    expect(caret(e)).toBe("0:6");
    e.destroy();
  });
});

describe("right to left", () => {
  test("a line is laid out by its first letter, and only what is drawn changes", () => {
    expect(readsRtl("أستخدم Folevi كل يوم.")).toBe(true);
    expect(readsRtl("(123) שלום")).toBe(true);
    expect(readsRtl("Folevi مرحبا")).toBe(false);
    expect(readsRtl("123.")).toBe(false);
    const e = make([p("مرحبا"), p("hello"), line("codeBlock", "مرحبا"), line("todo", "مهمة")]);
    const dirs = () => [...e.view.dom.children].map((c) => c.getAttribute("dir"));
    expect(dirs()).toEqual(["rtl", null, null, "rtl"]);
    // It follows what is typed.
    at(e, 1, 0);
    type(e, "ش");
    expect(dirs()).toEqual(["rtl", "rtl", null, "rtl"]);
    e.commands.deleteRange({ from: startOf(e, 1) + 1, to: startOf(e, 1) + 2 });
    expect(dirs()).toEqual(["rtl", null, null, "rtl"]);
    // Nothing of it is stored or copied.
    expect(JSON.stringify(docToBlocks(e.state.doc, new Map()))).not.toContain("rtl");
    const div = document.createElement("div");
    div.appendChild(clipboardSerializer(e.schema).serializeFragment(e.state.doc.content));
    expect(div.innerHTML).not.toContain("rtl");
    e.destroy();
  });
});

describe("paste", () => {
  test("a definition list keeps its lines, and so do the parts of a page", () => {
    const text = (html: string) => htmlToBlocks(html).map((b) => b.text.map((n) => (n.type === "text" ? n.text : "")).join(""));
    expect(text("<dl><dt>Term</dt><dd>Meaning of it</dd><dt>Second</dt><dd>Other</dd></dl>")).toEqual(["Term", "Meaning of it", "Second", "Other"]);
    expect(text("<nav>Home</nav><main>Words</main><address>1 Road<br>City</address>")).toEqual(["Home", "Words", "1 Road\nCity"]);
  });

  test("addresses in plain text become links", () => {
    const e = make([p("")]);
    at(e, 0, 0);
    expect(paste(e, { "text/plain": "See https://a.com/x. More\nplain example.com" })).toBe(true);
    expect(marked(e, 0)).toBe("See [https://a.com/x|link]. More");
    expect(marked(e, 1)).toBe("plain [example.com|link]");
    e.destroy();
    // One line, into a sentence: its spaces and the words around it stay.
    const f = make([p("ab cd")]);
    at(f, 0, 3);
    expect(paste(f, { "text/plain": "at example.com or " })).toBe(true);
    expect(lines(f)).toEqual(["paragraph:ab at example.com or cd@0"]);
    expect(marked(f)).toBe("ab at [example.com|link] or cd");
    f.destroy();
    // A line without one is left to the editor, as before; file names are not addresses.
    const g = make([p("")]);
    expect(clipboardBlocks(g.view, clipboard({ "text/plain": "notes.txt and v2.final" }))).toBeNull();
    g.destroy();
  });
});
