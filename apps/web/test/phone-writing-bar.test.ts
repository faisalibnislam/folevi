// What the bar on a phone's keyboard needs from the note (components/iphone/NoteBars.tsx, the app's PhoneKeyboardBar):
// whether text is selected, and an "@" or "/" that never types over a selected block (December 2026: "@" with a table's
// cell open replaced the table).
import { afterEach, describe, expect, test } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { UndoRedo } from "@tiptap/extensions";
import { AllSelection, NodeSelection, TextSelection } from "@tiptap/pm/state";
import { ALL_MARKS, ALL_NODES } from "@/components/editor/extensions";
import { BlockIdentity, BlockKeymap } from "@/components/editor/plugins";
import { insertTrigger } from "@/components/editor/commands";
import { textSelected } from "@/components/editor/textSelected";
import { editorState, runEditorCommand } from "@/lib/engine/editorCommands";

let n = 0;
const line = (type: string, text = "", attrs: Record<string, unknown> = {}): JSONContent => ({ type, attrs: { id: `B${++n}`, depth: 0, ...attrs }, content: text ? [{ type: "text", text }] : [] });
// Closed after each test: an open editor's timer can fire once the page is gone, which fails the whole run.
const open: Editor[] = [];
afterEach(() => open.splice(0).forEach((e) => e.destroy()));
const make = (content: JSONContent[]) => {
  const e = new Editor({ extensions: [...ALL_NODES, ...ALL_MARKS, UndoRedo, BlockIdentity, BlockKeymap], content: { type: "doc", content } });
  open.push(e);
  return e;
};
const shape = (e: Editor) => {
  const out: string[] = [];
  e.state.doc.forEach((b) => out.push(`${b.type.name}:${b.textContent}`));
  return out;
};
const selectBlock = (e: Editor, index: number) => {
  let pos = 0;
  for (let i = 0; i < index; i++) pos += e.state.doc.child(i).nodeSize;
  e.view.dispatch(e.state.tr.setSelection(NodeSelection.create(e.state.doc, pos)));
};
const withDivider = () => make([line("paragraph", "Before"), { type: "divider", attrs: { id: `B${++n}`, depth: 0 } }, line("paragraph", "After")]);

describe("insertTrigger", () => {
  test.each(["@", "/"] as const)("%s with a whole block selected goes on a line after it", (trigger) => {
    const e = withDivider();
    selectBlock(e, 1);
    insertTrigger(e, trigger);
    expect(shape(e)).toEqual(["paragraph:Before", "divider:", `paragraph:${trigger}`, "paragraph:After"]);
  });

  test("the app's command does the same", () => {
    const e = withDivider();
    selectBlock(e, 1);
    runEditorCommand({ editor: e, readOnly: false } as never, "insert", { kind: "mention" });
    expect(shape(e)).toEqual(["paragraph:Before", "divider:", "paragraph:@", "paragraph:After"]);
  });

  test("at a caret it is typed there", () => {
    const e = make([line("paragraph", "Ask ")]);
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 5)));
    insertTrigger(e, "@");
    expect(shape(e)).toEqual(["paragraph:Ask @"]);
  });
});

test("right after a word it goes in after a space, or its menu didn't open", () => {
  const e = make([line("paragraph", "Buy milk")]);
  e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 9)));
  insertTrigger(e, "@");
  expect(shape(e)).toEqual(["paragraph:Buy milk @"]);
});

describe("textSelected", () => {
  test("words, across blocks, and all of it", () => {
    const e = make([line("paragraph", "One two"), line("todo", "Three", { checked: false })]);
    const at = (from: number, to: number) => textSelected(e.state.apply(e.state.tr.setSelection(TextSelection.create(e.state.doc, from, to))));
    expect(at(1, 4)).toBe(true);
    expect(at(5, 12)).toBe(true);
    expect(textSelected(e.state.apply(e.state.tr.setSelection(new AllSelection(e.state.doc))))).toBe(true);
    expect(at(3, 3)).toBe(false);
  });

  test("not a selected block, an empty line or code", () => {
    const e = withDivider();
    selectBlock(e, 1);
    expect(textSelected(e.state)).toBe(false);
    const code = make([line("codeBlock", "let a = 1", { language: "plaintext" })]);
    expect(textSelected(code.state.apply(code.state.tr.setSelection(TextSelection.create(code.state.doc, 1, 4))))).toBe(false);
  });

  test("the app is told, with the link's address", () => {
    const e = make([{ type: "paragraph", attrs: { id: "L", depth: 0 }, content: [{ type: "text", text: "Folevi", marks: [{ type: "link", attrs: { href: "https://folevi.com" } }] }] }]);
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 1, 7)));
    expect(editorState(e, "n", false)).toMatchObject({ selecting: true, link: true, linkHref: "https://folevi.com", inText: false });
  });
});
