// "Copy text" in the sync details: the words the server refused can be taken somewhere else (the note may be gone).
import { afterEach, describe, expect, test, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { WireBlock } from "@folevi/editor-schema";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const toasts: string[] = [];
vi.mock("@/components/ui/Toast", async (actual) => ({ ...(await actual<typeof import("@/components/ui/Toast")>()), useToast: () => ({ show: (m: string) => toasts.push(m) }) }));
const { CopyRefusedText, describeError, onlyUnsealed, outboxWords } = await import("@/components/app/SyncStatus");

const block = (id: string, text: string): WireBlock => ({ id, type: "paragraph", parentId: "gone", rank: "V", schemaVersion: 1, text: [{ type: "text", text }], props: {} });
let root: Root | null = null;
const show = (errors: Parameters<typeof CopyRefusedText>[0]["errors"]) => {
  const host = document.createElement("div");
  root = createRoot(host);
  act(() => root!.render(<CopyRefusedText errors={errors} className="" />));
  return host;
};
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  toasts.length = 0;
});

describe("what the server refused", () => {
  test("Copy text takes every refused line and title", async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const host = show([
      { opId: "1", code: "not_found", documentId: "d", block: block("a", "words for a deleted note") },
      { opId: "2", code: "title_conflict", documentId: "d", message: "Theirs", patch: { title: "My title" } },
    ]);
    await act(async () => host.querySelector("button")!.click());
    expect(writeText).toHaveBeenCalledWith("words for a deleted note\n\nMy title");
    expect(toasts).toEqual(["Text copied"]);
  });

  test("isn't offered when nothing refused had words", () => {
    expect(show([{ opId: "1", code: "forbidden", documentId: "d", patch: { icon: "x" } }]).querySelector("button")).toBeNull();
  });

  test("a change for a note that isn't encrypted any more: its own words, to copy, and no Retry when that's all there is", () => {
    const message = "This note isn't encrypted anymore, so this change wasn't sent. Copy the text to add it again.";
    const unsealed = { opId: "4", code: "unsealed", message, documentId: "d", block: block("a", "x") };
    expect(describeError(unsealed)).toBe(message);
    expect(show([unsealed]).querySelector("button")!.textContent).toBe("Copy text");
    expect(onlyUnsealed([unsealed], "error", false)).toBe(true);
    expect(onlyUnsealed([unsealed, { opId: "5", code: "forbidden" }], "error", false)).toBe(false);
    expect(onlyUnsealed([unsealed], "error", true)).toBe(false);
  });

  test("the words in a change that waited in the outbox: a comment, a name, a value", () => {
    expect([{ body: [{ type: "text", text: "a comment" }] }, { name: "Trips" }, { title: "A row" }, { value: 12 }, { value: null }].map((args) => outboxWords({ args } as never))).toEqual(["a comment", "Trips", "A row", "12", ""]);
  });

  test("a second daily note says why it wasn't saved", () => {
    expect(describeError({ opId: "3", code: "exists", document: { id: "d", kind: "daily", title: "December 24", icon: null, parentDocumentId: null, folderId: null } })).toBe("The new note “December 24” wasn't saved. There's already a daily note for that day.");
  });

  test("a title says whose shows now, and what Retry does", () => {
    expect(describeError({ opId: "2", code: "title_conflict", message: "Theirs", patch: { title: "Mine" } })).toBe("Someone else renamed a page to “Theirs”. Retry to use your title, “Mine”.");
  });
});
