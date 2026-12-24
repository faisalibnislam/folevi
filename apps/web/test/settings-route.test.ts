// Every section Settings can show has an address: one that router.tsx doesn't know opens Account (or, in local mode,
// Library) instead, as Settings > About did until 2026-12-24.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parseRoute } from "@/lib/app/router";

const view = readFileSync("src/components/views/SettingsView.tsx", "utf8");
const sections = [...(/^type Section = (.+);$/m.exec(view)?.[1] ?? "").matchAll(/"([a-z-]+)"/g)].map((m) => m[1]!);

test("each settings section's address opens that section", () => {
  expect(sections.length).toBeGreaterThan(15);
  expect(sections).toContain("about");
  for (const section of sections) expect(parseRoute(`/settings/${section}`)).toEqual({ name: "settings", section });
});
