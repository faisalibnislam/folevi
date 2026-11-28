// Importing a library again (Apple Notes): which note a page came from, whether either side changed since, and
// how missing attachments go into a page that was edited here. Shared by the server's imports.importText
// (convex/imports.ts) and local mode's (apps/web/src/lib/local/functions/imports.ts), so both decide the same.
import type { InlineNode } from "./generated/schema";
import type { WireBlock } from "./types";
import { compareRank, rankSequence } from "./rank";

/** What a page keeps about the import that made it (documents.importSource). */
export interface ImportSource {
  /** The source's last change (ms since 1970) when it was imported. */
  modified?: number;
  /** importContentHash of the page's blocks right after the import: a different hash now means it was edited here. */
  hash: string;
  /** The keys of the source's attachments the page holds (Apple Notes' attachment ids). */
  attachments: string[];
  /** Attachments the import couldn't bring (Notes refused one, an upload failed): a later import tries again. */
  missing: number;
}

/** FNV-1a, 64 bits, as 16 hex digits: a quick fingerprint (not a security hash). */
export function fnv1a64(text: string): string {
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < text.length; i++) {
    h ^= BigInt(text.charCodeAt(i));
    h = (h * prime) & mask;
  }
  return h.toString(16).padStart(16, "0");
}

type HashBlock = Pick<WireBlock, "id" | "type" | "parentId" | "rank" | "text" | "props">;

/** Blocks in reading order (each parent's children by rank, depth first). */
function readingOrder<T extends HashBlock>(blocks: readonly T[]): { block: T; depth: number }[] {
  const ids = new Set(blocks.map((b) => b.id));
  const children = new Map<string | null, T[]>();
  for (const b of blocks) {
    const parent = b.parentId !== null && ids.has(b.parentId) ? b.parentId : null;
    const list = children.get(parent) ?? [];
    list.push(b);
    children.set(parent, list);
  }
  for (const list of children.values()) list.sort((a, b) => compareRank(a.rank, b.rank) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const out: { block: T; depth: number }[] = [];
  const seen = new Set<string>();
  const walk = (parent: string | null, depth: number) => {
    for (const b of children.get(parent) ?? []) {
      if (seen.has(b.id)) continue;
      seen.add(b.id);
      out.push({ block: b, depth });
      walk(b.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** Keys sorted, so the same props hash the same whatever order they were written in. */
const stable = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(stable) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, stable((v as Record<string, unknown>)[k])])) : v;

/**
 * A fingerprint of a page's content: each block's type, text and props in reading order with its depth. Block
 * ids and ranks don't count (the same content under new ids hashes the same). With `ignoreFiles`, which file a
 * block points at doesn't count either (the same note imported twice uploads its pictures twice).
 */
export function importContentHash(blocks: readonly HashBlock[], o: { ignoreFiles?: boolean } = {}): string {
  const parts = readingOrder(blocks).map(({ block, depth }) => {
    const props = o.ignoreFiles ? Object.fromEntries(Object.entries(block.props ?? {}).filter(([k]) => k !== "fileId")) : (block.props ?? {});
    return JSON.stringify([depth, block.type, stable(block.text), stable(props)]);
  });
  return fnv1a64(parts.join("\n"));
}

export type ReimportAction = "create" | "unchanged" | "replace" | "merge";

/**
 * What an import does with a note that may have come in before:
 * - "create": no page holds it yet;
 * - "unchanged": nothing changed at the source since it came in, and nothing is missing;
 * - "replace": the page was not edited here, so it becomes the source's note as it is now (the page as it was
 *   is kept in its history first);
 * - "merge": the page was edited here: its text stays, and only missing images and attachments are added.
 * A page from an import before the source was recorded (`source` undefined) is never "unchanged": it may have
 * lost its pictures to the old importer.
 */
export function reimportAction(existing: null | { source?: ImportSource; currentHash: string; pendingEdits?: boolean; editedLegacy?: boolean }, modified?: number): ReimportAction {
  if (!existing) return "create";
  const { source } = existing;
  if (!source) return existing.pendingEdits || existing.editedLegacy ? "merge" : "replace";
  const edited = existing.pendingEdits === true || existing.currentHash !== source.hash;
  const changedThere = modified !== undefined && (source.modified === undefined || modified > source.modified);
  if (!changedThere && source.missing === 0) return "unchanged";
  return edited ? "merge" : "replace";
}

/** Whether a page's previous import can be skipped without reading the note again (the state query's answer). */
export function canSkipReimport(state: { documentId: string | null; legacy: boolean; modified: number | null; missing: number }, modified?: number): boolean {
  if (!state.documentId || state.legacy || state.missing > 0) return false;
  if (modified === undefined) return state.modified !== null;
  return state.modified !== null && modified <= state.modified;
}

const DEAD_LINK = /^(?:https?:\/\/)?apple-notes-(image|file)-\d+\/?$/i;

/** Which placeholder a link left by the importer before 2026-11-28 stood for ("image" or "file"), or null. */
function deadLinkKind(b: WireBlock): "image" | "file" | null {
  if (b.type !== "paragraph" || !b.text.length) return null;
  let kind: "image" | "file" | null = null;
  for (const n of b.text as InlineNode[]) {
    if (n.type !== "text") return null;
    const link = n.marks?.find((m) => m.type === "link") as { href?: string } | undefined;
    if (!link) {
      if (n.text.trim()) return null;
      continue;
    }
    const href = link.href ?? "";
    const m = DEAD_LINK.exec(href);
    // A picture whose data couldn't be read became a link to "#" named by its data: address.
    if (m) kind = kind ?? (m[1]!.toLowerCase() as "image" | "file");
    else if (href === "#" && /^data:image\//i.test(n.text.trim())) kind = kind ?? "image";
    else return null;
  }
  return kind;
}

const isAttachment = (b: WireBlock) => (b.type === "image" || b.type === "file") && typeof b.props?.fileId === "string";
const attachmentName = (b: WireBlock) => String((b.props?.name as string | undefined) ?? (b.props?.alt as string | undefined) ?? "").trim().toLowerCase();
const linkText = (b: WireBlock) =>
  (b.text as InlineNode[])
    .map((n) => (n.type === "text" ? n.text : ""))
    .join("")
    .trim()
    .toLowerCase();

/**
 * A page edited here, with the source's attachments it doesn't hold added: each link the old importer left in
 * place of an attachment is replaced by it where it stood (matched by name, then in order), and the rest go at
 * the end of the page. `keyOf` names an imported block's attachment (null: not one); `have` are the keys the page
 * holds already. With `appendRest` false (a page from before keys were kept, which can't tell which pictures it
 * has), only the links are replaced.
 */
export function mergeImportedAttachments(current: readonly WireBlock[], imported: readonly WireBlock[], o: { keyOf: (b: WireBlock) => string | null; have: ReadonlySet<string>; appendRest?: boolean }): { blocks: WireBlock[]; added: string[] } {
  const candidates = imported.filter((b) => isAttachment(b) && b.parentId === null).map((b) => ({ block: b, key: o.keyOf(b) })).filter((c) => c.key === null || !o.have.has(c.key));
  const used = new Set<number>();
  const added: string[] = [];
  const take = (pred: (c: (typeof candidates)[number]) => boolean): (typeof candidates)[number] | null => {
    const i = candidates.findIndex((c, j) => !used.has(j) && pred(c));
    if (i < 0) return null;
    used.add(i);
    return candidates[i]!;
  };
  const blocks: WireBlock[] = current.map((b) => {
    const kind = deadLinkKind(b);
    if (!kind) return b;
    const text = linkText(b);
    const sameKind = (c: (typeof candidates)[number]) => (kind === "image" ? c.block.type === "image" : true);
    const found = take((c) => sameKind(c) && text !== "" && attachmentName(c.block) === text) ?? take(sameKind) ?? take(() => true);
    if (!found) return b;
    if (found.key) added.push(found.key);
    return { ...found.block, id: b.id, parentId: b.parentId, rank: b.rank };
  });
  if (o.appendRest !== false) {
    const rest = candidates.filter((_, j) => !used.has(j));
    if (rest.length) {
      const roots = blocks.filter((b) => b.parentId === null).map((b) => b.rank).sort(compareRank);
      const ranks = rankSequence(rest.length, roots.at(-1) ?? null, null);
      rest.forEach((c, i) => {
        blocks.push({ ...c.block, parentId: null, rank: ranks[i]! });
        if (c.key) added.push(c.key);
      });
    }
  }
  return { blocks, added };
}

/**
 * Whether a page from an import before keys were kept was edited here since: a block of it was written, or
 * added, more than `slackMs` after the import made the first ones (the import writes them all at once).
 */
export function editedSinceImport(rows: readonly { createdAt: number; updatedAt: number }[], slackMs = 60_000): boolean {
  if (!rows.length) return false;
  const made = Math.min(...rows.map((r) => r.createdAt));
  return rows.some((r) => r.updatedAt > made + slackMs || r.createdAt > made + slackMs);
}
