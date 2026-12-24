import { UndoRedo } from "@tiptap/extensions";
import { redo, undo } from "@tiptap/pm/history";
import type { Editor } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection, type EditorState, type Selection, type Transaction } from "@tiptap/pm/state";
import type { Node as PMNode } from "@tiptap/pm/model";
import { keepOthersCanvasWork } from "./canvas/noteUndo";

/** The note and where the caret was in it when a change was undone, for the last few: redo gives the caret back. */
const undone: { doc: PMNode; selection: Selection }[] = [];
const UNDONE_KEPT = 50;

function rememberUndone(state: EditorState): void {
  undone.push({ doc: state.doc, selection: state.selection });
  if (undone.length > UNDONE_KEPT) undone.shift();
}

/** The part of a transaction's new document its steps wrote. */
function changedRange(tr: Transaction): { from: number; to: number } | null {
  let from = Infinity;
  let to = -1;
  tr.mapping.maps.forEach((map, i) => {
    const rest = tr.mapping.slice(i + 1);
    map.forEach((_a, _b, start, end) => {
      from = Math.min(from, rest.map(start, -1));
      to = Math.max(to, rest.map(end, 1));
    });
  });
  return to < 0 ? null : { from, to };
}

/**
 * Redo, with the caret in what was redone. The history puts it after the last place that changed: for a line that was
 * indented, ticked, moved or duplicated that is the start of the line below, where the next words then went.
 */
function redoWithCaret(tr: Transaction): Transaction {
  const changed = changedRange(tr);
  if (!changed) return tr;
  const { doc, selection } = tr;
  // The caret as it was when this was undone, when it was in what is redone.
  const was = undone.findLast((u) => u.doc.eq(doc))?.selection;
  if (was && was.from >= changed.from && was.to <= changed.to) return tr.setSelection(was.getBookmark().resolve(doc));
  if (!(selection instanceof TextSelection) || !selection.empty || selection.head <= changed.to) return tr;
  const before = doc.resolve(changed.to).nodeBefore;
  return before?.isTextblock ? tr.setSelection(TextSelection.create(doc, changed.to - 1)) : tr;
}

/**
 * A Markdown shortcut ⌘Z took back, with its characters typed again in its place (plugins.ts, undoShortcut): the history
 * has nothing to redo then, so the shortcut itself is kept for as long as the note stays as it was left.
 */
const shortcutUndone = new WeakMap<Editor, { doc: PMNode; again: (state: EditorState) => Transaction }>();
export function keepShortcut(editor: Editor, again: (state: EditorState) => Transaction): void {
  shortcutUndone.set(editor, { doc: editor.state.doc, again });
}

/** How many steps that change nothing one press may pass over. */
const MAX_EMPTY_STEPS = 50;

/**
 * One press of undo (or redo): the last step that changes something. A step can have nothing left to change:
 * a canvas took its own change back with its own undo, or another device already put the block the way the
 * step would. Left alone, that press would do nothing anyone can see, and the next would look like it undid
 * two things. So such steps are passed over until one shows.
 */
function travel(editor: Editor, state: EditorState, tr: Transaction, dispatch: ((tr: Transaction) => void) | undefined, back: boolean): boolean {
  const run = back ? undo : redo;
  const shortcut = back ? undefined : shortcutUndone.get(editor);
  if (shortcut && shortcut.doc === state.doc && !tr.docChanged) {
    if (!dispatch) return true;
    tr.setMeta("preventDispatch", true);
    shortcutUndone.delete(editor);
    editor.view.dispatch(shortcut.again(editor.state));
    return true;
  }
  // Only asking whether there is anything to undo, or part of a longer chain of commands: the plain step.
  if (!dispatch || tr.docChanged) return run(state, dispatch);
  // The steps are dispatched here, one at a time, so the command's own (empty) transaction is not.
  tr.setMeta("preventDispatch", true);
  let did = false;
  for (let i = 0; i < MAX_EMPTY_STEPS; i++) {
    const before = editor.state;
    if (back) rememberUndone(before);
    if (!run(before, (step) => editor.view.dispatch(back ? step : redoWithCaret(step)))) break;
    did = true;
    if (!editor.state.doc.eq(before.doc)) break;
  }
  return did;
}

/**
 * The note's undo history: Tiptap's, with undo and redo passing over steps that change nothing, and an undo
 * or redo of a canvas step leaving in place what other people did to that canvas since (canvas/noteUndo.ts).
 */
export const NoteHistory = UndoRedo.extend({
  addProseMirrorPlugins() {
    return [...(this.parent?.() ?? []), new Plugin({ key: new PluginKey("foleviCanvasUndo"), appendTransaction: keepOthersCanvasWork })];
  },
  addCommands() {
    return {
      undo:
        () =>
        ({ editor, state, tr, dispatch }) =>
          travel(editor, state, tr, dispatch as ((tr: Transaction) => void) | undefined, true),
      redo:
        () =>
        ({ editor, state, tr, dispatch }) =>
          travel(editor, state, tr, dispatch as ((tr: Transaction) => void) | undefined, false),
    };
  },
});
