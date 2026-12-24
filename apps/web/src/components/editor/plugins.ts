import { Extension, InputRule, type Editor } from "@tiptap/core";
import { NodeSelection, Plugin, PluginKey, Selection, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Fragment, Slice, type Node as PMNode } from "@tiptap/pm/model";
import { AddMarkStep, RemoveMarkStep, ReplaceStep } from "@tiptap/pm/transform";
import { closeHistory, undo } from "@tiptap/pm/history";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { LIMITS, normalizeLanguage, ulid } from "@folevi/editor-schema";
import { blocksInSelection, changeDepth, deleteBlocks, duplicateBlocks, endHistoryGroup, moveBlock, normalizeDepths, turnInto } from "./commands";
import { keepShortcut } from "./noteHistory";
import { foldToggle } from "./toggleFold";
import { iosEngine } from "./iosInput";
import { TEXT_NODES } from "./convert";
import { hiddenIndices, neighbourIndex, syncDomSelection } from "./blockSelectionState";
import { layoutOf, tabFloor, tabsKey, type TabLayout } from "./tabs/tabsState";
import { baseDepth as columnDepth, rowOf } from "./columns/columnsModel";
import { setBlockSelection } from "./blockSelection";
import { inlineShortcut } from "./inlineShortcuts";
import { sliceToText } from "./clipboardText";
import { clipboardSerializer } from "./clipboardHtml";
import { announce } from "@/lib/a11y/announce";

/** How long after a click a key may arrive before the browser has said where the click put the caret. */
const CLICK_SETTLE_MS = 500;

/**
 * A key pressed right after a click goes where the click put the caret. ProseMirror learns of the new caret
 * from the browser's "selectionchange", which comes a moment after the click; a key that arrives first (the
 * first click into a note that just opened, which also focuses it, is the usual case) would act on the old
 * selection, the start of the note. So shortly after a click, the caret is read from the page before any
 * key is handled.
 */
export const CaretAfterClick = Extension.create({
  name: "caretAfterClick",
  addProseMirrorPlugins() {
    let clickedAt = 0;
    return [
      new Plugin({
        key: new PluginKey("caretAfterClick"),
        props: {
          handleDOMEvents: {
            mousedown: () => {
              clickedAt = Date.now();
              return false;
            },
            keydown: (view, event) => {
              if (!clickedAt || Date.now() - clickedAt > CLICK_SETTLE_MS || event.isComposing || event.keyCode === 229) return false;
              clickedAt = 0;
              syncDomSelection(view);
              return false;
            },
          },
        },
      }),
    ];
  },
});

/** Every top-level block has a unique id; depth is always valid. Runs after every transaction. */
/** The empty line made for a composition that started over a selected block (see compositionend). */
let freshLine: { view: EditorView; pos: number } | null = null;

/** The keys that write: what an input method may take to compose with (not Shift, Backspace, an arrow…). */
const WRITING_KEY = /^(?:$|Unidentified$|Key|Digit|Numpad|Intl|Back(?:quote|slash)|Minus|Equal|Bracket|Semicolon|Quote|Comma|Period|Slash)/;

/** A key press an input method took to compose with, at a computer (a touch keyboard says 229 for every key). */
function composesText(event: KeyboardEvent): boolean {
  if (event.keyCode !== 229 || event.isComposing || event.metaKey || event.ctrlKey) return false;
  if (iosEngine() || /Android/.test(navigator.userAgent)) return false;
  return WRITING_KEY.test(event.code) && event.code !== "NumpadEnter";
}

/** A new line after a selected block (a picture, a divider, a table), for what is about to be composed. */
function lineForComposition(view: EditorView): void {
  const { state } = view;
  const sel = state.selection;
  if (!(sel instanceof NodeSelection) || !sel.node.isBlock || sel.$from.depth !== 0) return;
  const at = afterSubtree(state, sel.$from.index(0));
  const tr = state.tr.insert(at, state.schema.nodes.paragraph!.create({ id: null, depth: sel.node.attrs.depth }));
  tr.setSelection(TextSelection.create(tr.doc, at + 1));
  view.dispatch(tr);
  freshLine = { view, pos: at };
}

export const BlockIdentity = Extension.create({
  name: "blockIdentity",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("blockIdentity"),
        props: {
          // A right-click (or Control-click) is for the note's menu, which sets the selection itself;
          // ProseMirror's own handling would move focus back into the text under the open menu.
          handleDOMEvents: {
            mousedown: (_view, event) => event.button === 2 || (event.button === 0 && event.ctrlKey && /Mac/.test(navigator.platform)),
            // Cutting a range removes what Backspace would (a collapsed toggle's hidden lines stay, a code
            // block isn't merged into a line), while the clipboard gets the whole range as copied.
            cut: (view, event) => {
              if (!view.editable) return false;
              const visible = deleteVisibleRange(view.state);
              if (!visible || !event.clipboardData || view.state.selection.empty) return false;
              const { dom, text } = view.serializeForClipboard(view.state.selection.content());
              event.preventDefault();
              event.clipboardData.clearData();
              event.clipboardData.setData("text/html", dom.innerHTML);
              event.clipboardData.setData("text/plain", text);
              view.dispatch(visible.scrollIntoView().setMeta("uiEvent", "cut"));
              return true;
            },
            // An input method (Chinese, Japanese…) starting over a range through a collapsed toggle, or over a
            // selected block: make room the same way typing does, before the composition begins.
            compositionstart: (view) => {
              if (!view.editable) return false;
              const visible = deleteVisibleRange(view.state);
              if (visible) view.dispatch(visible);
              else lineForComposition(view);
              return false;
            },
            // With a picture or a divider selected WebKit (the Mac app, Safari) starts no composition at all, as there is
            // no text to write in, and what was composed was lost. The key an input method takes says so (229): the line
            // is made then.
            keydown: (view, event) => {
              if (view.editable && composesText(event)) lineForComposition(view);
              return false;
            },
            // Next to an image or table (views drawn by React) the browser restarts the composition after its
            // first letter, which then stays in front of what was composed ("kか"). The line was made empty for
            // this composition, so anything before the composed text is that stray letter.
            compositionend: (view, event) => {
              const fresh = freshLine;
              freshLine = null;
              if (!fresh || fresh.view !== view || !event.data) return false;
              const composed = event.data;
              setTimeout(() => {
                const node = view.state.doc.nodeAt(fresh.pos);
                if (!node || node.type.name !== "paragraph") return;
                const text = node.textContent;
                const extra = text.slice(0, text.length - composed.length);
                if (!text.endsWith(composed) || !extra || extra.length > 12 || !/^[\x21-\x7e]+$/.test(extra)) return;
                view.dispatch(view.state.tr.delete(fresh.pos + 1, fresh.pos + 1 + extra.length).setMeta("addToHistory", false));
              }, 0);
              return false;
            },
          },
          // ⌘-click (Ctrl-click elsewhere) opens links and page links; ProseMirror would also select the whole
          // line, so the next Backspace deleted it. The caret just goes where the click was.
          handleClick: (_view, _pos, event) => (isMac ? event.metaKey : event.ctrlKey),
          // Text for other apps: one line per block, Markdown-style.
          clipboardTextSerializer: (slice) => sliceToText(slice),
          // HTML for other apps too: real lists, tables and images (see clipboardHtml.ts).
          clipboardSerializer: clipboardSerializer(this.editor.schema),
          // Typing while a whole block (an image, a table, a divider…) is selected writes on a new line after
          // it instead of replacing it.
          handleTextInput: (view, _from, _to, text) => {
            const sel = view.state.selection;
            // Typing over a range that crosses a collapsed toggle replaces only what's visible.
            const visible = deleteVisibleRange(view.state);
            if (visible) {
              visible.insertText(text);
              view.dispatch(visible.scrollIntoView());
              return true;
            }
            if (!(sel instanceof NodeSelection) || !sel.node.isBlock || sel.$from.depth !== 0) return false;
            const { state } = view;
            // After the block and anything nested under it.
            const at = afterSubtree(state, sel.$from.index(0));
            const next = state.doc.nodeAt(at);
            const tr = state.tr;
            if (at === sel.to && next && next.type.name === "paragraph" && next.content.size === 0) {
              tr.insertText(text, at + 1);
              tr.setSelection(TextSelection.create(tr.doc, at + 1 + text.length));
            } else {
              tr.insert(at, state.schema.nodes.paragraph!.create({ id: null, depth: sel.node.attrs.depth }, state.schema.text(text)));
              tr.setSelection(TextSelection.create(tr.doc, at + 1 + text.length));
            }
            view.dispatch(tr.scrollIntoView());
            return true;
          },
          // Pasted (or dropped-in) blocks are copies: they get new ids, so the original keeps its comments,
          // links and sync identity. A block dragged within the note is a move and keeps its id.
          transformPasted: (slice, view) => {
            if ((view as unknown as { dragging?: { move?: boolean } | null }).dragging?.move) return slice;
            // Part of one line (a word, a sentence): just its text, so it never changes the line it lands in.
            const only = slice.content.childCount === 1 ? slice.content.firstChild : null;
            if (only && only.isTextblock && slice.openStart > 0 && slice.openEnd > 0 && view.state.selection.$from.parent.isTextblock) {
              return new Slice(only.content, 0, 0);
            }
            // Whole blocks: new ids (they're copies), nested relative to the line they're pasted on.
            const $from = view.state.selection.$from;
            const caretDepth = $from.depth >= 1 ? Number($from.node(1).attrs.depth ?? 0) : 0;
            let minDepth = Infinity;
            slice.content.forEach((node) => {
              if (node.attrs.depth !== undefined) minDepth = Math.min(minDepth, Number(node.attrs.depth ?? 0));
            });
            // A slice that starts mid-line joins the caret's line: the rest follows relative to its first line.
            const firstDepth = slice.content.firstChild?.attrs.depth;
            const shift = !Number.isFinite(minDepth) ? 0 : slice.openStart === 0 ? caretDepth - minDepth : firstDepth !== undefined ? caretDepth - Number(firstDepth ?? 0) : 0;
            let changed = false;
            const content: PMNode[] = [];
            slice.content.forEach((node) => {
              if (node.attrs.id || (shift && node.attrs.depth !== undefined)) {
                changed = true;
                const depth = node.attrs.depth === undefined ? undefined : Math.max(0, Math.min(LIMITS.maxDepth, Number(node.attrs.depth ?? 0) + shift));
                content.push(node.type.create({ ...node.attrs, id: null, ...(depth === undefined ? {} : { depth }) }, node.content, node.marks));
              } else content.push(node);
            });
            return changed ? new Slice(Fragment.from(content), slice.openStart, slice.openEnd) : slice;
          },
        },
        appendTransaction: (transactions, _old, state) => {
          if (!transactions.some((t) => t.docChanged)) return null;
          // Typing and formatting inside lines can't add, copy or move a block: no need to walk the note, unless
          // a line typed in has no id yet (a new note's first line).
          if (transactions.every((t) => !t.docChanged || (onlyEditsText(t) && editsIdentifiedLines(t)))) return null;
          const tr = state.tr;
          const seen = new Set<string>();
          let pos = 0;
          let prevDepth = -1;
          let depthFixed = false;
          state.doc.forEach((node) => {
            const id = node.attrs.id as string | null;
            let depth = Number(node.attrs.depth ?? 0);
            const max = Math.min(LIMITS.maxDepth, prevDepth + 1);
            const fixDepth = depth > max || depth < 0;
            if (fixDepth) depthFixed = true;
            if (fixDepth) depth = Math.max(0, max);
            if (!id || seen.has(id) || fixDepth) {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, id: !id || seen.has(id) ? ulid() : id, depth });
            }
            seen.add(id && !seen.has(id) ? id : "");
            prevDepth = depth;
            pos += node.nodeSize;
          });
          if (!tr.docChanged) return null;
          // Id fixes stay out of the undo history; a depth fix belongs to the edit that caused it, so undoing
          // that edit restores the nesting too.
          const remote = transactions.every((t) => t.getMeta("remote") || t.getMeta("addToHistory") === false);
          if (!depthFixed || remote) tr.setMeta("addToHistory", false);
          if (transactions.every((t) => t.getMeta("remote"))) tr.setMeta("remote", true);
          return tr;
        },
      }),
    ];
  },
});

export interface CommentSummary {
  /** Comments in the block's open threads. */
  count: number;
  lastActivityAt: number;
  unread: boolean;
  /** The latest people to comment (up to three). */
  authors: { name: string; avatarUrl: string | null }[];
}

export interface DecorationInputs {
  presence: { blockId: string; color: string; name: string }[];
  commentBlocks: Set<string>;
  selectedBlocks: Set<string>;
  conflictBlocks: Set<string>;
  /** Blocks with open comments get a small "2 comments · 8:18 AM" line under them. */
  commentSummaries?: Map<string, CommentSummary>;
  /** Opens a block's comment thread (from that line). Keep it stable: lines are cached by content. */
  onOpenComments?: (blockId: string) => void;
  /**
   * "Show editors": who last changed each block, as a colour and a label ("Ann · 3 hours ago"). `tint` also
   * washes the line in that colour ("Since you were away": the lines others changed).
   */
  authors?: Map<string, { color: string; label: string; tint?: boolean }>;
}

/** The top-level elements of blocks, in document order (skipping lines drawn between blocks, like comment lines). */
export function blockElements(dom: HTMLElement): HTMLElement[] {
  return ([...dom.children] as HTMLElement[]).filter((c) => !c.hasAttribute("data-fb-widget"));
}

const LIST_BLOCKS = new Set(["bulleted", "numbered", "todo"]);

function commentTime(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** The "2 comments · 8:18 AM" line under a commented block (plain DOM: it's a ProseMirror widget). */
function commentLine(blockId: string, depth: number, list: boolean, s: CommentSummary, open?: (blockId: string) => void): HTMLElement {
  const line = document.createElement("div");
  line.className = "fb-comment-line";
  line.setAttribute("data-fb-widget", "comments");
  line.contentEditable = "false";
  line.style.setProperty("--depth", String(depth));
  if (list) line.style.setProperty("--pad-list", "1.6em");
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "fb-comment-chip";
  btn.dataset.commentChip = blockId;
  const count = `${s.count} ${s.count === 1 ? "comment" : "comments"}`;
  const time = commentTime(s.lastActivityAt);
  btn.setAttribute("aria-label", `${count}, latest ${time}${s.unread ? ", unread" : ""}. Open comments`);
  btn.setAttribute("aria-haspopup", "dialog");
  // The summary only knows whether any are unread, not how many.
  btn.title = `${count}${s.unread ? ", unread" : ""}`;
  const faces = document.createElement("span");
  faces.className = "fb-comment-faces";
  faces.setAttribute("aria-hidden", "true");
  for (const a of s.authors.slice(0, 3)) {
    if (a.avatarUrl) {
      const img = document.createElement("img");
      img.src = a.avatarUrl;
      img.alt = "";
      faces.appendChild(img);
    } else {
      const face = document.createElement("span");
      face.textContent = (a.name.trim()[0] ?? "?").toUpperCase();
      faces.appendChild(face);
    }
  }
  const label = document.createElement("span");
  label.setAttribute("aria-hidden", "true");
  label.textContent = `${count} · ${time}`;
  btn.append(faces, label);
  if (s.unread) {
    const dot = document.createElement("span");
    dot.className = "fb-comment-unread";
    dot.setAttribute("aria-hidden", "true");
    btn.appendChild(dot);
  }
  // Keep the editor's selection; open on click.
  btn.addEventListener("mousedown", (e) => e.preventDefault());
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    open?.(blockId);
  });
  line.appendChild(btn);
  return line;
}

export const decorationsKey = new PluginKey<DecorationInputs>("foleviDecorations");

/** The deeper shade of a person's colour, for small light text on it in light mode ("accent" is deep already). */
export function personInk(color: string): string {
  return color === "accent" ? "var(--color-accent)" : `var(--color-${color}-ink, var(--color-${color}))`;
}

/**
 * Hidden blocks, selection, conflicts, presence and comment lines for the whole note. Numbering is drawn
 * with CSS counters (editor.css) and "Show editors" with a stylesheet (authorSheet): ProseMirror's cost for
 * decorations on top-level blocks grows with the number of lines times the number of decorations, which a
 * long note feels on every key.
 */
function buildDecorations(doc: PMNode, inputs: DecorationInputs, tabs: TabLayout): DecorationSet {
  const decos: Decoration[] = [];
  let hideBelow: number | null = null;
  let pos = 0;
  doc.forEach((node, _offset, index) => {
    const depth = Number(node.attrs.depth ?? 0);
    const id = node.attrs.id as string | null;
    const end = pos + node.nodeSize;
    if (hideBelow !== null && depth <= hideBelow) hideBelow = null;
    const attrs: Record<string, string> = {};
    const classes: string[] = [];
    if (hideBelow !== null || tabs.hidden.has(index)) classes.push("fb-hidden");
    if (node.type.name === "toggle" && node.attrs.collapsed && hideBelow === null) hideBelow = depth;
    // A tab's lines are drawn at their tabs block's indent (--lift levels further out); the open tab's last
    // shown line closes the tabs block.
    const lift = tabs.lift.get(index);
    if (lift) attrs.style = `--lift:${lift}`;
    const panel = tabs.panel.get(index);
    if (panel && !tabs.hidden.has(index)) classes.push("fb-in-tab");
    if (id && inputs.selectedBlocks.has(id)) classes.push("fb-selected");
    if (id && inputs.conflictBlocks.has(id)) classes.push("fb-conflict");
    const who = id ? inputs.presence.find((p) => p.blockId === id) : undefined;
    if (who) {
      classes.push("fb-presence");
      attrs.style = `${attrs.style ? `${attrs.style};` : ""}--presence:var(--color-${who.color});--presence-ink:${personInk(who.color)}`;
      attrs["data-presence"] = who.name;
    }
    if (classes.length || Object.keys(attrs).length) decos.push(Decoration.node(pos, end, { ...attrs, class: classes.join(" ") }));
    const summary = id ? inputs.commentSummaries?.get(id) : undefined;
    if (summary && id && !classes.includes("fb-hidden")) {
      const key = `comments:${id}:${depth}:${summary.count}:${summary.lastActivityAt}:${summary.unread}:${summary.authors.map((a) => a.name + (a.avatarUrl ?? "")).join("|")}`;
      const list = LIST_BLOCKS.has(node.type.name);
      decos.push(Decoration.widget(end, () => commentLine(id, depth, list, summary, inputs.onOpenComments), { side: -1, key, ignoreSelection: true, stopEvent: () => true }));
    }
    // The tabs block's bottom edge, under its open tab's last shown line.
    const closes = tabs.last.get(index);
    if (closes !== undefined) decos.push(Decoration.widget(end, () => tabsEnd(closes), { side: 1, key: `tabs-end:${closes}`, ignoreSelection: true }));
    pos = end;
  });
  return DecorationSet.create(doc, decos);
}

function tabsEnd(depth: number): HTMLElement {
  const el = document.createElement("div");
  el.className = "fb-tabs-end";
  el.setAttribute("data-fb-widget", "");
  el.setAttribute("aria-hidden", "true");
  el.style.setProperty("--end-depth", String(depth));
  return el;
}

/**
 * Whether a transaction changes only text inside lines (typing, marks): then the decorations just move
 * with it. Anything that adds, removes, reorders or retypes blocks rebuilds them (hiding, comment lines).
 */
export function onlyEditsText(tr: Transaction): boolean {
  return tr.steps.every((step, i) => {
    if (step instanceof AddMarkStep || step instanceof RemoveMarkStep) return true;
    if (!(step instanceof ReplaceStep)) return false;
    const doc = tr.docs[i]!;
    const { from, to } = step as unknown as { from: number; to: number };
    const $from = doc.resolve(from);
    const $to = doc.resolve(to);
    if ($from.depth < 1 || !$from.sameParent($to) || !$from.parent.isTextblock) return false;
    let blocks = false;
    step.slice.content.forEach((n) => {
      if (n.isBlock) blocks = true;
    });
    return !blocks;
  });
}

/** Whether every step of a transaction stays inside one line that already has an id. */
function editsIdentifiedLines(tr: Transaction): boolean {
  return tr.steps.every((step, i) => {
    const { from, to } = step as unknown as { from: number; to: number };
    const $from = tr.docs[i]!.resolve(from);
    return $from.depth >= 1 && to <= $from.end(1) && Boolean($from.node(1).attrs.id);
  });
}

const decoCacheKey = new PluginKey<DecorationSet>("foleviDecorationCache");

/** Any text as a quoted CSS string (also an attribute value in a selector). */
function cssString(text: string): string {
  return `"${text.replace(/[\\"]|[^ -~\u00a0-\uffff]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)}"`;
}

/**
 * "Show editors" as one stylesheet: each line's colour and label, by block id (editor.css draws the bar and
 * the hover label from them). Written when the marks change, so they cost nothing per keystroke.
 */
export function authorSheet(authors: DecorationInputs["authors"]): string {
  if (!authors?.size) return "";
  let css = "";
  for (const [id, a] of authors) {
    const color = /^[a-z0-9-]+$/i.test(a.color) ? a.color : "ink-muted";
    const tint = a.tint ? `;--author-tint:color-mix(in oklab,var(--color-${color}) 10%,transparent)` : "";
    css += `.fb-show-editors>[data-block-id=${cssString(id)}]{--author:var(--color-${color});--author-ink:${personInk(color)};--author-label:${cssString(a.label)};--author-radius:0${tint}}\n`;
  }
  return css;
}

/** Hidden blocks, presence, comment lines, block selection and conflict markers; "Show editors". */
export const BlockDecorations = Extension.create({
  name: "blockDecorations",
  addProseMirrorPlugins() {
    let line: { doc: PMNode; pos: number; label: string; set: DecorationSet } | null = null;
    return [
      new Plugin<DecorationInputs>({
        key: decorationsKey,
        state: {
          init: () => ({ presence: [], commentBlocks: new Set(), selectedBlocks: new Set(), conflictBlocks: new Set() }),
          apply: (tr, value) => (tr.getMeta(decorationsKey) as DecorationInputs | undefined) ?? value,
        },
      }),
      // The decorations themselves, kept between updates: a long note doesn't rebuild them on every key.
      new Plugin<DecorationSet>({
        key: decoCacheKey,
        state: {
          init: (_config, state) => buildDecorations(state.doc, decorationsKey.getState(state)!, layoutOf(state)),
          apply: (tr, set, _old, state) => {
            if (tr.getMeta(decorationsKey) || tr.getMeta(tabsKey)) return buildDecorations(state.doc, decorationsKey.getState(state)!, layoutOf(state));
            if (!tr.docChanged) return set;
            if (onlyEditsText(tr)) return set.map(tr.mapping, tr.doc);
            return buildDecorations(state.doc, decorationsKey.getState(state)!, layoutOf(state));
          },
        },
        props: {
          decorations: (state) => decoCacheKey.getState(state),
        },
      }),
      // "Show editors": the colours and labels are a stylesheet; the line with the caret also says who in words
      // for screen readers and keyboards (one decoration, where a mark on every line would slow typing).
      new Plugin({
        key: new PluginKey("foleviAuthorSheet"),
        view: (editorView) => {
          const style = document.createElement("style");
          style.setAttribute("data-fb-author-styles", "");
          document.head.appendChild(style);
          let shown: DecorationInputs["authors"];
          const update = (view: EditorView) => {
            const authors = decorationsKey.getState(view.state)?.authors;
            if (authors === shown) return;
            shown = authors;
            style.textContent = authorSheet(authors);
          };
          update(editorView);
          return { update, destroy: () => style.remove() };
        },
        props: {
          attributes: (state): Record<string, string> => (decorationsKey.getState(state)?.authors?.size ? { class: "fb-show-editors" } : {}),
          decorations: (state) => {
            const inputs = decorationsKey.getState(state);
            const $from = state.selection.$from;
            if (!inputs?.authors?.size || $from.depth < 1) return null;
            const node = $from.node(1);
            const id = node.attrs.id as string | null;
            const author = id ? inputs.authors.get(id) : undefined;
            if (!author || inputs.presence.some((p) => p.blockId === id)) return null;
            const pos = $from.before(1);
            if (line?.doc !== state.doc || line.pos !== pos || line.label !== author.label) {
              const description = `Last edited by ${author.label.replace(" · ", ", ")}`;
              line = { doc: state.doc, pos, label: author.label, set: DecorationSet.create(state.doc, [Decoration.node(pos, pos + node.nodeSize, { "aria-description": description })]) };
            }
            return line.set;
          },
        },
      }),
    ];
  },
});

function currentBlock(state: EditorState) {
  const $from = state.selection.$from;
  if ($from.depth < 1) return null;
  return { node: $from.parent, pos: $from.before(1), atStart: $from.parentOffset === 0, empty: $from.parent.content.size === 0 };
}

const LIST_TYPES = new Set(["bulleted", "numbered", "todo"]);

/** Block styling that follows the text onto a new line (see BlockFormat in extensions.ts). */
const CARRIED_FORMAT = ["decoration", "color", "align", "font", "group"] as const;
const FORMATTABLE_TYPES = new Set(["paragraph", "heading", "bulleted", "numbered", "todo", "toggle", "quote"]);

/** Attributes for the new block a split creates: a fresh id, its depth, and the styling that carries over. */
function splitAttrs(from: PMNode, toType: string, depth: number): Record<string, unknown> {
  const attrs: Record<string, unknown> = { id: ulid(), depth };
  if (FORMATTABLE_TYPES.has(from.type.name) && FORMATTABLE_TYPES.has(toType)) {
    for (const k of CARRIED_FORMAT) if (from.attrs[k] != null) attrs[k] = from.attrs[k];
  }
  if (toType === "heading") attrs.level = from.attrs.level;
  if (toType === "paragraph" && from.type.name === "paragraph" && from.attrs.textStyle != null) attrs.textStyle = from.attrs.textStyle;
  return attrs;
}

/** Top-level index and position of the block after `index` that isn't nested in it (its subtree's end). */
export function afterSubtree(state: EditorState, index: number): number {
  const base = Number(state.doc.child(index).attrs.depth ?? 0);
  let pos = 0;
  for (let i = 0; i <= index; i++) pos += state.doc.child(i).nodeSize;
  for (let i = index + 1; i < state.doc.childCount; i++) {
    const n = state.doc.child(i);
    if (Number(n.attrs.depth ?? 0) <= base) break;
    pos += n.nodeSize;
  }
  return pos;
}

/**
 * A text range from a collapsed toggle's line into a later block would also delete the toggle's hidden
 * blocks, which the person can't see. This deletes only the visible part (the selected text, visible
 * blocks in between) and joins the rest of the last line onto the toggle's line. Null when the range
 * doesn't cross hidden blocks.
 */
export function deleteVisibleRange(state: EditorState): Transaction | null {
  const sel = state.selection;
  if (sel.empty || !(sel instanceof TextSelection)) return null;
  const { $from, $to } = sel;
  if ($from.depth < 1 || $to.depth < 1) return null;
  const a = $from.index(0);
  const b = $to.index(0);
  if (a === b) return null;
  const hidden = hiddenIndices(state);
  // The blocks to keep: the hidden ones belonging to block `a` itself (a collapsed toggle whose line is only
  // partly selected). Everything else in between is deleted, hidden or not (a toggle fully inside the
  // range goes with what's inside it).
  const keep = new Set<number>();
  const aNode = state.doc.child(a);
  if (aNode.type.name === "toggle" && aNode.attrs.collapsed) for (let i = a + 1; i < b && hidden.has(i); i++) keep.add(i);
  // Tabs that aren't open stay too, unless their whole tabs block is in the range (its tab strip selected).
  const tabs = layoutOf(state);
  for (const g of tabs.groups) if (g.index <= a && g.end > a + 1) for (let i = a + 1; i < Math.min(b, g.end); i++) if (tabs.hidden.has(i)) keep.add(i);
  const codeEnd = $from.parent.type.name === "codeBlock" || $to.parent.type.name === "codeBlock";
  if (!keep.size && !codeEnd) return null;
  const starts: number[] = [];
  state.doc.forEach((_n, offset) => starts.push(offset));
  const tr = state.tr;
  if (codeEnd) {
    // A range from text into code (or out of it): each end keeps its own block, so code never turns into
    // text or text into code.
    tr.delete($to.start(), $to.pos);
    for (let i = b - 1; i > a; i--) if (!keep.has(i)) tr.delete(starts[i]!, starts[i]! + state.doc.child(i).nodeSize);
    tr.delete($from.pos, $from.end());
    tr.setSelection(TextSelection.create(tr.doc, $from.pos));
    normalizeDepths(tr);
    return tr;
  }
  // The rest of the last line joins the toggle's line; if that line had nested blocks, the toggle opens so
  // they don't end up hidden.
  const after = state.doc.maybeChild(b + 1);
  if (after && Number(after.attrs.depth ?? 0) > Number(state.doc.child(b).attrs.depth ?? 0)) tr.setNodeMarkup(starts[a]!, undefined, { ...aNode.attrs, collapsed: false });
  const rest = $to.parent.content.cut($to.parentOffset);
  tr.delete(starts[b]!, starts[b]! + state.doc.child(b).nodeSize);
  for (let i = b - 1; i > a; i--) if (!keep.has(i)) tr.delete(starts[i]!, starts[i]! + state.doc.child(i).nodeSize);
  const pos = $from.pos;
  tr.delete(pos, $from.end());
  if (rest.size) tr.insert(pos, rest);
  tr.setSelection(TextSelection.create(tr.doc, pos));
  normalizeDepths(tr);
  return tr;
}

/** ↑/↓/←/→ at the edge of a block whose neighbour is hidden in a collapsed toggle: go to the next visible block. */
function skipHidden(editor: Editor, dir: 1 | -1, edge: "up" | "down" | "left" | "right"): boolean {
  const { state, view } = editor;
  const sel = state.selection;
  let index: number;
  if (sel instanceof NodeSelection && sel.$from.depth === 0) index = sel.$from.index(0);
  else {
    if (!sel.empty || sel.$from.depth < 1 || !view.endOfTextblock(edge)) return false;
    index = sel.$from.index(0);
  }
  const next = index + dir;
  if (next < 0 || next >= state.doc.childCount || !hiddenIndices(state).has(next)) return false;
  const target = neighbourIndex(state, index, dir);
  if (target === null) return true;
  let pos = 0;
  for (let i = 0; i < target; i++) pos += state.doc.child(i).nodeSize;
  const node = state.doc.child(target);
  const folded = node.type.name === "codeBlock" && node.attrs.language === "mermaid" && node.textContent.trim();
  const tr = state.tr;
  if (node.isTextblock && !folded) tr.setSelection(TextSelection.create(tr.doc, dir > 0 ? pos + 1 : pos + node.nodeSize - 1));
  else tr.setSelection(NodeSelection.create(tr.doc, pos));
  view.dispatch(tr.scrollIntoView());
  return true;
}

/**
 * ← and → out of an empty to-do, toggle or callout. Chrome can't step past the box, arrow or icon beside an empty line
 * (they aren't text), and the caret stayed there however often the key was pressed.
 */
function leaveEmptyLine(editor: Editor, dir: 1 | -1): boolean {
  const { state, view } = editor;
  const { $from, empty } = state.selection;
  if (!empty || $from.depth !== 1 || $from.parent.content.size || !["todo", "toggle", "callout"].includes($from.parent.type.name)) return false;
  const next = Selection.findFrom(state.doc.resolve(dir > 0 ? $from.after(1) : $from.before(1)), dir);
  // (A synced block has its own way in: synced/caretCrossing.ts.)
  if (!next || (next instanceof NodeSelection && next.node.type.name === "synced")) return false;
  view.dispatch(state.tr.setSelection(next).scrollIntoView());
  return true;
}

/** Shift+Tab in code: up to two spaces off the start of each selected line. False when there were none. */
function outdentCodeLines(editor: Editor): boolean {
  const { state } = editor;
  const { $from, $to } = state.selection;
  if ($from.parent !== $to.parent || $from.parent.type.name !== "codeBlock") return false;
  const start = $from.start();
  const text = $from.parent.textContent;
  const fromOff = $from.parentOffset;
  const toOff = $to.parentOffset;
  const tr = state.tr;
  let lineStart = text.lastIndexOf("\n", fromOff - 1) + 1;
  const edits: [number, number][] = [];
  // A selection ending at the very start of a line doesn't include that line.
  const lastOff = toOff > fromOff && text[toOff - 1] === "\n" ? toOff - 1 : toOff;
  while (lineStart <= lastOff) {
    const spaces = /^ {1,2}/.exec(text.slice(lineStart))?.[0].length ?? 0;
    if (spaces) edits.push([lineStart, spaces]);
    const nl = text.indexOf("\n", lineStart);
    if (nl < 0 || nl >= lastOff) break;
    lineStart = nl + 1;
  }
  if (!edits.length) return false;
  for (const [at, n] of edits.reverse()) tr.delete(start + at, start + at + n);
  editor.view.dispatch(tr);
  return true;
}

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform);

/** → at the end of a line ending in inline code: what's typed next is plain text (the caret can't move further). */
function leaveInlineCode(editor: Editor): boolean {
  const { state, view } = editor;
  const { $from, empty } = state.selection;
  if (!empty || $from.depth < 1 || $from.parentOffset !== $from.parent.content.size) return false;
  const code = state.schema.marks.code;
  const marks = state.storedMarks ?? $from.marks();
  if (!code || !code.isInSet(marks)) return false;
  view.dispatch(state.tr.setStoredMarks(code.removeFromSet(marks)));
  return true;
}

/** ⌘↑ / ⌘↓: the caret to the start or end of the note, or the image or divider there selected. */
function edgeOfNote(editor: Editor, dir: -1 | 1): boolean {
  const { state, view } = editor;
  const doc = state.doc;
  // The last line you can see (not one folded away in a collapsed toggle).
  const hidden = hiddenIndices(state);
  let index = dir < 0 ? 0 : doc.childCount - 1;
  while (index > 0 && hidden.has(index)) index--;
  let pos = 0;
  for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
  const node = doc.child(index);
  const tr = state.tr;
  if (node.isTextblock) tr.setSelection(TextSelection.create(doc, dir < 0 ? pos + 1 : pos + node.nodeSize - 1));
  else tr.setSelection(NodeSelection.create(doc, pos));
  view.dispatch(tr.scrollIntoView());
  return true;
}

/**
 * ⇧⌘↑ / ⇧⌘↓: the selection grows to the start or end of the note. When the note starts or ends with an
 * image, a table or a divider (no text to end the selection in), it becomes a selection of whole blocks.
 */
function extendToEdge(editor: Editor, dir: -1 | 1): boolean {
  const { state, view } = editor;
  const { doc, selection } = state;
  const hidden = hiddenIndices(state);
  let index = dir < 0 ? 0 : doc.childCount - 1;
  while (index > 0 && hidden.has(index)) index--;
  let pos = 0;
  for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
  const node = doc.child(index);
  if (node.isTextblock && selection.$anchor.parent.isTextblock) {
    const head = dir < 0 ? pos + 1 : pos + node.nodeSize - 1;
    view.dispatch(state.tr.setSelection(TextSelection.create(doc, selection.anchor, head)).scrollIntoView());
    return true;
  }
  const anchorIndex = selection instanceof NodeSelection ? selection.$from.index(0) : selection.$anchor.index(0);
  return setBlockSelection(view, anchorIndex, index);
}

/** The shallowest depth the line at `index` can step out to: the page's edge, or its tab's or column's own level. */
function depthFloor(state: EditorState, index: number): number {
  const inRow = rowOf(state.doc, index);
  return Math.max(tabFloor(state, index), inRow ? columnDepth(inRow.row) : 0);
}

/**
 * ⌘A in two steps, as in other block editors: first the text of the block the caret is in (a line, or a
 * whole code block), then the whole note. Straight to the whole note when the block is empty, when its text
 * is selected already, or when the selection is not inside one block of text.
 */
function selectBlockText(editor: Editor): boolean {
  const { state, view } = editor;
  const { $from, $to } = state.selection;
  if (!(state.selection instanceof TextSelection) || $from.depth < 1 || !$from.sameParent($to) || !$from.parent.isTextblock) return false;
  const size = $from.parent.content.size;
  if (size === 0 || ($from.parentOffset === 0 && $to.parentOffset === size)) return false;
  view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, $from.start(), $from.end())));
  return true;
}

/**
 * A divider in place of the paragraph at `pos`. Text after the marker moves below the divider and keeps the
 * line's id (and its comments); on an otherwise empty line the divider takes the line's place and a new line
 * follows it.
 */
function dividerInPlace(tr: Transaction, state: EditorState, pos: number, node: PMNode, rest: Fragment): void {
  const divider = state.schema.nodes.divider!.create({ id: rest.size ? ulid() : node.attrs.id, depth: node.attrs.depth });
  const para = state.schema.nodes.paragraph!.create({ ...(rest.size ? node.attrs : {}), id: rest.size ? node.attrs.id : ulid(), depth: node.attrs.depth }, rest);
  tr.replaceWith(pos, pos + node.nodeSize, [divider, para]);
  tr.setSelection(TextSelection.near(tr.doc.resolve(pos + divider.nodeSize + 1)));
}

/** Takes back a Markdown shortcut that was the last thing typed, giving back its text; false when there is none. */
function undoShortcut(editor: Editor): boolean {
  const st = editor.state;
  const rules = st.plugins.find((p) => (p.spec as { isInputRules?: boolean }).isInputRules);
  const undoable = rules?.getState(st) as { from: number; to: number; text?: string; transform?: Transaction } | null | undefined;
  if (!undoable?.text || !undo(st, editor.view.dispatch)) return false;
  const after = editor.state;
  // Only when the undo took back exactly the shortcut (a rule that didn't start its own undo step takes
  // the typing before it too, and the positions no longer fit).
  if (undoable.transform && after.doc.eq(undoable.transform.before)) {
    const { transform, from, to, text } = undoable;
    const tr = after.tr.insertText(text, from, to);
    editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, from + text.length)));
    // Redo gives the shortcut back: the typed character goes and its steps are made again, in one.
    keepShortcut(editor, (state) => {
      const again = state.tr.delete(from, from + text.length);
      for (const step of transform.steps) again.step(step);
      again.setSelection(transform.selection.getBookmark().resolve(again.doc));
      if (transform.storedMarks) again.setStoredMarks(transform.storedMarks);
      ruleStep(again);
      return again.scrollIntoView();
    });
  }
  return true;
}

/** Undo, as ⌘Z does it: for the buttons on a phone's keyboard and the apps. */
export function undoStep(editor: Editor): boolean {
  return undoShortcut(editor) || editor.commands.undo();
}

export const BlockKeymap = Extension.create({
  name: "blockKeymap",
  priority: 1000,
  addKeyboardShortcuts() {
    const editor = this.editor as Editor;
    return {
      Enter: () => {
        const sel0 = editor.state.selection;
        if (sel0 instanceof NodeSelection && sel0.$from.depth === 0) {
          const node = sel0.node;
          const st = editor.state;
          // A folded Mermaid diagram: Enter opens its source.
          if (node.type.name === "codeBlock") {
            editor.view.dispatch(st.tr.setSelection(TextSelection.create(st.doc, sel0.from + 1 + node.content.size)).scrollIntoView());
            return true;
          }
          // A table or an image: Enter goes into it (the first cell, the alt text).
          const inside = (editor.view.nodeDOM(sel0.from) as HTMLElement | null)?.querySelector?.<HTMLElement>("[data-enter-focus]");
          if (inside && editor.isEditable) {
            inside.focus();
            return true;
          }
          // Any other selected block: a new line after it (and after what's nested under it).
          const at = afterSubtree(st, sel0.$from.index(0));
          const tr = st.tr.insert(at, st.schema.nodes.paragraph!.create({ id: null, depth: node.attrs.depth }));
          tr.setSelection(TextSelection.create(tr.doc, at + 1));
          editor.view.dispatch(closeHistory(tr).scrollIntoView());
          return true;
        }
        // A new line starts a new undo step (closeHistory below): lines typed one after another are taken
        // back one at a time, not all at once because they were typed quickly.
        // Enter over a range: the range goes first, in the same transaction (one undo step for both).
        let base: Transaction | null = null;
        if (!editor.state.selection.empty) {
          if (editor.state.selection instanceof NodeSelection) return false;
          base = deleteVisibleRange(editor.state) ?? editor.state.tr.deleteSelection();
        }
        const state = base ? editor.state.apply(base) : editor.state;
        const start = () => closeHistory(base ?? state.tr);
        const cur = currentBlock(state);
        if (!cur) {
          if (base) editor.view.dispatch(base);
          return Boolean(base);
        }
        const type = cur.node.type.name;
        if (type === "codeBlock" || !cur.node.isTextblock) {
          if (base) editor.view.dispatch(base);
          return false;
        }
        const depth = Number(cur.node.attrs.depth ?? 0);
        const $from = state.selection.$from;
        const index = $from.index(0);
        const listLike = LIST_TYPES.has(type) || type === "quote" || type === "toggle" || type === "callout";
        if (cur.empty && listLike) {
          if (base) editor.view.dispatch(base);
          // An empty list item ends the list (or outdents when nested; a tab's lines no further than the tab).
          if (depth > tabFloor(state, index)) return changeDepth(editor, -1);
          return turnInto(editor, "paragraph");
        }
        // An empty indented line steps out one level too, instead of adding one more indented empty line
        // (never out of its tab or column; at the page's edge Enter adds a line as always).
        const below = state.doc.maybeChild(index + 1);
        if (cur.empty && !base && type === "paragraph" && depth > depthFloor(state, index) && !(below && Number(below.attrs.depth ?? 0) > depth)) return changeDepth(editor, -1);
        // At the start of a line with text: a new empty line above. The block itself keeps its id, type,
        // task details and styling (so comments and links to it stay attached).
        if (cur.atStart && !cur.empty) {
          const above = LIST_TYPES.has(type) ? cur.node.type : state.schema.nodes.paragraph!;
          editor.view.dispatch(start().insert(cur.pos, above.create({ id: ulid(), depth })).scrollIntoView());
          return true;
        }
        const atEnd = $from.parentOffset === cur.node.content.size;
        // "```" (or "```js") then Enter starts a code block, as "``` " does.
        const fence = type === "paragraph" && atEnd ? /^```([\w+#.-]*)$/.exec(cur.node.textContent) : null;
        if (fence) {
          const tr = start().replaceWith(cur.pos, cur.pos + cur.node.nodeSize, state.schema.nodes.codeBlock!.create({ id: cur.node.attrs.id, depth, language: normalizeLanguage(fence[1] || "plaintext") }));
          tr.setSelection(TextSelection.create(tr.doc, cur.pos + 1));
          editor.view.dispatch(tr.scrollIntoView());
          return true;
        }
        // "***" then Enter is a divider ("---" becomes one as it is typed; "***" may be the start of bold
        // italic text, so it waits for Enter).
        if (type === "paragraph" && atEnd && cur.node.textContent === "***") {
          const tr = start();
          dividerInPlace(tr, state, cur.pos, cur.node, Fragment.empty);
          editor.view.dispatch(tr.scrollIntoView());
          return true;
        }
        const nextType = LIST_TYPES.has(type) ? type : type === "heading" ? (atEnd ? "paragraph" : "heading") : "paragraph";
        // Bold and colour continue on the new line; inline code and links don't.
        const marks = (state.storedMarks ?? ($from.parentOffset ? $from.marks() : null))?.filter((m) => !m.type.spec.code && m.type.name !== "link") ?? null;
        // A collapsed toggle: the new line goes after its hidden blocks, taking the text after the caret.
        if (type === "toggle" && cur.node.attrs.collapsed) {
          const rest = cur.node.content.cut($from.parentOffset);
          const at = afterSubtree(state, index);
          const tr = start();
          const steps = tr.steps.length;
          tr.insert(at, state.schema.nodes.paragraph!.create(splitAttrs(cur.node, "paragraph", depth), rest));
          tr.delete($from.pos, $from.end());
          const caret = tr.mapping.slice(steps + 1).map(at) + 1;
          tr.setSelection(TextSelection.create(tr.doc, caret));
          if (marks) tr.ensureMarks(marks);
          editor.view.dispatch(tr.scrollIntoView());
          return true;
        }
        // An open toggle's new line is its first nested line; so is a split of a block with nested blocks
        // (they stay under the line they belonged to instead of moving to the new one).
        const next = state.doc.maybeChild(index + 1);
        const hasChildren = Boolean(next && Number(next.attrs.depth ?? 0) > depth);
        const newDepth = Math.min(LIMITS.maxDepth, type === "toggle" || hasChildren ? depth + 1 : depth);
        const tr = start().split($from.pos, 1, [{ type: state.schema.nodes[nextType]!, attrs: splitAttrs(cur.node, nextType, newDepth) }]);
        if (marks) tr.ensureMarks(marks);
        editor.view.dispatch(tr.scrollIntoView());
        return true;
      },
      Backspace: () => backspace(),
      "Shift-Backspace": () => backspace(),
      // Word and line deletes only need the block rules at the start of a line or over a range; mid-line
      // they keep their usual meaning (backspace() lets them through then).
      "Mod-Backspace": () => backspace(),
      "Alt-Backspace": () => backspace(),
      Delete: () => del(),
      "Shift-Delete": () => del(),
      "Mod-Delete": () => del(),
      "Alt-Delete": () => del(),
      // The Mac's Control keys for the same (Ctrl+H, Ctrl+D) and Ctrl+K, delete to the end of the line.
      ...(isMac ? { "Ctrl-h": () => backspace(), "Ctrl-d": () => del(), "Ctrl-k": () => killToLineEnd() } : {}),
      // ⌘↑ / ⌘↓: the start or end of the note (selecting an image or divider there).
      "Mod-ArrowUp": () => edgeOfNote(editor, -1),
      "Mod-ArrowDown": () => edgeOfNote(editor, 1),
      "Shift-Mod-ArrowUp": () => extendToEdge(editor, -1),
      "Shift-Mod-ArrowDown": () => extendToEdge(editor, 1),
      // Tab never leaves the page: it indents (or does nothing when it can't). Code blocks indent their text.
      Tab: () => (editor.state.selection.$from.parent.type.name === "codeBlock" ? false : (changeDepth(editor, 1), true)),
      "Shift-Tab": () => (editor.state.selection.$from.parent.type.name === "codeBlock" ? (outdentCodeLines(editor) || changeDepth(editor, -1), true) : (changeDepth(editor, -1), true)),
      // Past hidden blocks (inside a collapsed toggle), the arrows go to the next visible one.
      ArrowDown: () => skipHidden(editor, 1, "down"),
      ArrowRight: () => leaveInlineCode(editor) || skipHidden(editor, 1, "right") || leaveEmptyLine(editor, 1),
      ArrowUp: () => skipHidden(editor, -1, "up"),
      ArrowLeft: () => skipHidden(editor, -1, "left") || leaveEmptyLine(editor, -1),
      // (Taken at the note's first and last line too, where there is nowhere to go: the browser's own key selects to
      // the line's end there, and the next letter replaced the words.)
      "Alt-Shift-ArrowUp": () => (moveBlock(editor, -1), true),
      "Alt-Shift-ArrowDown": () => (moveBlock(editor, 1), true),
      "Mod-Alt-0": () => turnInto(editor, "paragraph"),
      "Mod-Alt-1": () => turnInto(editor, "heading", { level: 1 }),
      "Mod-Alt-2": () => turnInto(editor, "heading", { level: 2 }),
      "Mod-Alt-3": () => turnInto(editor, "heading", { level: 3 }),
      "Mod-Shift-7": () => turnInto(editor, "numbered"),
      "Mod-Shift-8": () => turnInto(editor, "bulleted"),
      "Mod-Shift-9": () => turnInto(editor, "todo", { checked: false }),
      // ⌘Z right after a Markdown shortcut ("- ", "**bold**"): the typed text comes back as it was, marker
      // and space included (the next ⌘Z takes back the marker, then the typing before it).
      "Mod-z": () => undoShortcut(editor),
      "Mod-Enter": () => {
        const cur = currentBlock(editor.state);
        if (!cur) return false;
        if (cur.node.type.name === "todo") {
          const checked = !cur.node.attrs.checked;
          editor.view.dispatch(editor.state.tr.setNodeMarkup(cur.pos, undefined, { ...cur.node.attrs, checked, completedAt: checked ? Date.now() : null }));
          announce(checked ? "Done" : "Not done");
          return true;
        }
        if (cur.node.type.name === "toggle") {
          const collapsed = !cur.node.attrs.collapsed;
          // (Not an undo step, as from the arrow and the menu: Cmd+Z after it takes back the typing before.)
          editor.view.dispatch(foldToggle(editor.state, cur.pos, collapsed));
          announce(collapsed ? "Collapsed" : "Expanded");
          return true;
        }
        return false;
      },
      "Mod-d": () => duplicateBlocks(editor),
      "Mod-Shift-Backspace": () => deleteBlocks(editor),
      "Mod-a": () => selectBlockText(editor),
    };

    /** Backspace (and its word/line variants): the block rules at the start of a line or over a range. */
    function backspace(): boolean {
      const { state } = editor;
      if (!state.selection.empty) {
        const visible = deleteVisibleRange(state);
        if (!visible) return false;
        editor.view.dispatch(visible.scrollIntoView());
        return true;
      }
      const cur = currentBlock(state);
      if (!cur || !cur.atStart) return false;
      const type = cur.node.type.name;
      if (type !== "paragraph" && TEXT_NODES.has(type)) return turnInto(editor, "paragraph");
      // Code at the start: an empty block becomes text; one with code stays put (merging would flatten it).
      if (type === "codeBlock") return cur.empty ? turnInto(editor, "paragraph") : true;
      const index = state.selection.$from.index(0);
      // A tab's lines outdent no further than the tab (tabs/tabsState.ts).
      if (Number(cur.node.attrs.depth ?? 0) > tabFloor(state, index)) return changeDepth(editor, -1);
      if (index === 0) return false;
      const prev = state.doc.child(index - 1);
      const hiddenAbove = hiddenIndices(state).has(index - 1);
      // Code above: move into it (merging would put this text inside the code, unformatted). An empty line
      // simply goes.
      if (!hiddenAbove && prev.type.name === "codeBlock") {
        const tr = state.tr;
        const nextNode = state.doc.maybeChild(index + 1);
        if (cur.empty && !(nextNode && Number(nextNode.attrs.depth ?? 0) > Number(cur.node.attrs.depth ?? 0))) tr.delete(cur.pos, cur.pos + cur.node.nodeSize);
        editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, cur.pos - 1)).scrollIntoView());
        return true;
      }
      // Deleting into an atom block above (an image, a divider…) selects it first instead of removing it.
      if (prev.isAtom && !hiddenAbove) {
        if (cur.empty) {
          // The line goes and the block above is selected (left alone, the caret would jump to the line below).
          const atom = cur.pos - prev.nodeSize;
          if (!deleteBlocks(editor, [index], false)) return true;
          editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, atom)).scrollIntoView());
          return true;
        }
        editor.view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, cur.pos - prev.nodeSize)).scrollIntoView());
        return true;
      }
      // The block above is hidden inside a collapsed toggle: join with the toggle's own line instead.
      if (hiddenAbove) {
        // Hidden by a tabs block (the lines of a tab that isn't open), not by a toggle: this line is the one
        // after the tabs and stays where it is. Joined "with the nearest line that shows", its words went into
        // the open tab, or were deleted when that tab ended in code.
        if (layoutOf(state).hidden.has(index - 1)) return true;
        const target = neighbourIndex(state, index, -1);
        if (target === null) return true;
        let tPos = 0;
        for (let i = 0; i < target; i++) tPos += state.doc.child(i).nodeSize;
        const tNode = state.doc.child(target);
        if (!tNode.isTextblock) return true;
        // Never take a line away without putting its words somewhere.
        if (cur.node.content.size && tNode.type.name === "codeBlock") return true;
        const end = tPos + tNode.nodeSize - 1;
        const tr = state.tr;
        // This line's own nested blocks would end up hidden in the toggle: open it.
        const next = state.doc.maybeChild(index + 1);
        if (tNode.type.name === "toggle" && next && Number(next.attrs.depth ?? 0) > Number(cur.node.attrs.depth ?? 0)) tr.setNodeMarkup(tPos, undefined, { ...tNode.attrs, collapsed: false });
        tr.delete(cur.pos, cur.pos + cur.node.nodeSize);
        if (cur.node.content.size && tNode.type.name !== "codeBlock") tr.insert(end, cur.node.content);
        tr.setSelection(TextSelection.create(tr.doc, end));
        normalizeDepths(tr);
        editor.view.dispatch(closeHistory(tr).scrollIntoView());
        return true;
      }
      // An empty line above simply goes. Joining the two would give this line's text the empty line's kind
      // (a heading, a bullet) and its id; this way the text stays the line it was.
      if (TEXT_NODES.has(prev.type.name) && prev.content.size === 0) {
        const from = cur.pos - prev.nodeSize;
        const tr = state.tr.delete(from, cur.pos);
        tr.setSelection(TextSelection.create(tr.doc, from + 1));
        normalizeDepths(tr);
        editor.view.dispatch(closeHistory(tr).scrollIntoView());
        return true;
      }
      // Joining the line above (the editor's own Backspace) is an undo step of its own, apart from the typing
      // before it.
      endHistoryGroup(editor);
      return false;
    }

    /** Delete (and its word/line variants): the block rules at the end of a line or over a range. */
    function del(): boolean {
      const { state } = editor;
      if (!state.selection.empty) {
        const visible = deleteVisibleRange(state);
        if (!visible) return false;
        editor.view.dispatch(visible.scrollIntoView());
        return true;
      }
      const cur = currentBlock(state);
      if (!cur || state.selection.$from.parentOffset !== cur.node.content.size) return false;
      const index = state.selection.$from.index(0);
      const nextBlock = state.doc.maybeChild(index + 1);
      // The end of a code block: the line below is never pulled into the code. An empty line goes; an image
      // or divider is selected; anything else, the caret moves to its start.
      if (cur.node.type.name === "codeBlock") {
        const target = neighbourIndex(state, index, 1);
        if (target === null) return true;
        let tPos = 0;
        for (let i = 0; i < target; i++) tPos += state.doc.child(i).nodeSize;
        const tNode = state.doc.child(target);
        const tAfter = state.doc.maybeChild(target + 1);
        const tHasChildren = Boolean(tAfter && Number(tAfter.attrs.depth ?? 0) > Number(tNode.attrs.depth ?? 0));
        if (tNode.type.name === "paragraph" && tNode.content.size === 0 && !tHasChildren) {
          editor.view.dispatch(state.tr.delete(tPos, tPos + tNode.nodeSize).scrollIntoView());
        } else if (tNode.isTextblock) {
          editor.view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, tPos + 1)).scrollIntoView());
        } else {
          editor.view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, tPos)).scrollIntoView());
        }
        return true;
      }
      // Code below: move into it rather than pulling the code into this line.
      if (nextBlock?.type.name === "codeBlock" && !hiddenIndices(state).has(index + 1) && cur.node.type.name !== "codeBlock") {
        // An empty line simply goes; otherwise the caret moves into the code.
        if (cur.empty && cur.node.type.name === "paragraph") {
          const tr = state.tr.delete(cur.pos, cur.pos + cur.node.nodeSize);
          editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, cur.pos + 1)).scrollIntoView());
          return true;
        }
        editor.view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, cur.pos + cur.node.nodeSize + 1)).scrollIntoView());
        return true;
      }
      // Deleting into an atom below (an image, a divider…) selects it first instead of removing it.
      if (nextBlock?.isAtom && !hiddenIndices(state).has(index + 1)) {
        if (cur.empty && cur.node.type.name === "paragraph") return deleteBlocks(editor, [index], false);
        editor.view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, cur.pos + cur.node.nodeSize)).scrollIntoView());
        return true;
      }
      // An empty line simply goes when the line below holds text: joining would give that text this empty
      // line's kind (a heading, a bullet) and its id.
      if (cur.empty && TEXT_NODES.has(cur.node.type.name) && nextBlock && TEXT_NODES.has(nextBlock.type.name) && !hiddenIndices(state).has(index + 1) && Number(nextBlock.attrs.depth ?? 0) <= Number(cur.node.attrs.depth ?? 0)) {
        const tr = state.tr.delete(cur.pos, cur.pos + cur.node.nodeSize);
        tr.setSelection(TextSelection.create(tr.doc, cur.pos + 1));
        normalizeDepths(tr);
        editor.view.dispatch(closeHistory(tr).scrollIntoView());
        return true;
      }
      // At the end of a collapsed toggle the next block in the document is hidden: join the next visible
      // line (when it has nothing nested under it) instead of pulling hidden text into the toggle.
      if (cur.node.type.name !== "toggle" || !cur.node.attrs.collapsed) {
        // Joining the line below (the editor's own Delete) is an undo step of its own.
        if (nextBlock) endHistoryGroup(editor);
        return false;
      }
      const target = neighbourIndex(state, index, 1);
      if (target === null) return true;
      let tPos = 0;
      for (let i = 0; i < target; i++) tPos += state.doc.child(i).nodeSize;
      const tNode = state.doc.child(target);
      const after = state.doc.maybeChild(target + 1);
      if (!tNode.isTextblock || tNode.type.name === "codeBlock" || (after && Number(after.attrs.depth ?? 0) > Number(tNode.attrs.depth ?? 0))) return true;
      const end = state.selection.from;
      const tr = state.tr.delete(tPos, tPos + tNode.nodeSize).insert(end, tNode.content);
      tr.setSelection(TextSelection.create(tr.doc, end));
      editor.view.dispatch(closeHistory(tr).scrollIntoView());
      return true;
    }

    /** Ctrl+K (Mac): delete to the end of the line; at the end of the block, join the next one like Delete does. */
    function killToLineEnd(): boolean {
      const { state } = editor;
      const { $from, empty } = state.selection;
      if (!empty || $from.depth < 1 || !$from.parent.isTextblock) return false;
      // This line only: a block's own line breaks (code, Shift+Enter) end one too. Right before a break, the break goes.
      const rest = $from.parent.textBetween($from.parentOffset, $from.parent.content.size, undefined, (leaf) => (leaf.type.name === "hardBreak" ? "\n" : "\ufffc"));
      if (rest) {
        const at = rest.indexOf("\n");
        editor.view.dispatch(state.tr.delete($from.pos, $from.pos + (at < 0 ? rest.length : Math.max(1, at))).scrollIntoView());
        return true;
      }
      return del() || editor.commands.joinForward();
    }
  },
});

function blockRule(find: RegExp, type: string, attrs: (m: RegExpMatchArray) => Record<string, unknown> = () => ({})) {
  return new InputRule({
    find,
    handler: ({ state, range, match }) => {
      // Its own undo step, so ⌘Z right after it takes back just the shortcut (see "Mod-z").
      ruleStep(state.tr);
      const $start = state.doc.resolve(range.from);
      const node = $start.parent;
      if ($start.depth !== 1) return null;
      if (!TEXT_NODES.has(node.type.name)) return null;
      // The marker is what the person typed, key by key: all of it but the space just pressed is in the line.
      // A phone's keyboard also writes ". " over a double space, which made a line that was only a number
      // ("2", space, space) into an empty numbered line.
      if (state.doc.textBetween(range.from, range.to, "\n", "\ufffc") !== match[0].slice(0, -1)) return null;
      const pos = $start.before(1);
      const schemaType = state.schema.nodes[type]!;
      const tr = state.tr.delete(range.from, range.to);
      if (type === "codeBlock") {
        // Any text after the shortcut becomes the code.
        const rest = tr.doc.nodeAt(pos)!.textContent;
        tr.replaceWith(pos, pos + tr.doc.nodeAt(pos)!.nodeSize, schemaType.create({ id: node.attrs.id, depth: node.attrs.depth, ...attrs(match) }, rest ? state.schema.text(rest) : null));
        tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1)));
      } else {
        // Like "Turn into": the line keeps its styling (and a to-do its task details).
        const kept: Record<string, unknown> = {};
        if (FORMATTABLE_TYPES.has(type) && FORMATTABLE_TYPES.has(node.type.name)) for (const k of CARRIED_FORMAT) if (node.attrs[k] != null) kept[k] = node.attrs[k];
        if (type === node.type.name) Object.assign(kept, node.attrs);
        tr.setNodeMarkup(pos, schemaType, { ...kept, id: node.attrs.id, depth: node.attrs.depth, ...attrs(match) });
      }
    },
  });
}

/**
 * A Markdown shortcut is its own undo step: apart from the typing before it (so ⌘Z gives the typed marker
 * back, see "Mod-z") and from the typing after it (so ⌘Z after more typing takes back only that typing).
 */
const RULE_META = "foleviMarkdownRule";
function ruleStep(tr: Transaction) {
  closeHistory(tr);
  tr.setMeta(RULE_META, true);
}

/** What an inline Markdown mark may follow: the start of the line, a space, or an opening bracket or quote. */
const OPENS = "(?:^|[\\s(\\[{\"'\u201c\u2018\u00ab])";

/** Markdown-style shortcuts at the start of a block. */
export const MarkdownShortcuts = Extension.create({
  name: "markdownShortcuts",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("markdownRuleHistory"),
        // An empty transaction that closes the undo group right after the shortcut.
        appendTransaction: (trs, _old, state) => (trs.some((t) => t.getMeta(RULE_META)) ? closeHistory(state.tr) : null),
      }),
    ];
  },
  addInputRules() {
    return [
      blockRule(/^(#{1,3})\s$/, "heading", (m) => ({ level: m[1]!.length })),
      blockRule(/^[-*+]\s$/, "bulleted"),
      // Any number starts a numbered list ("3. "); the list itself always counts from 1 (a numbered line
      // has nowhere to keep another first number).
      blockRule(/^\d{1,3}[.)]\s$/, "numbered"),
      blockRule(/^\[( |x)?\]\s$/, "todo", (m) => ({ checked: m[1] === "x" })),
      blockRule(/^>\s$/, "quote"),
      blockRule(/^!!\s$/, "callout", () => ({ tone: "note" })),
      blockRule(/^```([\w+#.-]*)\s$/, "codeBlock", (m) => ({ language: normalizeLanguage(m[1] || "plaintext") })),
      // "---" is a divider as soon as it is typed. So is an em dash followed by "-": the Mac's smart dashes
      // turn the first two hyphens into one before the third is typed. ("***" waits for Enter, see BlockKeymap:
      // it may be the start of bold italic text.)
      new InputRule({
        find: /^(?:---|\u2014-)$/,
        handler: ({ state, range }) => {
          ruleStep(state.tr);
          const $start = state.doc.resolve(range.from);
          if ($start.depth !== 1 || $start.parent.type.name !== "paragraph") return null;
          const node = $start.parent;
          dividerInPlace(state.tr, state, $start.before(1), node, node.content.cut(range.to - $start.start()));
        },
      }),
      // Inline marks: ***bold italic***, **bold**, *italic*, _italic_, `code`, ~~strike~~. They start at the
      // start of a line, after a space, or after an opening bracket or quote ("(**bold**)"), never inside a
      // word (snake_case_names and 2*3*4 stay as typed).
      markRule(new RegExp(`${OPENS}(\\*\\*\\*([^*\\s](?:[^*]*[^*\\s])?)\\*\\*\\*)$`), ["bold", "italic"]),
      markRule(new RegExp(`${OPENS}(\\*\\*([^*]+)\\*\\*)$`), ["bold"]),
      markRule(new RegExp(`${OPENS}(\\*([^*\\s](?:[^*]*[^*\\s])?)\\*)$`), ["italic"]),
      markRule(new RegExp(`${OPENS}(_([^_]+)_)$`), ["italic"]),
      markRule(new RegExp(`${OPENS}(\`([^\`]+)\`)$`), ["code"]),
      markRule(new RegExp(`${OPENS}(~~([^~]+)~~)$`), ["strike"]),
    ];
  },
});

const markRule = (find: RegExp, marks: string[]) => inlineShortcut(find, marks, ruleStep);

export type TriggerKind = "slash" | "page" | "mention";
export interface TriggerState {
  kind: TriggerKind;
  query: string;
  from: number;
  to: number;
}

export const triggerKey = new PluginKey<TriggerState | null>("foleviTrigger");

/**
 * Whether an open "/" or "@" menu should close by itself: it has nothing to offer and a space was just
 * typed, so what was typed is text ("/zzz ", "@nobody "). Not while its choices are still loading, and never
 * the page menu (its last row creates a page of that name, so it always has something).
 */
export function triggerRunsDry(trigger: TriggerState | null, choices: number, loading: boolean): boolean {
  return Boolean(trigger && trigger.kind !== "page" && choices === 0 && !loading && /\s$/.test(trigger.query));
}

/** The "/", "[[" or "@" the caret is right after (with what has been typed since), or null. */
function triggerAt(state: EditorState): TriggerState | null {
  const sel = state.selection;
  if (!sel.empty || !sel.$from.parent.isTextblock || sel.$from.parent.type.name === "codeBlock") return null;
  const text = sel.$from.parent.textBetween(0, sel.$from.parentOffset, "\n", "￼");
  const start = sel.from - sel.$from.parentOffset;
  let found: TriggerState | null = null;
  // "/" and "@" also in their full-width forms (Japanese and Chinese keyboards); queries in any script.
  // A query can have a few words ("/page break", "/heading 1").
  let m = /(?:^|\s)[/／]((?:[\p{L}\p{N}_-]{1,24} ?){0,4})$/u.exec(text);
  if (m) found = { kind: "slash", query: m[1]!.normalize("NFKC"), from: start + text.length - m[1]!.length - 1, to: sel.from };
  m = /\[\[([^\]\n]{0,60})$/.exec(text);
  if (m) found = { kind: "page", query: m[1]!, from: start + text.length - m[1]!.length - 2, to: sel.from };
  // (What follows "@" starts with a letter or a digit: "meet @ " is not a mention, and its menu, matching the
  // space in every name, took the next Enter.)
  m = /(?:^|\s)[@＠]((?:[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}' .-]{0,29})?)$/u.exec(text);
  if (m && !found) found = { kind: "mention", query: m[1]!.normalize("NFKC"), from: start + text.length - m[1]!.length - 1, to: sel.from };
  return found;
}

/** Whether a transaction put text in over `from`..`to` (positions in the document it made). */
function wroteOver(tr: Transaction, from: number, to: number): boolean {
  let wrote = false;
  tr.mapping.maps.forEach((map, i) => {
    const rest = tr.mapping.slice(i + 1);
    map.forEach((_oldStart, _oldEnd, newStart, newEnd) => {
      const start = rest.map(newStart, -1);
      const end = rest.map(newEnd, 1);
      if (end > start && start < to && end > from) wrote = true;
    });
  });
  return wrote;
}

/**
 * The trigger after a transaction. One that is open stays open while the caret is still in what follows its
 * "/", "[[" or "@" (typing on, deleting back, moving inside it). A new one opens only when the transaction
 * itself wrote that character: typing it, or a toolbar putting it in. Never because the caret came to rest
 * next to an old "/word" (arrow keys, a click), nor from a paste, an undo or someone else's edit: a menu that
 * opens by itself there takes Enter, Tab and the arrows away from the text.
 */
function nextTrigger(tr: Transaction, prev: TriggerState | null, state: EditorState): TriggerState | null {
  const found = triggerAt(state);
  if (!found) return null;
  if (prev && prev.kind === found.kind && tr.mapping.map(prev.from) === found.from) return found;
  if (!tr.docChanged || tr.getMeta("remote") || tr.getMeta("paste") || tr.getMeta("history$")) return null;
  const event = tr.getMeta("uiEvent") as string | undefined;
  if (event === "paste" || event === "drop" || event === "cut") return null;
  return wroteOver(tr, found.from, found.from + (found.kind === "page" ? 2 : 1)) ? found : null;
}

/** Detects "/" (block menu), "[[" (page link) and "@" (mention/date) as they are typed. */
export const Triggers = Extension.create<{ onChange: (t: TriggerState | null) => void }>({
  name: "triggers",
  addOptions: () => ({ onChange: () => undefined }),
  addProseMirrorPlugins() {
    const onChange = this.options.onChange;
    let last: string | null = null;
    return [
      new Plugin<TriggerState | null>({
        key: triggerKey,
        state: {
          init: () => null,
          apply: (tr, prev, _old, state) => nextTrigger(tr, prev, state),
        },
        view: () => ({
          update: (view) => {
            const found = triggerKey.getState(view.state) ?? null;
            const key = found ? `${found.kind}:${found.from}:${found.to}:${found.query}` : null;
            if (key !== last) {
              last = key;
              onChange(found);
            }
          },
        }),
      }),
    ];
  },
});

export { blocksInSelection, normalizeDepths };
