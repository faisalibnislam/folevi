// Move or copy to workspace (components/views/MoveOrCopyDialog.tsx): one dialog for notes and folders. What it
// sends for each choice, when moving isn't offered, and what it says when a folder's notes had to stay.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { getFunctionName, type FunctionReference } from "convex/server";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  },
  close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  },
});

const calls: { name: string; args: Record<string, unknown> }[] = [];
let answer: (name: string, args: Record<string, unknown>) => unknown = () => ({ id: "new" });
const toasts: string[] = [];
/** What waits here going to the server first (lib/sync/engine.ts). */
const whenSent = vi.fn(async (_ids: readonly string[] | null, _opts?: { copy?: boolean }) => undefined);
const went: string[] = [];
const contexts: unknown[] = [];

vi.mock("convex/react", async (actual) => ({
  ...(await actual<typeof import("convex/react")>()),
  useMutation: (ref: FunctionReference<"mutation">) => async (args: Record<string, unknown>) => {
    calls.push({ name: getFunctionName(ref), args });
    return answer(getFunctionName(ref), args);
  },
}));
vi.mock("@/lib/app/state", async (actual) => ({
  ...(await actual<typeof import("@/lib/app/state")>()),
  useAppState: () => ({ engine: { whenSent }, scope: { kind: "personal" }, workspaces: [{ id: "ws1", name: "Acme", canEdit: true }, { id: "ws2", name: "Read only", canEdit: false }], setContext: (s: unknown) => contexts.push(s) }),
}));
vi.mock("@/lib/app/router", async (actual) => ({ ...(await actual<typeof import("@/lib/app/router")>()), useAppRouter: () => ({ navigate: (to: string) => went.push(to) }) }));
vi.mock("@/lib/app/folders", async (actual) => ({ ...(await actual<typeof import("@/lib/app/folders")>()), useFolderTree: () => ({ folders: [], tags: [] }) }));
vi.mock("@/lib/mode", async (actual) => ({ ...(await actual<typeof import("@/lib/mode")>()), useCapabilities: () => ({ copyTo: true }) }));
vi.mock("@/components/ui/Toast", async (actual) => ({ ...(await actual<typeof import("@/components/ui/Toast")>()), useToast: () => ({ show: (m: string) => toasts.push(m) }) }));

const { MoveOrCopyDialog } = await import("@/components/views/MoveOrCopyDialog");

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  for (const list of [calls, toasts, went, contexts]) list.length = 0;
  answer = () => ({ id: "new" });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const show = (props: Partial<Parameters<typeof MoveOrCopyDialog>[0]>) => act(() => root.render(<MoveOrCopyDialog open onClose={() => undefined} {...props} />));
const button = (name: string) => [...document.querySelectorAll("button")].filter((b) => b.textContent?.trim() === name).at(-1)!;
const press = async (name: string) => {
  await act(async () => button(name).click());
};
const radio = (name: string) => [...document.querySelectorAll('[role="radio"]')].find((r) => r.textContent === name) as HTMLElement | undefined;
const ACME = { kind: "workspace", workspaceId: "ws1" };

describe("Move or copy to workspace", () => {
  test("moves to the first other place unless told otherwise, and follows the note when it's on screen", async () => {
    show({ documentIds: ["n1"], noteTitle: "Plan", follow: true });
    expect(radio("Move")!.getAttribute("aria-checked")).toBe("true");
    await press("Move");
    expect(calls).toEqual([{ name: "moves:moveTo", args: { documentId: "n1", destination: ACME, folderId: null } }]);
    expect(toasts).toEqual(["Moved to Acme"]);
    expect(contexts).toEqual([ACME]);
    expect(went).toEqual(["/d/new"]);
  });

  test("copies when Copy is picked, and stays where you are", async () => {
    show({ documentIds: ["n1", "n2"], follow: true });
    await act(async () => radio("Copy")!.click());
    await press("Copy");
    expect(calls.map((c) => c.name)).toEqual(["copies:copyTo", "copies:copyTo"]);
    expect(calls[0]!.args).toEqual({ documentId: "n1", destination: ACME, folderId: null, includeSubpages: true });
    expect(toasts).toEqual(["Copied 2 notes to Acme"]);
    expect(went).toEqual([]);
  });

  test("folders and notes go together, and what stayed is said with its reason", async () => {
    answer = (name) => (name === "moves:moveFolder" ? { id: "f9", left: 2, problem: "Encrypted notes can't move.", more: false } : { id: "n1" });
    show({ documentIds: ["n1"], folders: [{ id: "f1", name: "Client" }] });
    await press("Move");
    expect(calls).toEqual([
      { name: "moves:moveFolder", args: { folderId: "f1", destination: ACME, parentFolderId: null } },
      { name: "moves:moveTo", args: { documentId: "n1", destination: ACME, folderId: null } },
    ]);
    expect(toasts).toEqual(["Moved to Acme. 2 notes stayed here. Encrypted notes can't move."]);
  });

  test("something you only read, or a page shared with you, can only be copied", async () => {
    show({ folders: [{ id: "f1", name: "Client" }], canMove: false });
    expect(radio("Move")).toBeUndefined();
    await press("Copy");
    expect(calls.map((c) => c.name)).toEqual(["copies:copyFolder"]);
    show({ documentIds: ["n1"], from: null });
    expect(radio("Move")).toBeUndefined();
  });

  test("what was just typed goes to the server before it copies, and nothing is copied when it can't", async () => {
    whenSent.mockClear();
    whenSent.mockImplementationOnce(async () => Promise.reject(new Error("You’re offline.")));
    show({ documentIds: ["n1"], noteTitle: "Plan", canMove: false });
    await press("Copy");
    expect(calls).toEqual([]);
    expect(toasts.at(-1)).toContain("You're offline");
    whenSent.mockImplementationOnce(async () => {
      expect(calls).toEqual([]);
    });
    await press("Copy");
    expect(whenSent).toHaveBeenLastCalledWith(["n1"], { copy: true });
    expect(calls).toHaveLength(1);
  });
});
