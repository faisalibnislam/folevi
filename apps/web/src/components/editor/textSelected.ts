// Whether text is selected in a note, for the bars that offer formatting while it is (the phone's keyboard bar, the
// apps' own bar through `editor.state`). Not a selected picture or table, and not code, which takes no formatting.
import { NodeSelection, type EditorState } from "@tiptap/pm/state";

export function textSelected(state: EditorState): boolean {
  const { selection, doc } = state;
  if (selection.empty || selection instanceof NodeSelection) return false;
  let found = false;
  for (const range of selection.ranges) {
    doc.nodesBetween(range.$from.pos, range.$to.pos, (node) => {
      if (found || node.type.spec.code) return false;
      if (node.isText) found = true;
      return !found;
    });
    if (found) break;
  }
  return found;
}
