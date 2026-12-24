// The inline Markdown shortcuts (**bold**, *italic*, `code`, ~~strike~~): finding what was just closed, in the line as it
// is. The marks go around the text that is there, so a link, a colour or a mention inside keeps being one.
import { InputRule } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";

/** What stands for a mention, a date or a page link in a line's text (one place, as in the document). */
const ATOM = "\ufffc";
/** What Tiptap writes for a node that has no text of its own. */
const LEAF = /%leaf%/g;

/** A line's text up to `offset`, one character for every place in the document. */
function textUpTo(line: PMNode, offset: number): string {
  return line.textBetween(0, offset, undefined, (leaf) => (leaf.type.name === "hardBreak" ? "\n" : ATOM));
}

/** How many of `input`'s last characters were typed just now and are not in the document yet. */
function typedCount(input: string, before: string, marker: string): number {
  if (!input.includes(ATOM) && !before.includes(ATOM) && !before.includes("\n")) {
    for (let k = 0; k <= input.length; k++) if (before.endsWith(input.slice(0, input.length - k))) return k;
  }
  // (With a mention in the line the two spell it differently: only the closing marker is compared.)
  const run = (s: string) => s.length - s.replace(new RegExp(`\\${marker}+$`), "").length;
  return Math.max(0, run(input) - run(before));
}

/**
 * A shortcut whose closing marker was just typed. `find` has the whole of it ("**bold**") as group 1 and what is inside
 * as group 2. `begin` starts the change (its own undo step).
 */
export function inlineShortcut(find: RegExp, marks: string[], begin: (tr: Transaction) => void): InputRule {
  // A line break or a mention may come right before it as far as the first look goes; the handler reads the line itself.
  const loose = new RegExp(find.source.replace("(?:^|", `(?:^|${ATOM}|`), find.flags);
  return new InputRule({
    // Tiptap measures a match by its text and gives up on one with a mention or a line break in it (its places in the text
    // and in the document differ). So it is only told that something closed here; the handler finds out what.
    find: (text) => {
      const input = text.replace(LEAF, ATOM);
      const match = loose.exec(input);
      return match ? { index: text.length - 1, text: text.slice(-1), data: { input } } : null;
    },
    handler: ({ state, range, match }) => {
      const input = (match as unknown as { data?: { input: string } }).data?.input ?? "";
      const $end = (state as EditorState).doc.resolve(range.to);
      const before = textUpTo($end.parent, $end.parentOffset);
      const typed = typedCount(input, before, input.slice(-1));
      const found = find.exec(before + (typed ? input.slice(-typed) : ""));
      if (!found) return null;
      const full = found[1]!;
      const inner = found[2]!;
      // Code is text as written: a mention or a line break in it would not be.
      if (marks.includes("code") && /[\ufffc\n]/.test(inner)) return null;
      const marker = (full.length - inner.length) / 2;
      const start = range.to - (full.length - typed);
      const { tr, schema } = state;
      begin(tr);
      if (marker > typed) tr.delete(start + marker + inner.length, range.to);
      tr.delete(start, start + marker);
      for (const mark of marks) tr.addMark(start, start + inner.length, schema.marks[mark]!.create());
      // What is typed next is plain again.
      for (const mark of marks) tr.removeStoredMark(schema.marks[mark]!);
    },
  });
}
