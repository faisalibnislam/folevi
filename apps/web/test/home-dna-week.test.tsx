// Home's "Foli DNA · this week" (owner, 2026-11-29): a small live Foli DNA map of the notes made, edited or linked in
// the last seven days and what they link to, at most 40 dots, the most linked notes on a quiet week. It stays still
// (the page scrolls over it); hover lights a dot and its links, a click opens it, a tap lights then opens.
import { afterEach, describe, expect, test, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { DnaEdge, DnaNode } from "@/lib/graph/analysis";

const state = vi.hoisted(() => ({ graph: undefined as unknown, navigate: vi.fn() }));
vi.mock("convex/react", () => ({ useMutation: () => async () => null, useAction: () => async () => ({}), useQuery: () => undefined }));
vi.mock("@/lib/convex/queries", () => ({ useQuery: () => state.graph }));
vi.mock("@/lib/app/state", () => ({ useAppState: () => ({ profile: { id: "me" }, context: { kind: "personal" }, workspaces: [], scope: { kind: "personal" } }) }));
vi.mock("@/lib/app/router", () => ({
  useAppRouter: () => ({ navigate: state.navigate }),
  AppLink: (p: { href: string; children: React.ReactNode; className?: string }) => createElement("a", { href: p.href, className: p.className }, p.children),
}));
vi.mock("@/components/app/Shell", () => ({ ViewChrome: (p: { children: React.ReactNode }) => p.children, useShell: () => ({ openAsk: vi.fn() }) }));

const { dnaWeek, WEEK_CAP, WEEK_MS } = await import("@/lib/graph/week");
const { DnaWeek, weekLine } = await import("@/components/views/HomeBlocks");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
class NoResize {
  observe() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", NoResize);

const NOW = Date.UTC(2026, 10, 29, 12);
const DAY = 86_400_000;
const note = (id: string, updatedAt = NOW - 30 * DAY, createdAt = NOW - 60 * DAY): DnaNode => ({ id, kind: "note", label: id.toUpperCase(), updatedAt, createdAt, folderId: null, tagIds: [] });
const link = (source: string, target: string, createdAt = NOW - 30 * DAY): DnaEdge => ({ source, target, kind: "link", inferred: false, createdAt });

describe("the week's notes", () => {
  test("notes edited or linked this week, and what they link to; the rest stay off", () => {
    const nodes = [note("a", NOW - DAY), note("b"), note("c"), note("d"), note("e"), { id: "p", kind: "person", label: "Ana" }];
    const edges = [link("a", "b"), link("c", "d", NOW - 2 * DAY), { source: "p", target: "a", kind: "mention", inferred: true }, link("e", "b")];
    const w = dnaWeek(nodes, edges, NOW);
    expect(w.nodes.map((n) => n.id).sort()).toEqual(["a", "b", "c", "d", "p"]);
    expect(w.edges).toHaveLength(3);
    expect(w.count).toBe(1);
    expect(w.quiet).toBe(false);
  });

  test("never more than the cap, the week's own notes first", () => {
    const nodes = [note("hub", NOW - DAY), ...Array.from({ length: 60 }, (_, i) => note(`n${i}`))];
    const edges = Array.from({ length: 60 }, (_, i) => link("hub", `n${i}`));
    const w = dnaWeek(nodes, edges, NOW);
    expect(w.nodes).toHaveLength(WEEK_CAP);
    expect(w.nodes.some((n) => n.id === "hub")).toBe(true);
    expect(w.edges.every((e) => w.nodes.some((n) => n.id === e.source) && w.nodes.some((n) => n.id === e.target))).toBe(true);
  });

  test("a quiet week shows the most linked notes", () => {
    const nodes = [note("a"), note("b"), note("c"), note("lonely")];
    const edges = [link("a", "b"), link("a", "c")];
    const w = dnaWeek(nodes, edges, NOW);
    expect(w.quiet).toBe(true);
    expect(w.count).toBe(0);
    expect(w.nodes.map((n) => n.id).sort()).toEqual(["a", "b", "c"]);
  });

  test("a link made just over a week ago doesn't count", () => {
    const w = dnaWeek([note("a"), note("b")], [link("a", "b", NOW - WEEK_MS - 1)], NOW);
    expect(w.quiet).toBe(true);
  });

  test("the line under the map", () => {
    expect(weekLine({ count: 1, quiet: false })).toBe("1 new link between your notes this week");
    expect(weekLine({ count: 3, quiet: false })).toBe("3 new links between your notes this week");
    expect(weekLine({ count: 0, quiet: true })).toBe("No new links this week: your most linked notes");
    expect(weekLine({ count: 0, quiet: false })).toBe("No new links this week: the notes you worked on and what they link to");
  });
});

let roots: Root[] = [];
afterEach(() => {
  act(() => roots.forEach((r) => r.unmount()));
  roots = [];
  document.body.innerHTML = "";
  state.graph = undefined;
  state.navigate.mockReset();
  vi.useRealTimers();
});

function render() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  act(() => root.render(createElement(DnaWeek, { load: true })));
  return host;
}

function pointer(el: Element, type: string, pointerType: string) {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: 10, clientY: 10 });
  Object.assign(e, { pointerId: 1, pointerType });
  act(() => {
    el.dispatchEvent(e);
  });
}

describe("the card", () => {
  const graph = () => {
    const now = Date.now();
    return {
      nodes: [note("hub", now - DAY), note("x"), note("y"), { id: "p", kind: "person", label: "Ana" }],
      edges: [link("hub", "x", now - DAY), link("hub", "y"), { source: "p", target: "hub", kind: "mention", inferred: true }],
    };
  };

  test("draws the week as a Foli DNA map, shapes by kind, with the line under it", async () => {
    state.graph = graph();
    const host = render();
    await act(async () => new Promise((r) => setTimeout(r, 60)));
    const dots = [...host.querySelectorAll<SVGGElement>('g[role="button"]')];
    expect(dots.map((d) => d.dataset.node).sort()).toEqual(["hub", "p", "x", "y"]);
    // A person is a shape, not a circle (the big map's key).
    expect(dots.find((d) => d.dataset.node === "p")!.querySelector("path")).not.toBeNull();
    expect(host.textContent).toContain("1 new link between your notes this week");
  });

  test("the page scrolls over it: a wheel isn't taken", async () => {
    state.graph = graph();
    const host = render();
    await act(async () => new Promise((r) => setTimeout(r, 60)));
    const app = host.querySelector('[role="application"]')!;
    const wheel = new WheelEvent("wheel", { deltaY: 40, bubbles: true, cancelable: true });
    app.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(false);
    expect(app.className).toContain("touch-pan-y");
  });

  test("hover lights a dot and its links and dims the rest; a click opens it", async () => {
    state.graph = graph();
    const host = render();
    await act(async () => new Promise((r) => setTimeout(r, 60)));
    const dot = (id: string) => host.querySelector<SVGGElement>(`g[data-node="${id}"]`)!;
    act(() => {
      dot("x").dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    });
    expect(dot("x").getAttribute("opacity")).toBe("1");
    expect(dot("hub").getAttribute("opacity")).toBe("1");
    expect(Number(dot("y").getAttribute("opacity"))).toBeLessThan(1);
    expect([...dot("x").querySelectorAll("text")].map((t) => t.textContent)).toContain("X");
    pointer(dot("x"), "pointerdown", "mouse");
    pointer(dot("x"), "pointerup", "mouse");
    expect(state.navigate).toHaveBeenCalledWith("/d/x");
  });

  test("on a touch screen the first tap lights, the second opens", async () => {
    state.graph = graph();
    const host = render();
    await act(async () => new Promise((r) => setTimeout(r, 60)));
    const y = host.querySelector<SVGGElement>('g[data-node="y"]')!;
    pointer(y, "pointerdown", "touch");
    pointer(y, "pointerup", "touch");
    expect(state.navigate).not.toHaveBeenCalled();
    expect(Number(host.querySelector('g[data-node="x"]')!.getAttribute("opacity"))).toBeLessThan(1);
    pointer(y, "pointerdown", "touch");
    pointer(y, "pointerup", "touch");
    expect(state.navigate).toHaveBeenCalledWith("/d/y");
  });

  test("no links at all: says how to make one", () => {
    state.graph = { nodes: [note("a")], edges: [] };
    const host = render();
    expect(host.textContent).toContain("No links between your notes yet");
  });
});
