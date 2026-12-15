// Folevi Server is paused (owner, 2026-12-15): /server says it's coming soon, links to no package and is out of
// search results and the sitemap; the site's other pages no longer offer it or call it Early Beta.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import ServerPage, { metadata } from "@/app/(marketing)/server/page";
import { MARKETING_ROUTES, SERVER_COMING_SOON_NOTE } from "@/components/marketing/site";
import { FEATURES } from "@/components/marketing/content/features";
import { HELP_SECTIONS } from "@/components/marketing/help/sections";

const read = (path: string) => readFileSync(join(__dirname, "..", "src", path), "utf8");

describe("Folevi Server is paused on the website", () => {
  test("/server is a Coming soon page with no downloads, kept out of search results", () => {
    const html = renderToStaticMarkup(<ServerPage />);
    expect(html).toContain("Coming soon");
    expect(html).toMatch(/Folevi Server is .*coming soon/);
    expect(html).not.toContain("/download/server/");
    expect(html).not.toContain("Early Beta");
    expect(JSON.stringify(metadata.robots)).toContain('"index":false');
  });

  test("/server is out of the sitemap", () => {
    expect(MARKETING_ROUTES.map((r) => r.path as string)).not.toContain("/server");
  });

  test("the shared note says it plainly", () => {
    expect(SERVER_COMING_SOON_NOTE).toBe("Folevi Server is coming soon.");
  });

  test("no feature page or Help Center section offers it", () => {
    expect(FEATURES.some((f) => f.slug === "self-hosting")).toBe(false);
    expect(HELP_SECTIONS.some((s) => s.id === "server")).toBe(false);
  });

  test.each([
    "app/(marketing)/apps/page.tsx",
    "app/(marketing)/downloads/page.tsx",
    "app/(marketing)/pricing/page.tsx",
    "app/(marketing)/security/page.tsx",
    "app/(marketing)/linux/page.tsx",
    "components/marketing/home/Highlights.tsx",
    "components/marketing/home/HomeFaq.tsx",
    "components/marketing/home/YourFiles.tsx",
    "components/marketing/SiteFooter.tsx",
    "components/marketing/CompareChart.tsx",
    "components/marketing/content/compare.tsx",
  ])("%s doesn't offer Folevi Server as available", (path) => {
    const src = read(path);
    expect(src).not.toContain("Get Folevi Server");
    expect(src).not.toMatch(/Folevi Server[^"\n]{0,40}\(Early Beta\)|Folevi Server is free/);
  });
});
