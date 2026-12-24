// Lines written right to left (Arabic, Hebrew, Urdu…): each line of a note is laid out by its own first letter, as
// dir="auto" would, so a full stop lands on the left and the line starts at the right, its bullet, box or arrow with it
// (editor.css, "Right to left"). Only what is drawn: nothing is stored, and copies and exports are as before. Code is
// always left to right. Only lines that need it are marked, so a note without any costs nothing to draw.
import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

const LETTER = /\p{L}/u;
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u;

/** Whether text reads right to left: its first letter says so. */
export function readsRtl(text: string): boolean {
  const first = LETTER.exec(text)?.[0];
  return first !== undefined && RTL.test(first);
}

/** The line's own text up to its first letter (a mention or a date says nothing about the line). */
function lineIsRtl(node: PMNode): boolean {
  if (!node.isTextblock || node.type.spec.code) return false;
  for (let i = 0; i < node.childCount; i++) {
    const text = node.child(i).text;
    if (text && LETTER.test(text)) return readsRtl(text);
  }
  return false;
}

const key = new PluginKey<DecorationSet>("lineDirection");

function marks(doc: PMNode, from: number, to: number): Decoration[] {
  const out: Decoration[] = [];
  doc.nodesBetween(from, to, (node, pos, parent) => {
    if (parent === doc && lineIsRtl(node)) out.push(Decoration.node(pos, pos + node.nodeSize, { dir: "rtl" }));
    return false;
  });
  return out;
}

export const LineDirection = Extension.create({
  name: "lineDirection",
  addProseMirrorPlugins: () => [
    new Plugin<DecorationSet>({
      key,
      state: {
        init: (_config, state) => DecorationSet.create(state.doc, marks(state.doc, 0, state.doc.content.size)),
        apply(tr, set) {
          if (!tr.docChanged) return set;
          let next = set.map(tr.mapping, tr.doc);
          // Only the lines the change touched are read again.
          let from = Infinity;
          let to = -1;
          tr.mapping.maps.forEach((map, i) => {
            const rest = tr.mapping.slice(i + 1);
            map.forEach((_a, _b, start, end) => {
              from = Math.min(from, rest.map(start, -1));
              to = Math.max(to, rest.map(end, 1));
            });
          });
          if (to < 0) return next;
          const $from = tr.doc.resolve(from);
          const $to = tr.doc.resolve(to);
          const start = $from.depth ? $from.before(1) : from;
          const end = $to.depth ? $to.after(1) : to;
          // (`find` also gives the lines on either side, which touch it.)
          const stale = next.find(start, end).filter((d) => d.from >= start && d.to <= end);
          const fresh = marks(tr.doc, start, end);
          if (stale.length) next = next.remove(stale);
          return fresh.length ? next.add(tr.doc, fresh) : next;
        },
      },
      props: { decorations: (state) => key.getState(state) },
    }),
  ],
});
