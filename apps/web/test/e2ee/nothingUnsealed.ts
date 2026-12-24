// The rule every fake server holds (docs/SYNC_PROTOCOL.md): words of an end-to-end encrypted note never reach the server
// readable. Tests write such words with one of these marks in them; a fake server hands what it's sent to `serverGot`,
// and the test fails afterwards if a mark was in it, whatever else it checked.
import { afterEach, expect } from "vitest";

/** Words that were written in an encrypted note (or name something in an encrypted place). */
export const SECRET = /ZQXJ|SECRET/;

const leaks: string[] = [];

/** What reached the server: a function's name and its arguments. */
export function serverGot(name: string, args: unknown): void {
  const text = JSON.stringify(args, (_key, value: unknown) => (typeof value === "bigint" ? String(value) : value)) ?? "";
  if (SECRET.test(text)) leaks.push(`${name}: ${text.slice(0, 300)}`);
}

afterEach(() => {
  const found = leaks.splice(0);
  expect(found, "Readable words of an encrypted note reached the server").toEqual([]);
});
