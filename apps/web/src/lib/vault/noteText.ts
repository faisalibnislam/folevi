// A vault note as plain lines, and plain lines written back into the note (the phone's editor is a text field). The
// note's own document keeps its blocks and marks: a line that didn't change keeps everything, a line that did keeps
// its block and the marks around what was typed, and blocks with nothing to read (dividers) stay where they are.

export interface PmMark {
  type: string;
  attrs?: Record<string, unknown>;
}
export interface PmNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: PmMark[];
  content?: PmNode[];
}

/** A stored note's document; one saved before the editor (plain text) as paragraphs. */
export function vaultNoteDoc(doc: unknown): PmNode {
  if (doc && typeof doc === "object" && (doc as PmNode).type === "doc") return doc as PmNode;
  const text = (doc as { text?: unknown } | null)?.text;
  return textAsDoc(typeof text === "string" ? text : "");
}

const paragraph = (line: string): PmNode => (line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" });
export const textAsDoc = (text: string): PmNode => ({ type: "doc", content: text.split("\n").map(paragraph) });

/** Blocks with nothing to read: they aren't lines, and saving text never touches them. */
const silent = (b: PmNode) => b.type === "divider";
const inlineText = (b: PmNode): string => (b.content ?? []).map((n) => (n.type === "hardBreak" ? "\n" : (n.text ?? ""))).join("");

export function vaultNoteText(doc: unknown): string {
  return (vaultNoteDoc(doc).content ?? [])
    .filter((b) => !silent(b))
    .map(inlineText)
    .join("\n");
}

/** `block` holding `text`: what's the same at both ends keeps its marks, what's new takes those beside it. */
function withText(block: PmNode, text: string): PmNode {
  const before = inlineText(block);
  if (before === text) return block;
  const marks: (PmMark[] | undefined)[] = [];
  for (const n of block.content ?? []) for (let i = 0; i < (n.type === "hardBreak" ? 1 : (n.text ?? "").length); i++) marks.push(n.marks);
  let head = 0;
  while (head < before.length && head < text.length && before[head] === text[head]) head++;
  let tail = 0;
  while (tail < before.length - head && tail < text.length - head && before[before.length - 1 - tail] === text[text.length - 1 - tail]) tail++;
  const beside = marks[head > 0 ? head - 1 : before.length - tail];
  const marksAt = (i: number) => (i < head ? marks[i] : i >= text.length - tail ? marks[before.length - (text.length - i)] : beside);
  const content: PmNode[] = [];
  const code = block.type === "codeBlock";
  let from = 0;
  const flush = (to: number) => {
    if (to > from) content.push({ type: "text", text: text.slice(from, to), ...(marksAt(from)?.length ? { marks: marksAt(from)! } : {}) });
  };
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\n" && !code) {
      flush(i);
      content.push({ type: "hardBreak" });
      from = i + 1;
    } else if (i > from && JSON.stringify(marksAt(i) ?? []) !== JSON.stringify(marksAt(from) ?? [])) {
      flush(i);
      from = i;
    }
  }
  flush(text.length);
  const { content: _old, ...rest } = block;
  return content.length ? { ...rest, content } : rest;
}

/** Lines that took the place of `old`: matched one to one, the rest as paragraphs. */
function replaced(old: PmNode[], lines: string[]): PmNode[] {
  const out: PmNode[] = [];
  const spoken = old.filter((b) => !silent(b));
  let at = 0;
  for (const b of old) {
    if (silent(b)) {
      out.push(b);
      continue;
    }
    if (at >= lines.length) continue; // (its line was deleted)
    const later = spoken.slice(spoken.indexOf(b) + 1).length;
    const own = inlineText(b).split("\n").length;
    // Code grows and shrinks by whole lines; everything else keeps the lines it had.
    const take = Math.max(1, Math.min(b.type === "codeBlock" ? lines.length - at - later : own, lines.length - at));
    out.push(withText(b, lines.slice(at, at + take).join("\n")));
    at += take;
  }
  return [...out, ...lines.slice(at).map(paragraph)];
}

/** The note with its text now `text`. */
export function mergeVaultNoteText(doc: unknown, text: string): PmNode {
  const note = vaultNoteDoc(doc);
  const blocks = note.content ?? [];
  const lines = text.split("\n");
  if (vaultNoteText(note) === text) return note;
  const height = blocks.map((b) => (silent(b) ? 0 : inlineText(b).split("\n").length));
  const same = (i: number, j: number) => !silent(blocks[i]!) && inlineText(blocks[i]!) === lines.slice(j, j + height[i]!).join("\n");
  // The longest run of blocks still there, in order. (A very long note rewritten whole is matched from its ends only.)
  const n = blocks.length;
  const m = lines.length;
  const pairs: [number, number][] = [];
  if (n * m <= 4_000_000) {
    const best = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--) {
        let v = Math.max(best[i + 1]![j]!, best[i]![j + 1]!);
        if (same(i, j)) v = Math.max(v, 1 + best[i + 1]![j + height[i]!]!);
        best[i]![j] = v;
      }
    for (let i = 0, j = 0; i < n && j < m; ) {
      if (same(i, j) && best[i]![j] === 1 + best[i + 1]![j + height[i]!]!) {
        pairs.push([i, j]);
        j += height[i++]!;
      } else if (best[i + 1]![j]! >= best[i]![j + 1]!) i++;
      else j++;
    }
  } else {
    for (let i = 0, j = 0; i < n && j < m; i++) {
      if (silent(blocks[i]!)) continue;
      if (!same(i, j)) break;
      pairs.push([i, j]);
      j += height[i]!;
    }
  }
  const content: PmNode[] = [];
  let i = 0;
  let j = 0;
  for (const [pi, pj] of [...pairs, [n, m] as [number, number]]) {
    content.push(...replaced(blocks.slice(i, pi), lines.slice(j, pj)));
    if (pi < n) content.push(blocks[pi]!);
    i = pi + 1;
    j = pj + (height[pi] ?? 0);
  }
  return { ...note, content: content.length ? content : [paragraph("")] };
}

const BLOCKS = new Set(["paragraph", "heading", "bulleted", "numbered", "todo", "quote", "codeBlock", "divider"]);
const MARKS = new Set(["bold", "italic", "underline", "strike", "code", "textColor", "highlight"]);
const plainAttrs = (a: unknown) => a === undefined || (!!a && typeof a === "object" && !Array.isArray(a) && Object.values(a).every((v) => v === null || ["string", "number", "boolean"].includes(typeof v)));

/** A document sent to be saved, or null when it holds anything a vault note can't (images, links, embeds, mentions). */
export function readVaultNoteDoc(json: string): PmNode | null {
  let doc: PmNode;
  try {
    doc = JSON.parse(json) as PmNode;
  } catch {
    return null;
  }
  if (!doc || doc.type !== "doc" || !Array.isArray(doc.content) || !doc.content.length) return null;
  const inline = (n: PmNode, code: boolean) =>
    !!n &&
    ((n.type === "hardBreak" && !code) || (n.type === "text" && typeof n.text === "string" && n.text.length > 0)) &&
    (n.marks === undefined || (Array.isArray(n.marks) && (!code || !n.marks.length) && n.marks.every((m) => MARKS.has(m?.type) && plainAttrs(m.attrs))));
  const ok = doc.content.every((b) => !!b && BLOCKS.has(b.type ?? "") && plainAttrs(b.attrs) && (b.content === undefined || (Array.isArray(b.content) && b.type !== "divider" && b.content.every((n) => inline(n, b.type === "codeBlock")))));
  return ok ? { type: "doc", content: doc.content } : null;
}
