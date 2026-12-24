// @vitest-environment jsdom
// A change to an encrypted note is refused because the note isn't encrypted any more, with that note open: the refused words
// leave the editor too, by every way they could come back (moving or splitting the line, undo and redo).
import "fake-indexeddb/auto";
import { afterEach, describe, expect, test, vi } from "vitest";
import { act, createRef, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ConvexReactClient } from "convex/react";
import type { SyncOp, WireBlock, WireScope } from "@folevi/editor-schema";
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
import { moveSubtreeTo, turnInto } from "@/components/editor/commands";
import { activeRouter, setAccountUnencrypted, setActiveRouter } from "@/lib/e2ee/router/active";
import { serverGot } from "./e2ee/nothingUnsealed";

const lines = (ed: { state: { doc: { forEach(f: (n: { textContent: string }) => void): void } } }) => {
  const out: string[] = [];
  ed.state.doc.forEach((n) => out.push(n.textContent));
  return out;
};

afterEach(() => {
  setAccountUnencrypted(false);
  setActiveRouter(null);
});

/** The note open, a line typed in while it was encrypted, more typed that isn't saved yet; then it isn't any more. */
async function refusedWhileOpen(account: string) {
  const rows = [block("X", "first line", "M", 3), block("Y", "second line", "V", 1)];
  setActiveRouter({ spaces: { isSealed: () => true, document: () => ({ scope: "personal", sealed: true }) }, sealing: () => "wait" } as never);
  const { engine, handle } = await open(account, rows, rows.map((b) => ({ ...b })));
  (engine as unknown as { client: unknown }).client = {
    mutation: vi.fn(async (_fn: unknown, a: { ops: SyncOp[] }) => {
      if ((activeRouter() as unknown) === null) serverGot("sync:push", a);
      return a.ops.map((o) => ({ opId: o.opId, status: "applied", revision: 9 }));
    }),
  };
  const ed = handle.current!.editor!;
  await act(async () => {
    ed.commands.insertContentAt(1, "SECRET ");
    handle.current!.flush();
    ed.commands.insertContentAt(1, "SECRET unsaved ");
  });
  expect(lines(ed)[0]).toContain("SECRET");
  setActiveRouter(null);
  setAccountUnencrypted(true);
  await act(async () => {
    engine.setOnline(true);
    await engine.flush();
  });
  const send = async () =>
    act(async () => {
      handle.current!.flush();
      await engine.flush();
      await engine.flush();
    });
  return { engine, ed, handle, send };
}

describe("refused words of a note that's open", () => {
  test("leave the editor, with what wasn't saved yet; moving, splitting and turning the line send none of them", async () => {
    const { engine, ed, send } = await refusedWhileOpen("acct-open-refused");
    expect(lines(ed)).toEqual(["first line", "second line"]);
    expect(JSON.stringify(engine.state.errors)).toContain("SECRET unsaved");
    await act(async () => {
      ed.view.dispatch(moveSubtreeTo(ed.state, 0, 2, 0)!.tr);
      ed.commands.setTextSelection(ed.state.doc.content.size - 3);
      ed.commands.splitBlock();
      turnInto(ed, "quote");
    });
    await send();
    expect(engine.state.pending).toEqual([]);
    engine.dispose();
  });

  test("undo and redo don't bring them back", async () => {
    const { engine, ed, send } = await refusedWhileOpen("acct-open-undo");
    await act(async () => {
      for (let i = 0; i < 5; i++) ed.commands.undo();
      for (let i = 0; i < 5; i++) ed.commands.redo();
    });
    expect(lines(ed).join()).not.toContain("SECRET");
    await send();
    engine.dispose();
  });
});
