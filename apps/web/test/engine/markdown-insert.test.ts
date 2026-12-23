// The editor commands that put Foli AI's words in the note (lib/engine/editorCommands.ts), in a real editor.
import { describe, expect, test, vi } from "vitest";
import { Editor } from "@tiptap/core";
import { history, undo } from "@tiptap/pm/history";
import type { WireBlock } from "@folevi/editor-schema";
import { leaveNoteAiFix } from "@/components/ai/chat/events";

vi.mock("@/components/editor/richRender", () => ({ renderMermaid: vi.fn(), svgDataUrl: (s: string) => s, onThemeChange: () => () => {}, loadKatex: vi.fn(), renderLatex: vi.fn() }));

const { ALL_MARKS, ALL_NODES } = await import("@/components/editor/extensions");
const { blocksToDoc, docToBlocks } = await import("@/components/editor/convert");
const { runEditorCommand } = await import("@/lib/engine/editorCommands");

// (jsdom lays nothing out: scrolling to what was put in needs these.)
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
Element.prototype.getClientRects = () => [] as unknown as DOMRectList;

const ID = "01JAINSERTWEB000000000000A";
function open(readOnly = false) {
  const line = (n: number, text: string): WireBlock => ({ id: `${ID}${n}`, type: "paragraph", parentId: null, rank: `V${n}`, schemaVersion: 1, text: [{ type: "text", text }], props: {} });
  const element = document.createElement("div");
  document.body.append(element);
  const editor = new Editor({ element, extensions: [...ALL_NODES, ...ALL_MARKS], content: blocksToDoc([line(1, "Book the ryokan"), line(2, "Last line")]) });
  editor.registerPlugin(history());
  const run = (name: string, args: Record<string, unknown> = {}) => runEditorCommand({ documentId: "doc_1", editor, readOnly, title: "", ready: true, panel: null, openPanel: () => {}, closePanel: () => {}, menu: {}, scrollEl: null } as never, name as never, args);
  const lines = () => docToBlocks(editor.state.doc, new Map()).map((b) => `${b.type}:${(b.text ?? []).map((t) => ("text" in t ? t.text : "")).join("")}`);
  return { editor, run, lines };
}

describe("markdown.insert", () => {
  test("after the caret's block, below a selection and at the end, as real blocks and one undo step", () => {
    const { editor, run, lines } = open();
    editor.commands.setTextSelection(3);
    expect(run("markdown.insert", { markdown: "## Plan\n\n- [ ] Pack", at: "cursor" })).toEqual({ replaced: false });
    expect(lines()).toEqual(["paragraph:Book the ryokan", "heading:Plan", "todo:Pack", "paragraph:Last line"]);
    undo(editor.state, editor.view.dispatch);
    expect(lines()).toEqual(["paragraph:Book the ryokan", "paragraph:Last line"]);
    run("markdown.insert", { markdown: "Below", at: "below", to: 5 });
    run("markdown.insert", { markdown: "End", at: "end" });
    expect(lines()).toEqual(["paragraph:Book the ryokan", "paragraph:Below", "paragraph:Last line", "paragraph:End"]);
    editor.destroy();
  });

  test("replaces the selection it was about, and never text that changed since", () => {
    const { editor, run, lines } = open();
    editor.commands.setTextSelection({ from: 1, to: 5 });
    const sel = run("selection.get") as { text: string; from: number; to: number };
    expect(sel).toEqual({ text: "Book", from: 1, to: 5 });
    expect(run("markdown.insert", { markdown: "Reserve", at: "replace", from: sel.from, to: sel.to, original: sel.text })).toEqual({ replaced: true });
    expect(lines()[0]).toBe("paragraph:Reserve the ryokan");
    expect(run("markdown.insert", { markdown: "Hold", at: "replace", from: sel.from, to: sel.to, original: sel.text })).toEqual({ replaced: false });
    expect(lines().slice(0, 2)).toEqual(["paragraph:Reserve the ryokan", "paragraph:Hold"]);
    editor.destroy();
  });

  test("a note that can only be read is left alone", () => {
    const { editor, run, lines } = open(true);
    expect(() => run("markdown.insert", { markdown: "x", at: "end" })).toThrow("only read");
    expect(lines()).toHaveLength(2);
    editor.destroy();
  });

  test("a translation swaps each block's words", () => {
    const { editor, run, lines } = open();
    expect(run("translation.apply", { translations: JSON.stringify([{ id: `${ID}1`, text: [{ type: "text", text: "Reserva el ryokan" }] }]) })).toEqual({ changed: 1, skipped: 0 });
    expect(lines()[0]).toBe("paragraph:Reserva el ryokan");
    expect(() => run("translation.apply", { translations: "{}" })).toThrow();
    editor.destroy();
  });

  test("title.set names the note, and not one that can only be read", () => {
    const named: string[] = [];
    const o = { documentId: "doc_1", editor: null, readOnly: false, setTitle: (t: string) => named.push(t) };
    expect(runEditorCommand(o as never, "title.set", { title: " Three days in Kyoto " })).toEqual({ ok: true });
    expect(named).toEqual(["Three days in Kyoto"]);
    expect(() => runEditorCommand({ ...o, readOnly: true } as never, "title.set", { title: "x" })).toThrow("only read");
  });

  test("a change asked for in the note is handed over once", () => {
    const { editor, run } = open();
    leaveNoteAiFix("Fix the headings");
    expect(run("ai.pending")).toEqual({ ask: "Fix the headings" });
    expect(run("ai.pending")).toEqual({ ask: null });
    editor.destroy();
  });

  test("study.items reads the note's cards and quiz, and other toggles when asked", () => {
    const { editor, run } = open();
    const block = (n: number, type: string, text: string, parentId: string | null = null, props = {}): WireBlock => ({ id: `${ID}${n}`, type, parentId, rank: `V${n}`, schemaVersion: 1, text: [{ type: "text", text }], props }) as WireBlock;
    editor.commands.setContent(
      blocksToDoc([
        block(1, "toggle", "Which temple is gold?", null, { study: "quiz" }),
        block(2, "bulleted", "A. Ginkaku-ji", `${ID}1`),
        block(3, "bulleted", "B. Kinkaku-ji", `${ID}1`),
        block(4, "paragraph", "Answer: B. It has gold leaf.", `${ID}1`),
        block(5, "toggle", "When do maples peak?"),
        block(6, "paragraph", "Late November", `${ID}5`),
      ]),
    );
    expect(run("study.items")).toEqual({ items: [{ kind: "quiz", id: `${ID}1`, question: "Which temple is gold?", answer: "It has gold leaf.", options: ["Ginkaku-ji", "Kinkaku-ji"], correct: 1 }], others: 1 });
    expect((run("study.items", { all: true }) as { items: unknown[] }).items).toHaveLength(2);
    editor.destroy();
  });
});
