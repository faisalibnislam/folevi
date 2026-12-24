// The check in the fake servers itself: it catches any readable words for what is encrypted, and leaves the rest alone.
import { expect, test } from "vitest";
import { encryptedHere, serverGot, takeLeaks } from "./nothingUnsealed";

const block = { id: "b", type: "paragraph", text: [{ type: "text", text: "any words" }], props: {} };
const push = (...ops: unknown[]) => serverGot("sync:push", { scope: { kind: "personal" }, ops });

test("any readable words for an encrypted note, folder, comment or place are caught", () => {
  const W = { kind: "workspace", workspaceId: "W" };
  encryptedHere("note", "N");
  encryptedHere("folder", "F");
  encryptedHere("thread", "T");
  encryptedHere("place", "workspace:W");
  push({ kind: "block.upsert", documentId: "N", block });
  push({ kind: "document.update", documentId: "N", patch: { title: "x" } });
  push({ kind: "document.create", document: { id: "C", title: "x", parentDocumentId: "N" } });
  push({ kind: "document.create", document: { id: "C", title: "x", parentDocumentId: null, scope: W } });
  serverGot("organization:renameFolder", { folderId: "F", name: "x" });
  serverGot("comments:reply", { threadId: "T", body: [{ type: "text", text: "x" }] });
  serverGot("organization:createFolder", { scope: W, name: "x" });
  expect(takeLeaks()).toHaveLength(7);
});

test("sealed words, changes without words, and ordinary notes aren't", () => {
  encryptedHere("note", "N");
  push({ kind: "block.upsert", documentId: "N", block: { ...block, text: [], sealed: { c: "x" } } });
  push({ kind: "block.delete", documentId: "N", blockId: "b" }, { kind: "document.update", documentId: "N", patch: { folderId: "F" } });
  push({ kind: "block.upsert", documentId: "PLAIN", block });
  serverGot("e2ee/content:renameFolder", { folderId: "F", sealedName: "x" });
  expect(takeLeaks()).toEqual([]);
});
