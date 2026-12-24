// The rule every fake server holds (docs/SYNC_PROTOCOL.md): words of an end-to-end encrypted note never reach the server
// readable. A fake server hands what it's sent to `serverGot`, and the test fails afterwards, whatever else it checked, if
// - it has readable words for a note, folder or comment that is encrypted there (as `encryptedHere` was told, or as the
//   fake server itself knows), whatever the words are; or
// - it has a mark in it (`SECRET`): words written while a note was encrypted, wherever they are sent later.
import { afterEach, expect } from "vitest";
import type { WireScope } from "@folevi/editor-schema";

/** Words that were written in an encrypted note (or name something in an encrypted place). */
export const SECRET = /ZQXJ|SECRET/;

export type Kind = "note" | "folder" | "thread" | "comment" | "place";
export type IsEncrypted = (kind: Kind, id: string) => boolean;

const leaks: string[] = [];
const told = new Set<string>();

/** Says what is encrypted on a fake server that keeps no notes of its own (a place by its scope key). */
export function encryptedHere(kind: Kind, id: string): void {
  told.add(`${kind}:${id}`);
}

type Args = Record<string, unknown>;
const NAMED: readonly [string, Kind][] = [
  ["documentId", "note"],
  ["rowDocumentId", "note"],
  ["parentDocumentId", "note"],
  ["folderId", "folder"],
  ["parentFolderId", "folder"],
  ["threadId", "thread"],
  ["commentId", "comment"],
];
const WORDS = ["name", "title", "body", "value", "values", "text", "content", "icon", "cover", "style"];
const filled = (v: unknown): boolean => (v && typeof v === "object" ? Object.keys(v).length > 0 : v !== undefined && v !== null && v !== "");
const hasWords = (a: Args) => WORDS.some((k) => filled(a[k]));
const placeKey = (s: WireScope) => (s.kind === "workspace" ? `workspace:${s.workspaceId}` : "personal");

function readable(name: string, args: Args, is: IsEncrypted): boolean {
  const about = (a: Args) => NAMED.some(([arg, kind]) => typeof a[arg] === "string" && is(kind, a[arg] as string));
  const inPlace = (scope: unknown) => !!scope && is("place", placeKey(scope as WireScope));
  // (The calls made for encrypted notes carry sealed bytes.)
  if (name.startsWith("e2ee/")) return false;
  if (!Array.isArray(args.ops)) return hasWords(args) && (about(args) || inPlace(args.scope));
  return (args.ops as Args[]).some((op) => {
    if (op.kind === "document.create") {
      const d = op.document as Args;
      return !d.sealed && hasWords(d) && (about(d) || (!d.parentDocumentId && inPlace(d.scope ?? args.scope)));
    }
    if (op.kind === "document.update") return hasWords(op.patch as Args) && about(op);
    const b = op.block as Args | undefined;
    return !!b && !b.sealed && (filled(b.text) || filled(b.props)) && about(op);
  });
}

/** What reached the server: a function's name and its arguments; `is` when the server itself knows what is encrypted. */
export function serverGot(name: string, args: unknown, is: IsEncrypted = (kind, id) => told.has(`${kind}:${id}`)): void {
  const text = JSON.stringify(args, (_key, value: unknown) => (typeof value === "bigint" ? String(value) : value)) ?? "";
  if (SECRET.test(text) || readable(name, (args ?? {}) as Args, is)) leaks.push(`${name}: ${text.slice(0, 300)}`);
}

/** What was caught so far, taken (for the test of the check itself). */
export const takeLeaks = (): string[] => leaks.splice(0);

afterEach(() => {
  told.clear();
  expect(takeLeaks(), "Readable words of an encrypted note reached the server").toEqual([]);
});
