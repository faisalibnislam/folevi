// The native apps call Convex by name through Settings' allowlist (apps/web/src/lib/engine/viewsSettings.ts), with
// untyped arguments: nothing in Swift says when one is missing. This reads those calls out of the Swift sources and
// checks each against the function's own arguments. (Delete account and Delete workspace shipped without the
// confirmation the server requires, and always failed.)
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "../..");
const modules = import.meta.glob("../../convex/*.ts");

/** The index of the bracket that closes the one at `at`, strings skipped. */
function closing(s: string, at: number): number {
  const open = s[at]!;
  const close = { "(": ")", "[": "]", "{": "}" }[open]!;
  let depth = 0;
  let quoted = false;
  for (let i = at; i < s.length; i++) {
    if (s[i] === '"' && s[i - 1] !== "\\") quoted = !quoted;
    if (quoted) continue;
    if (s[i] === open) depth++;
    else if (s[i] === close && --depth === 0) return i;
  }
  return s.length;
}

/** The names at the top level of a Swift dictionary literal. */
function keysOf(literal: string): string[] {
  const keys: string[] = [];
  for (const m of literal.matchAll(/"(\w+)"\s*:/g)) {
    const before = literal.slice(0, m.index).replace(/"[^"]*"/g, "");
    if ((before.match(/[([]/g)?.length ?? 0) === (before.match(/[)\]]/g)?.length ?? 0)) keys.push(m[1]!);
  }
  return keys;
}

interface Call { fn: string; keys: string[]; merged: boolean; where: string }
function nativeCalls(): Call[] {
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "apps/native-kit/Sources", "apps/mac/Folevi"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter((f) => f.endsWith(".swift"));
  return files.flatMap((file) => {
    const s = readFileSync(join(ROOT, file), "utf8");
    return [...s.matchAll(/(?:mutate|convex)\("([a-zA-Z]+\.[a-zA-Z]+)"/g)].map((m) => {
      const call = s.slice(m.index + m[0].length, closing(s, s.indexOf("(", m.index)));
      const at = call.indexOf("[");
      return { fn: m[1]!, keys: at < 0 ? [] : keysOf(call.slice(at + 1, closing(call, at))), merged: call.includes("merging"), where: `${file}:${s.slice(0, m.index).split("\n").length}` };
    });
  });
}

describe("the native apps' calls to Convex", () => {
  it("name functions Settings may call, with every argument they require and none they don't know", async () => {
    const allowlist = readFileSync(join(ROOT, "apps/web/src/lib/engine/viewsSettings.ts"), "utf8");
    const calls = nativeCalls();
    expect(calls.length).toBeGreaterThan(20);
    const problems: string[] = [];
    for (const c of calls) {
      const [module, name] = c.fn.split(".") as [string, string];
      if (!allowlist.includes(`"${c.fn}": api.${c.fn}`)) problems.push(`${c.where} ${c.fn} isn't in the allowlist`);
      const loaded = (await modules[`../../convex/${module}.ts`]?.()) as Record<string, { exportArgs(): string }> | undefined;
      const fn = loaded?.[name];
      if (!fn) {
        problems.push(`${c.where} ${c.fn} doesn't exist`);
        continue;
      }
      const args = (JSON.parse(fn.exportArgs()) as { value: Record<string, { optional: boolean }> }).value;
      const missing = Object.keys(args).filter((k) => !args[k]!.optional && !c.keys.includes(k));
      // `.merging(…)` adds arguments worked out elsewhere (a member's role).
      if (missing.length && !c.merged) problems.push(`${c.where} ${c.fn} leaves out ${missing.join(", ")}`);
      const unknown = c.keys.filter((k) => !(k in args));
      if (unknown.length) problems.push(`${c.where} ${c.fn} sends ${unknown.join(", ")}, which it doesn't take`);
    }
    expect(problems).toEqual([]);
  }, 60_000);
});
