// @vitest-environment jsdom
// A line or code block typed past the longest a block can be (lib: editor/longBlocks.ts). The server refuses such a
// block whole: a line went back to what it was before, and a code block was emptied.
import "fake-indexeddb/auto";
import { afterEach, describe, expect, test, vi } from "vitest";
import { act, createRef, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ConvexReactClient } from "convex/react";
import { LIMITS, type SyncOp, type WireBlock, type WireScope } from "@folevi/editor-schema";
import { SyncEngine } from "@/lib/sync/engine";
import { Editor, type EditorHandle } from "@/components/editor/Editor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("convex/react", () => ({ useConvex: () => ({}), useAction: () => vi.fn(), useMutation: () => vi.fn(async () => undefined), useQuery: () => undefined }));
vi.mock("@/components/editor/EditorMenus", () => ({ EditorMenus: () => null }));
vi.mock("@/components/editor/PageLinkStatusWatcher", () => ({ PageLinkStatusWatcher: () => null }));
vi.mock("@/components/ai/useAi", () => ({ useAiEnabled: () => false }));
vi.mock("@/components/editor/pastedFiles", () => ({ usePastedFiles: () => undefined }));
vi.mock("@/components/editor/canvas/imageFiles", () => ({ useClipboardImageFiles: () => undefined }));

const PERSONAL: WireScope = { kind: "personal" };
const offline = { mutation: vi.fn(async () => { throw new Error("offline"); }) } as unknown as ConvexReactClient;
const block = (id: string, text: string, rank: string, revision: number): WireBlock => ({ id, type: "paragraph", parentId: null, rank, schemaVersion: 1, text: [{ type: "text", text }], props: {}, revision });
const DECORATIONS = { presence: [], commentBlocks: new Set<string>(), selectedBlocks: new Set<string>(), conflictBlocks: new Set<string>() };

let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
});

const settle = async (ms = 30) => act(async () => await new Promise((r) => setTimeout(r, ms)));

/** The note page around the editor: once drawn, it hands the engine the server's blocks and tells the editor. */
function Page({ engine, handle, server }: { engine: SyncEngine; handle: React.RefObject<EditorHandle | null>; server: WireBlock[] }) {
  useEffect(() => {
    handle.current?.flush();
    engine.reconcileDocument("doc", server);
    handle.current?.applyFromEngine();
  }, [engine, handle, server]);
  return <Editor ref={handle} documentId="doc" engine={engine} accountKey="acct" editable decorations={DECORATIONS} />;
}

async function open(account: string, held: WireBlock[], server: WireBlock[]) {
  const engine = await SyncEngine.open(offline, account, PERSONAL, "web-1");
  engine.setOnline(false);
  // What this device holds from the last time the note was open here.
  engine.reconcileDocument("doc", held);
  engine.markShown("doc");
  const handle = createRef<EditorHandle | null>();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<Page engine={engine} handle={handle} server={server} />));
  await settle();
  return { engine, handle };
}
const upserts = (engine: SyncEngine) => (engine.state.pending as SyncOp[]).flatMap((op) => (op.kind === "block.upsert" ? [op.block] : []));
const mounted = async (account: string, b: WireBlock) => {
  const { engine, handle } = await open(account, [b], [{ ...b }]);
  return { engine, handle, ed: handle.current!.editor! };
};

describe("typing past the longest a block can be", () => {
  test("a line continues in the next one, the caret with it, and nothing saved is over the limit", async () => {
    const { engine, handle, ed } = await mounted("acct-long-line", block("X", "word ".repeat(LIMITS.maxTextLength / 5 - 1), "V", 1));
    await act(async () => {
      ed.commands.setTextSelection(ed.state.doc.content.size - 1);
      ed.view.dispatch(ed.state.tr.insertText("typed at the very end"));
      handle.current!.flush();
    });
    expect(ed.state.doc.childCount).toBe(2);
    expect(ed.state.doc.textContent).toMatch(/typed at the very end$/);
    expect(ed.state.doc.textContent).toHaveLength(LIMITS.maxTextLength - 5 + 21);
    // Typing goes on where it was.
    await act(async () => {
      ed.view.dispatch(ed.state.tr.insertText("!"));
      handle.current!.flush();
    });
    expect(ed.state.doc.child(1).textContent).toMatch(/typed at the very end!$/);
    const saved = upserts(engine);
    expect(saved.map((b) => b.id)).toContain("X");
    expect(saved).toHaveLength(2);
    for (const b of saved) expect(b.text.map((n) => ("text" in n ? n.text : "")).join("").length).toBeLessThanOrEqual(LIMITS.maxTextLength);
    engine.dispose();
  });

  test("code continues in another code block of its language", async () => {
    const lines = `${"x".repeat(99)}\n`.repeat(LIMITS.maxCodeLength / 100);
    const { engine, handle, ed } = await mounted("acct-long-code", { ...block("C", "", "V", 1), type: "code", text: [], props: { code: lines, language: "python" } });
    await act(async () => {
      ed.commands.setTextSelection(ed.state.doc.content.size - 1);
      ed.view.dispatch(ed.state.tr.insertText("one more line"));
      handle.current!.flush();
    });
    const saved = upserts(engine).map((b) => b.props as { code: string; language: string });
    expect(saved.map((p) => p.language)).toEqual(["python", "python"]);
    expect(saved.map((p) => p.code).join("\n")).toBe(`${lines}one more line`);
    for (const p of saved) expect(p.code.length).toBeLessThanOrEqual(LIMITS.maxCodeLength);
    engine.dispose();
  });

  test("a toggle that continues keeps its lines, and undo takes the typing back for good", async () => {
    const full = "word ".repeat(LIMITS.maxTextLength / 5 - 1);
    const toggle = { ...block("T", full, "V", 1), type: "toggle", props: { collapsed: false } };
    const child = { ...block("K", "inside the toggle", "V", 1), parentId: "T" };
    const { engine, handle } = await open("acct-long-toggle", [toggle, child], [{ ...toggle }, { ...child }]);
    const ed = handle.current!.editor!;
    const end = () => ed.state.doc.child(0).nodeSize - 1;
    await act(async () => {
      ed.commands.setTextSelection(end());
      ed.view.dispatch(ed.state.tr.insertText("typed at the end"));
      handle.current!.flush();
    });
    const saved = new Map(engine.documentBlocks("doc").map((b) => [b.id, b]));
    expect(saved.size).toBe(3);
    expect(saved.get("K")!.parentId).toBe("T");
    await act(async () => {
      ed.commands.undo();
      handle.current!.flush();
    });
    expect(ed.state.doc.childCount).toBe(2);
    expect(ed.state.doc.child(0).textContent).toBe(full);
    engine.dispose();
  });
});
