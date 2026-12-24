// A line or code block typed past the longest a block can be. The server refuses such a block whole, so before the
// note saves it continues in more blocks (what a long paste does already, paste.ts).
import { LIMITS, textLength, ulid } from "@folevi/editor-schema";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { canSplit } from "@tiptap/pm/transform";
import { nodeToFlat } from "./convert";

/** How far back from the limit a line break or space is looked for. */
const LOOK_BACK = 2000;

/** Where to cut a block over its limit: after the last line break or space that fits, else at the limit. */
function cutsOf(node: PMNode): number[] {
  const code = node.type.name === "codeBlock";
  const max = code ? LIMITS.maxCodeLength : LIMITS.maxTextLength;
  if (node.content.size <= max / 2) return [];
  // As the server counts it: a mention or a page link by its label (so there's some room for those).
  if ((code ? node.textContent.length : textLength(nodeToFlat(node)?.text ?? [])) <= max) return [];
  const room = code ? max : Math.floor(max * 0.95);
  const cuts: number[] = [];
  for (let from = 0; node.content.size - from > room; from = cuts[cuts.length - 1]!) {
    const near = node.textBetween(from + room - LOOK_BACK, from + room, undefined, "\ufffc");
    const at = code ? near.lastIndexOf("\n") : Math.max(near.lastIndexOf("\n"), near.lastIndexOf(" "));
    let cut = at > 0 ? from + room - LOOK_BACK + at + 1 : from + room;
    // Never between the two halves of an emoji.
    if (/[\uD800-\uDBFF]/.test(node.textBetween(cut - 1, cut))) cut--;
    cuts.push(cut);
  }
  return cuts;
}

/** The transaction that cuts every block over its limit, the caret staying where it was in the text; null when none is. */
export function splitLongBlocks(state: EditorState): Transaction | null {
  const long: { node: PMNode; offset: number; cuts: number[]; nests: boolean }[] = [];
  state.doc.forEach((node, offset, index) => {
    if (!node.isTextblock) return;
    const cuts = cutsOf(node);
    const next = state.doc.maybeChild(index + 1);
    if (cuts.length) long.push({ node, offset, cuts, nests: Number(next?.attrs.depth ?? 0) > Number(node.attrs.depth ?? 0) });
  });
  if (!long.length) return null;
  const { tr, schema } = state;
  // From the end back, so the places before a cut stay where they are.
  for (const { node, offset, cuts, nests } of long.reverse()) {
    // (As a long paste: more of a quote is a quote, more of anything else is a line.)
    const type = node.type.name === "codeBlock" || node.type.name === "quote" ? node.type : schema.nodes.paragraph!;
    // With lines nested under it, the rest goes first among them: beside it, it would take them for its own.
    const attrs = { ...(type === node.type ? node.attrs : {}), depth: Number(node.attrs.depth ?? 0) + (nests ? 1 : 0) };
    for (const cut of cuts.reverse()) {
      const pos = offset + 1 + cut;
      const after = [{ type, attrs: { ...attrs, id: ulid() } }];
      if (!canSplit(tr.doc, pos, 1, after)) continue;
      tr.split(pos, 1, after);
      // The line break is the end of the block now.
      if (node.textBetween(cut - 1, cut) === "\n") tr.delete(pos - 1, pos);
    }
  }
  // One step to undo with the typing that made it too long (alone, undoing it only had it cut again).
  return tr.docChanged ? tr.setMeta("appendedTransaction", state.tr) : null;
}
