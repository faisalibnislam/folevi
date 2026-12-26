// Changing a note that's already written, from outside the editor: exact text replaced, lines replaced, added or
// removed by id, and a whole note rewritten from Markdown. Pure functions over a note's blocks, used by connected
// apps and the REST API (convex/lib/apps/edit.ts), Foli AI's edits (convex/lib/ai/tools/execute.ts) and, for
// encrypted notes, the person's own device (apps/web/src/lib/e2ee/features/inbox.ts). They say which blocks to
// write and which to remove; the caller makes the sync operations.
import type { InlineNode, Mark } from "./generated/schema";
import { blocksToMarkdown, markdownToBlocks, parseInlineMarkdown } from "./markdown";
import { canonicalJson } from "./parse";
import { rankSequence } from "./rank";
import { normalizeInline, plainText } from "./richtext";
import { flattenTree } from "./tree";
import type { WireBlock } from "./types";

export type NoteEditProblem = "not_found" | "ambiguous" | "invalid" | "would_lose";

/** An edit that can't be made; the message is for whoever asked. */
export class NoteEditError extends Error {
  constructor(
    readonly problem: NoteEditProblem,
    message: string,
  ) {
    super(message);
    this.name = "NoteEditError";
  }
}

/** A block to write: `base` is the revision it's based on (null for a new block). */
export interface BlockWrite {
  block: WireBlock;
  base: number | null;
  fields: ("content" | "position")[];
}

export interface NoteChanges {
  writes: BlockWrite[];
  /** Ids of blocks to remove. */
  deletes: string[];
}

// ---------------------------------------------------------------------------------------------------
// Lines, by id
// ---------------------------------------------------------------------------------------------------

export interface LineEdit {
  action: "replace" | "insert" | "delete";
  /** The line to replace or delete. */
  blockId?: string;
  /** insert: the line to add after (left out: at the top). */
  afterBlockId?: string | null;
  markdown?: string;
}

type Parse = (markdown: string) => WireBlock[];

/** The rank of the block after `row` among its siblings (null: it's the last). */
function nextSiblingRank(rows: readonly WireBlock[], row: WireBlock): string | null {
  let next: string | null = null;
  for (const r of rows) if (r.parentId === row.parentId && r.rank > row.rank && (next === null || r.rank < next)) next = r.rank;
  return next;
}

const firstRootRank = (rows: readonly WireBlock[]) => rows.filter((r) => r.parentId === null).reduce<string | null>((m, r) => (m === null || r.rank < m ? r.rank : m), null);

const withoutRevision = (b: WireBlock): WireBlock => {
  const { revision: _revision, ...rest } = b;
  return rest;
};

/**
 * Lines replaced, added and removed. A replaced line keeps its id (its comments and history stay with it); more
 * lines than one follow it. Every id must be a line of the note.
 */
export function editLines(rows: readonly WireBlock[], edits: readonly LineEdit[], parse: Parse): NoteChanges {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const missing = (id: string | null | undefined): never => {
    throw new NoteEditError("not_found", `There's no line "${(id ?? "").slice(0, 64)}" in this note anymore.`);
  };
  for (const e of edits) {
    if (e.action === "insert" ? e.afterBlockId && !byId.has(e.afterBlockId) : !byId.has(e.blockId ?? "")) missing(e.action === "insert" ? e.afterBlockId : e.blockId);
    // Columns hold only columns, and tabs only tabs: words go inside one of them.
    const at = byId.get((e.action === "insert" ? e.afterBlockId : e.blockId) ?? "")?.type;
    if ((e.action !== "delete" && (at === "column" || at === "tab")) || (e.action === "replace" && (at === "columns" || at === "tabs"))) throw new NoteEditError("invalid", `That line is ${at === "columns" || at === "tabs" ? at : `a ${at}`}, which only holds other lines. Use the id of a line inside it.`);
  }
  const writes: BlockWrite[] = [];
  const deletes: string[] = [];
  // New blocks after each anchor (a replaced block's extra blocks, inserts after it, or at the top) are
  // counted first and spread evenly over the gap to the next block in one go: one after the other, each
  // between the last and the next, ranks would grow a character every few blocks (long, then refused).
  const adding = edits.filter((e) => e.action !== "delete");
  const anchorOf = (e: LineEdit) => (e.action === "replace" ? byId.get(e.blockId!)! : e.afterBlockId ? byId.get(e.afterBlockId)! : null);
  const parsed = new Map(adding.map((e) => [e, parse(e.markdown ?? "")]));
  const counts = new Map<string, number>();
  for (const e of adding) {
    const top = parsed.get(e)!.filter((x) => x.parentId === null).length;
    const key = anchorOf(e)?.id ?? "";
    counts.set(key, (counts.get(key) ?? 0) + Math.max(0, e.action === "replace" ? top - 1 : top));
  }
  const pools = new Map<string, string[]>();
  for (const [key, count] of counts) {
    const anchor = key ? byId.get(key)! : null;
    pools.set(key, rankSequence(count, anchor?.rank ?? null, anchor ? nextSiblingRank(rows, anchor) : firstRootRank(rows)));
  }
  const add = (block: WireBlock) => writes.push({ block, base: null, fields: ["content", "position"] });
  for (const e of edits) {
    if (e.action === "delete") {
      deletes.push(e.blockId!);
      continue;
    }
    const anchor = anchorOf(e);
    const parentId = anchor?.parentId ?? null;
    const pool = pools.get(anchor?.id ?? "")!;
    const fresh = parsed.get(e)!;
    const top = fresh.filter((x) => x.parentId === null);
    if (e.action === "replace") {
      // The first new block takes the old one's place (and id); the rest follow it.
      const first = top[0];
      if (!first) continue;
      for (const x of fresh) if (x.parentId === first.id) x.parentId = anchor!.id;
      for (const x of top.slice(1)) {
        x.parentId = parentId;
        x.rank = pool.shift()!;
      }
      // The same kind of line keeps what Markdown doesn't show (a to-do's priority, who it's for, its reminder).
      const kept = first.type === anchor!.type && !(first.type in HELD) ? changedLine(anchor!, first) : first;
      writes.push({ block: { ...withoutRevision(kept), id: anchor!.id, parentId: anchor!.parentId, rank: anchor!.rank }, base: anchor!.revision ?? null, fields: ["content"] });
      for (const x of fresh) if (x !== first) add(x);
    } else {
      for (const x of top) {
        x.parentId = parentId;
        x.rank = pool.shift()!;
      }
      for (const x of fresh) add(x);
    }
  }
  return { writes, deletes };
}

// ---------------------------------------------------------------------------------------------------
// Exact text
// ---------------------------------------------------------------------------------------------------

export interface TextEdit {
  find: string;
  replace: string;
  /** Every match, instead of exactly one. */
  all?: boolean;
}

/** Where `find` starts in `text`, one after the other (never overlapping). */
function matches(text: string, find: string): number[] {
  const out: number[] = [];
  for (let at = text.indexOf(find); at !== -1; at = text.indexOf(find, at + find.length)) out.push(at);
  return out;
}

/** Whether the piece from `from` to `to` starts and ends at whole mentions, dates and page links. */
function wholeAtoms(nodes: readonly InlineNode[], from: number, to: number): boolean {
  let at = 0;
  for (const n of nodes) {
    const end = at + plainText([n]).length;
    if (n.type !== "text" && at < to && end > from && (from > at || to < end)) return false;
    at = end;
  }
  return true;
}

/** `nodes` with the text from `from` to `to` replaced; plain words take the formatting of what they replace. */
function splice(nodes: readonly InlineNode[], from: number, to: number, by: readonly InlineNode[]): InlineNode[] {
  const before: InlineNode[] = [];
  const after: InlineNode[] = [];
  let marks: Mark[] | undefined;
  let found = false;
  let at = 0;
  for (const n of nodes) {
    const text = plainText([n]);
    const end = at + text.length;
    if (!found && end > from && at < to) {
      found = true;
      if (n.type === "text") marks = n.marks;
    }
    if (n.type !== "text") {
      if (end <= from) before.push(n);
      else if (at >= to) after.push(n);
    } else {
      if (at < from) before.push({ ...n, text: n.text.slice(0, from - at) });
      if (end > to) after.push({ ...n, text: n.text.slice(Math.max(0, to - at)) });
    }
    at = end;
  }
  const formatted = by.some((n) => n.type !== "text" || (n.marks?.length ?? 0) > 0);
  const middle = formatted || !marks ? by : by.map((n) => (n.type === "text" ? { ...n, marks } : n));
  return normalizeInline([...before, ...middle, ...after]);
}

/** A piece of a block that holds text: its words, or a table's cell, its code, a picture's caption. */
interface Field {
  text: string;
  replace(at: number, length: number, edit: TextEdit, by: readonly InlineNode[]): void;
  whole(at: number, length: number): boolean;
}

function fieldsOf(block: WireBlock): Field[] {
  const p = block.props as Record<string, unknown>;
  const inline = (get: () => InlineNode[], set: (n: InlineNode[]) => void): Field => ({
    text: plainText(get()),
    whole: (at, length) => wholeAtoms(get(), at, at + length),
    replace: (at, length, _edit, by) => set(splice(get(), at, at + length, by)),
  });
  const plain = (key: string): Field => ({
    text: String(p[key] ?? ""),
    whole: () => true,
    replace: (at, length, edit) => {
      const now = String(p[key] ?? "");
      p[key] = now.slice(0, at) + edit.replace + now.slice(at + length);
    },
  });
  const out: Field[] = [inline(() => block.text, (n) => (block.text = n))];
  if (block.type === "code") out.push(plain("code"));
  if (block.type === "image" && typeof p.caption === "string") out.push(plain("caption"));
  if (block.type === "table" && Array.isArray(p.rows)) {
    for (const row of p.rows as InlineNode[][][]) row.forEach((_, i) => out.push(inline(() => row[i]!, (n) => (row[i] = n))));
  }
  return out;
}

const copyBlock = (b: WireBlock): WireBlock => JSON.parse(JSON.stringify(b)) as WireBlock;

/** What a line's own Markdown mark says besides its kind: ticked or not, how big a heading, when it's due. */
const MARKED = ["checked", "level", "dueDate", "dueTime"] as const;
const markOf = (b: WireBlock, key: (typeof MARKED)[number]) => (b.props as Record<string, unknown>)[key] ?? (key === "checked" ? false : undefined);

/** One line of Markdown as the block it makes (null when it's none, or several). */
function oneLine(markdown: string): WireBlock | null {
  const { blocks } = markdownToBlocks(markdown, { titleFromHeading: false, frontMatter: false });
  return blocks.length === 1 ? blocks[0]! : null;
}

/**
 * Exact text replaced, inside one line at a time. `find` is the text as read, or as the Markdown shows it
 * ("**Plan** B", "- [ ] Call Sam"). It must be there exactly once unless the edit says `all`.
 */
export function replaceText(rows: readonly WireBlock[], edits: readonly TextEdit[]): NoteChanges {
  const now = new Map(rows.map((r) => [r.id, r]));
  const order = flattenTree(rows).map((e) => e.block.id);
  const changed = new Set<string>();
  for (const e of edits) {
    if (!e.find.trim()) throw new NoteEditError("invalid", '"find" can\'t be empty.');
    const quoted = `"${e.find.trim().replace(/\s+/g, " ").slice(0, 80)}"`;
    let find = e.find;
    let by: InlineNode[] = parseInlineMarkdown(e.replace);
    // Looking for a line with its mark ("- [ ] Call Sam"): only the start of a line of that kind, marked that way.
    let mark: WireBlock | null = null;
    let newMark: WireBlock | null = null;
    const found = () => {
      const out: { id: string; field: number; at: number }[] = [];
      for (const id of order) fieldsOf(copyBlock(now.get(id)!)).forEach((f, field) => {
        if (mark) {
          const b = now.get(id)!;
          if (field === 0 && b.type === mark.type && f.text.startsWith(find) && f.whole(0, find.length) && MARKED.every((k) => markOf(mark!, k) === (k in mark!.props || k === "checked" ? markOf(b, k) : undefined))) out.push({ id, field, at: 0 });
          return;
        }
        for (const at of matches(f.text, find)) if (f.whole(at, find.length)) out.push({ id, field, at });
      });
      return out;
    };
    let hits = found();
    if (!hits.length) {
      // As the Markdown shows it: the words without the marks round them, and without the line's own mark.
      const line = oneLine(e.find.trim());
      const words = line ? plainText(line.text) : "";
      if (line && words && words !== e.find) {
        const marked = !["paragraph"].includes(line.type);
        const to = marked ? oneLine(e.replace.trim()) : null;
        if (marked && e.replace.trim() && to?.type !== line.type) {
          throw new NoteEditError("invalid", `Replacing ${quoted} would change what kind of line it is. Replace the line by its id instead.`);
        }
        find = words;
        if (marked) {
          by = to?.text ?? [];
          mark = line;
          newMark = to;
        }
        hits = found();
      }
    }
    if (!hits.length) {
      throw new NoteEditError("not_found", /\n/.test(e.find.trim()) ? `${quoted} spans several lines. Change one line at a time, or replace lines by their ids.` : `${quoted} isn't in this note. Read it again: the text must match exactly.`);
    }
    if (/\n/.test(e.replace) && hits.some((h) => !(now.get(h.id)!.type === "code"))) {
      throw new NoteEditError("invalid", "The new text can't have line breaks. Replace or insert lines by id to add lines.");
    }
    if (hits.length > 1 && !e.all) throw new NoteEditError("ambiguous", `${quoted} is in this note ${hits.length} times. Give more of the text around it, or set "all" to change every one.`);
    // From the end back, so earlier places stay where they are.
    for (const h of [...hits].reverse()) {
      const block = changed.has(h.id) ? now.get(h.id)! : copyBlock(now.get(h.id)!);
      fieldsOf(block)[h.field]!.replace(h.at, find.length, e, by);
      // "- [ ]" to "- [x]", "#" to "##", another due date: the mark changes with the words.
      if (mark && newMark) {
        const props = block.props as Record<string, unknown>;
        for (const k of MARKED) {
          const next = markOf(newMark, k);
          if (next === markOf(mark, k)) continue;
          if (next === undefined) delete props[k];
          else props[k] = next;
        }
      }
      now.set(h.id, block);
      changed.add(h.id);
    }
  }
  const before = new Map(rows.map((r) => [r.id, r]));
  const writes: BlockWrite[] = [];
  for (const id of order) {
    if (!changed.has(id)) continue;
    const block = now.get(id)!;
    const old = before.get(id)!;
    if (canonicalJson([old.text, old.props]) !== canonicalJson([block.text, block.props])) writes.push({ block: withoutRevision(block), base: old.revision ?? null, fields: ["content"] });
  }
  return { writes, deletes: [] };
}

// ---------------------------------------------------------------------------------------------------
// The whole note
// ---------------------------------------------------------------------------------------------------

/** Blocks Markdown shows only in part, or not at all: a rewrite never drops one without being told. */
const HELD: Record<string, string> = {
  collection: "a database",
  synced: "synced content",
  whiteboard: "a drawing",
  flowchart: "a flowchart",
  mindmap: "a mind map",
  chart: "a chart",
  stickies: "sticky notes",
  wireframe: "a wireframe",
  columns: "columns",
  tabs: "tabs",
};
const CONTAINERS = new Set(["columns", "column", "tabs", "tab"]);

/** How a note's Markdown names one of its files, both ways: ![alt](folevi-file:ID). */
export const FILE_REF = "folevi-file:";

export interface RewriteOptions {
  /** A file the new Markdown may use, by its id (null: not one of the note's). */
  file?: (fileId: string) => { name: string; size: number; mimeType: string; image: boolean } | null;
  newId?: () => string;
}

/** Markdown an app wrote, as blocks: its `folevi-file:` references become the note's pictures and files. */
export function blocksFromApp(markdown: string, opts: RewriteOptions = {}): WireBlock[] {
  const refer = (src: string) => {
    if (!src.startsWith(FILE_REF)) return null;
    const fileId = decodeURIComponent(src.slice(FILE_REF.length));
    const file = opts.file?.(fileId);
    if (!file) throw new NoteEditError("invalid", `There's no file "${fileId.slice(0, 64)}" in this note. Add it first.`);
    return { fileId, ...file };
  };
  return markdownToBlocks(markdown, {
    titleFromHeading: false,
    ...(opts.newId ? { newId: opts.newId } : {}),
    resolveImage: (src) => {
      const f = refer(src);
      return f?.image ? { fileId: f.fileId } : null;
    },
    resolveFile: refer,
  }).blocks;
}

/** What a block looks like once it has been through Markdown, to tell which lines an app left as they were. */
function shape(b: Pick<WireBlock, "type" | "text" | "props">): string {
  return canonicalJson([b.type, b.text, b.props]);
}

function shapeThroughMarkdown(b: WireBlock, opts: RewriteOptions): string | null {
  const alone = { ...b, parentId: null };
  const back = blocksFromApp(blocksToMarkdown([alone], { resolveFile: (id) => FILE_REF + id }), opts);
  return back.length ? back.map(shape).join("\n") : null;
}

/** How alike two pieces of text are, by the pairs of letters they share (0 to 1). */
function likeness(a: string, b: string): number {
  if (a === b) return 1;
  const pairs = (s: string) => {
    const out = new Map<string, number>();
    const t = s.toLowerCase().slice(0, 600);
    for (let i = 0; i < t.length - 1; i++) out.set(t.slice(i, i + 2), (out.get(t.slice(i, i + 2)) ?? 0) + 1);
    return out;
  };
  const x = pairs(a);
  const y = pairs(b);
  let shared = 0;
  let total = 0;
  for (const [k, n] of x) {
    shared += Math.min(n, y.get(k) ?? 0);
    total += n;
  }
  for (const n of y.values()) total += n;
  return total ? (2 * shared) / total : 0;
}

/** Pairs of equal entries, in order (the longest run of them), as [index in a, index in b]. */
function commonOrder(a: readonly string[], b: readonly string[]): [number, number][] {
  const out: [number, number][] = [];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) out.push([start, start++]);
  let endA = a.length;
  let endB = b.length;
  const tail: [number, number][] = [];
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) tail.push([--endA, --endB]);
  const n = endA - start;
  const m = endB - start;
  if (n && m) {
    if (n * m <= 4_000_000) {
      const w = m + 1;
      const t = new Uint16Array((n + 1) * w);
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = a[start + i] === b[start + j] ? t[(i + 1) * w + j + 1]! + 1 : Math.max(t[(i + 1) * w + j]!, t[i * w + j + 1]!);
      for (let i = 0, j = 0; i < n && j < m; ) {
        if (a[start + i] === b[start + j]) out.push([start + i++, start + j++]);
        else if (t[(i + 1) * w + j]! >= t[i * w + j + 1]!) i++;
        else j++;
      }
    } else {
      // Far too long to compare every line with every other: the next one like it, going forward only.
      const at = new Map<string, number[]>();
      for (let j = start; j < endB; j++) at.set(b[j]!, [...(at.get(b[j]!) ?? []), j]);
      let from = start;
      for (let i = start; i < endA; i++) {
        const j = at.get(a[i]!)?.find((x) => x >= from);
        if (j !== undefined && j - from < 200) {
          out.push([i, j]);
          from = j + 1;
        }
      }
    }
  }
  return [...out, ...tail.reverse()];
}

/** Mentions, dates and page links Markdown wrote as words, put back where the new line still has those words. */
function relink(old: readonly InlineNode[], next: readonly InlineNode[]): InlineNode[] {
  let nodes = [...next];
  for (const atom of old) {
    if (atom.type === "text") continue;
    const words = atom.type === "pageLink" ? `[[${atom.label || "Untitled"}]]` : plainText([atom]);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]!;
      const at = n.type === "text" ? n.text.indexOf(words) : -1;
      if (n.type !== "text" || at === -1 || !words) continue;
      nodes = [...nodes.slice(0, i), { ...n, text: n.text.slice(0, at) }, atom, { ...n, text: n.text.slice(at + words.length) }, ...nodes.slice(i + 1)];
      break;
    }
  }
  return normalizeInline(nodes);
}

/** A line the app changed: its new words and marks, with what Markdown doesn't carry (a task's priority, …) kept. */
function changedLine(old: WireBlock, next: WireBlock): WireBlock {
  const was = old.props as Record<string, unknown>;
  // Another picture or file: its size and name are its own.
  if (was.fileId !== (next.props as Record<string, unknown>).fileId) return { ...next, id: old.id };
  const props: Record<string, unknown> = { ...was, ...(next.props as Record<string, unknown>) };
  if (old.type === "todo" && (next.props as Record<string, unknown>).dueDate === undefined) for (const key of ["dueDate", "dueTime"]) delete props[key];
  if (old.type === "toggle" && "collapsed" in was) props.collapsed = was.collapsed;
  if (old.type === "table") {
    const a = (was.rows as InlineNode[][][] | undefined) ?? [];
    const b = ((next.props as Record<string, unknown>).rows as InlineNode[][][] | undefined) ?? [];
    if (a[0]?.length !== b[0]?.length) return { ...next, id: old.id, props: next.props };
    // Cells that still show the same keep what they hold (a formula, a mention).
    const shown = markdownToBlocks(blocksToMarkdown([{ ...old, parentId: null }]), { titleFromHeading: false }).blocks[0];
    const before = shown?.type === "table" ? ((shown.props as Record<string, unknown>).rows as InlineNode[][][]) : [];
    if (before.length === a.length) props.rows = b.map((row, r) => row.map((cell, c) => (before[r]?.[c] && plainText(before[r]![c]!) === plainText(cell) ? a[r]![c]! : cell)));
  }
  return { ...next, id: old.id, text: relink(old.text, next.text), props };
}

/**
 * The note as `markdown` says it, changing only what differs: lines that stayed the same aren't touched, a line
 * whose words changed keeps its id (its comments, task and history stay with it), and the rest is added or removed.
 * Refused when it would drop something Markdown can't hold.
 */
export function rewriteNote(rows: readonly WireBlock[], markdown: string, opts: RewriteOptions = {}): NoteChanges {
  const holds = rows.find((r) => CONTAINERS.has(r.type));
  const lose = (what: string): never => {
    throw new NoteEditError("would_lose", `This note has ${what}, which a rewrite from Markdown would lose. Change its lines with edits instead, or remove it in Folevi first.`);
  };
  if (holds) lose(HELD[holds.type] ?? (holds.type === "column" ? HELD.columns! : HELD.tabs!));

  const old = flattenTree(rows).map((e) => e.block);
  // The note's own files as its lines show them (a file renamed there keeps its name), then any other it may use.
  const own = new Map(
    old.flatMap((b) => {
      const p = b.props as Record<string, unknown>;
      return typeof p.fileId === "string" ? [[p.fileId, { name: String(p.name ?? ""), size: Number(p.size ?? 0), mimeType: String(p.mimeType ?? ""), image: b.type === "image" }] as const] : [];
    }),
  );
  const parse: RewriteOptions = { ...opts, file: (id) => own.get(id) ?? opts.file?.(id) ?? null };
  const next = flattenTree(blocksFromApp(markdown, parse)).map((e) => e.block);
  const oldShapes = old.map((b) => shapeThroughMarkdown(b, parse));
  // Lines with nothing Markdown shows (a blank line) go with the line before them.
  const shown = old.map((_, i) => i).filter((i) => oldShapes[i] !== null);
  const newShapes = next.map(shape);
  const pairs = commonOrder(shown.map((i) => oldShapes[i]!), newShapes).map(([i, j]): [number, number] => [shown[i]!, j]);

  const oldOf = new Map<number, { old: WireBlock; same: boolean }>();
  for (const [i, j] of pairs) oldOf.set(j, { old: old[i]!, same: true });
  const keptOld = new Set(pairs.map(([i]) => i));
  // A line that only moved is the same line.
  const loose = new Map<string, number[]>();
  for (const i of shown) if (!keptOld.has(i)) loose.set(oldShapes[i]!, [...(loose.get(oldShapes[i]!) ?? []), i]);
  newShapes.forEach((s, j) => {
    const i = oldOf.has(j) ? undefined : loose.get(s)?.shift();
    if (i === undefined) return;
    oldOf.set(j, { old: old[i]!, same: true });
    keptOld.add(i);
  });
  // Then a new line is an old one with other words, when they're between the same lines, the same kind and alike.
  const gaps = [...pairs, [old.length, next.length] as [number, number]];
  let fromOld = 0;
  let fromNew = 0;
  for (const [toOld, toNew] of gaps) {
    const free = shown.filter((i) => i >= fromOld && i < toOld && !keptOld.has(i));
    let at = 0;
    for (let j = fromNew; j < toNew; j++) {
      if (oldOf.has(j)) continue;
      let best = -1;
      let score = 0;
      for (let k = at; k < Math.min(free.length, at + 40); k++) {
        const o = old[free[k]!]!;
        if (o.type !== next[j]!.type) continue;
        const words = (b: WireBlock) => plainText(b.text) || canonicalJson(b.props);
        const s = o.type in HELD ? 1 : likeness(words(o), words(next[j]!));
        if (s > score) {
          score = s;
          best = k;
        }
      }
      if (best === -1 || score < 0.35) continue;
      oldOf.set(j, { old: old[free[best]!]!, same: false });
      keptOld.add(free[best]!);
      at = best + 1;
    }
    fromOld = toOld + 1;
    fromNew = toNew + 1;
  }

  for (const i of shown) if (!keptOld.has(i) && old[i]!.type in HELD) lose(HELD[old[i]!.type]!);
  // (One Markdown shows nothing of, an empty chart say, would go without anyone having seen it.)
  for (let i = 0; i < old.length; i++) if (oldShapes[i] === null && old[i]!.type in HELD) lose(HELD[old[i]!.type]!);

  const ids = new Map(next.map((b, j) => [b.id, oldOf.get(j)?.old.id ?? b.id] as const));
  const result = next.map((b, j): { block: WireBlock; old: WireBlock | null; same: boolean } => {
    const kept = oldOf.get(j);
    const parentId = b.parentId === null ? null : (ids.get(b.parentId) ?? null);
    if (!kept) return { block: { ...b, parentId }, old: null, same: false };
    return { block: { ...(kept.same ? withoutRevision(kept.old) : changedLine(kept.old, b)), parentId }, old: kept.old, same: kept.same };
  });

  // Blank lines stay after the line they followed, when that line stays.
  const survivors = new Set(result.filter((r) => r.old).map((r) => r.old!.id));
  const blanksAfter = new Map<string, WireBlock[]>();
  const removed = new Set<string>();
  const siblings = new Map<string | null, WireBlock[]>();
  for (const b of old) siblings.set(b.parentId, [...(siblings.get(b.parentId) ?? []), b]);
  old.forEach((b, i) => {
    if (keptOld.has(i)) return;
    if (oldShapes[i] !== null) {
      removed.add(b.id);
      return;
    }
    const line = siblings.get(b.parentId)!;
    let k = line.indexOf(b) - 1;
    while (k >= 0 && oldShapes[old.indexOf(line[k]!)] === null) k--;
    const prev = k >= 0 ? line[k]! : null;
    if (prev && survivors.has(prev.id)) blanksAfter.set(prev.id, [...(blanksAfter.get(prev.id) ?? []), b]);
    else removed.add(b.id);
  });

  // Each parent's lines in their new order; lines still in order keep their rank, the rest get one in between.
  const lists = new Map<string | null, { block: WireBlock; old: WireBlock | null; same: boolean }[]>();
  const push = (r: { block: WireBlock; old: WireBlock | null; same: boolean }) => lists.set(r.block.parentId, [...(lists.get(r.block.parentId) ?? []), r]);
  for (const r of result) {
    push(r);
    for (const blank of r.old ? (blanksAfter.get(r.old.id) ?? []) : []) push({ block: { ...withoutRevision(blank), parentId: r.block.parentId }, old: blank, same: true });
  }
  const writes: BlockWrite[] = [];
  const placed = new Map<string, BlockWrite>();
  for (const [parentId, list] of lists) {
    const stays = inOrder(list.map((r) => (r.old && r.old.parentId === parentId ? r.old.rank : null)));
    for (let i = 0; i < list.length; ) {
      if (stays.has(i)) {
        list[i]!.block.rank = list[i]!.old!.rank;
        i++;
        continue;
      }
      let j = i;
      while (j < list.length && !stays.has(j)) j++;
      const ranks = rankSequence(j - i, i > 0 ? list[i - 1]!.block.rank : null, j < list.length ? list[j]!.old!.rank : null);
      for (let k = i; k < j; k++) list[k]!.block.rank = ranks[k - i]!;
      i = j;
    }
    for (const r of list) {
      const moved = !r.old || r.old.parentId !== r.block.parentId || r.old.rank !== r.block.rank;
      const reworded = !r.same && (!r.old || shape(r.old) !== shape(r.block));
      if (!moved && !reworded) continue;
      placed.set(r.block.id, { block: r.block, base: r.old ? (r.old.revision ?? null) : null, fields: [...(reworded || !r.old ? (["content"] as const) : []), ...(moved ? (["position"] as const) : [])] });
    }
  }
  // Parents before what's under them.
  for (const r of result) if (placed.has(r.block.id)) writes.push(placed.get(r.block.id)!);
  for (const [id, w] of placed) if (!result.some((r) => r.block.id === id)) writes.push(w);
  // Deepest first: a line is only removed once nothing is left under it (a long change goes in several steps).
  return { writes, deletes: [...removed].reverse() };
}

/** The places whose ranks can stay as they are: the longest run of them already going up. */
function inOrder(ranks: readonly (string | null)[]): Set<number> {
  const tails: number[] = [];
  const before = new Map<number, number>();
  ranks.forEach((rank, i) => {
    if (rank === null) return;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ranks[tails[mid]!]! < rank) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) before.set(i, tails[lo - 1]!);
    tails[lo] = i;
  });
  const out = new Set<number>();
  for (let i: number | undefined = tails[tails.length - 1]; i !== undefined; i = before.get(i)) out.add(i);
  return out;
}
