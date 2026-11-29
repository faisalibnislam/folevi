// Home's "Foli DNA · this week" (components/views/HomeBlocks.tsx DnaWeek; the Mac, iPhone and iPad have the same
// rule in FoleviScreens HomeDnaWeek): a small Foli DNA map of the notes made, edited or linked in the last seven
// days and what they're connected to, at most WEEK_CAP dots. A quiet week shows the most linked notes instead.
import type { DnaEdge, DnaNode } from "./analysis";

export const WEEK_CAP = 40;
export const WEEK_MS = 7 * 86_400_000;

export interface DnaWeekMap {
  nodes: DnaNode[];
  edges: DnaEdge[];
  /** Links between notes made this week. */
  count: number;
  /** Nothing happened this week: these are the most linked notes. */
  quiet: boolean;
}

export function dnaWeek(nodes: readonly DnaNode[], edges: readonly DnaEdge[], now: number, cap = WEEK_CAP): DnaWeekMap {
  const since = now - WEEK_MS;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const isNote = (id: string) => byId.get(id)?.kind === "note";
  const known = edges.filter((e) => byId.has(e.source) && byId.has(e.target) && e.source !== e.target);
  const degree = new Map<string, number>();
  for (const e of known) for (const id of [e.source, e.target]) degree.set(id, (degree.get(id) ?? 0) + 1);
  const byDegree = (a: string, b: string) => (degree.get(b) ?? 0) - (degree.get(a) ?? 0) || (a < b ? -1 : 1);

  const newLinks = known.filter((e) => (e.createdAt ?? 0) >= since);
  const count = newLinks.filter((e) => isNote(e.source) && isNote(e.target)).length;
  const active = new Set<string>();
  for (const n of nodes) if (n.kind === "note" && Math.max(n.createdAt ?? 0, n.updatedAt ?? 0) >= since) active.add(n.id);
  for (const e of newLinks) for (const id of [e.source, e.target]) if (isNote(id)) active.add(id);

  const quiet = active.size === 0;
  // A quiet week: the most linked notes stand in for the week's.
  const core = quiet ? nodes.filter((n) => n.kind === "note" && (degree.get(n.id) ?? 0) > 0).map((n) => n.id).sort(byDegree).slice(0, Math.max(1, Math.floor(cap / 4))) : [...active].sort(byDegree);

  const keep = new Set<string>();
  for (const id of core) {
    if (keep.size >= cap) break;
    keep.add(id);
  }
  // Then what they link to (notes, people, projects...), the best connected first, while there's room.
  const around = new Set<string>();
  for (const e of known) {
    if (keep.has(e.source) && !keep.has(e.target)) around.add(e.target);
    else if (keep.has(e.target) && !keep.has(e.source)) around.add(e.source);
  }
  for (const id of [...around].sort(byDegree)) {
    if (keep.size >= cap) break;
    keep.add(id);
  }
  return {
    nodes: nodes.filter((n) => keep.has(n.id)),
    edges: known.filter((e) => keep.has(e.source) && keep.has(e.target)),
    count,
    quiet,
  };
}
