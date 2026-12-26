// Only the web, Mac and iPhone and iPad apps are offered (owner, 2026-12-24). This renders every public page, with its
// metadata and structured data, and fails when one offers a download of a paused product (Android, Windows, Linux or
// Folevi Server), or names one without saying it's coming soon.
import { globSync } from "node:fs";
import { join } from "node:path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { BLOG_POSTS } from "@/components/marketing/content/blog";
import { COMPETITORS } from "@/components/marketing/content/compare";
import { DOC_ARTICLES } from "@/components/marketing/content/docs";
import { FEATURES } from "@/components/marketing/content/features";
import { GALLERY_TEMPLATES } from "@/components/marketing/content/templates";

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  usePathname: () => "/",
  useRouter: () => ({ push: () => undefined, replace: () => undefined, prefetch: () => undefined }),
}));

const ROOT = join(__dirname, "../src/app/(marketing)");
const SLUGS: Record<string, string[]> = {
  "blog/[slug]/page.tsx": BLOG_POSTS.map((x) => x.slug),
  "compare/[slug]/page.tsx": COMPETITORS.map((x) => x.slug),
  "features/[slug]/page.tsx": FEATURES.map((x) => x.slug),
  "help-center/[slug]/page.tsx": DOC_ARTICLES.map((x) => x.slug),
  "template-gallery/[key]/page.tsx": GALLERY_TEMPLATES.map((x) => x.key),
};
// The changelog is history: it may name past releases for the paused apps, but still links to none of them.
const HISTORY = "changelog/page.tsx";

type Props = { params: Promise<{ slug?: string; key?: string }>; searchParams: Promise<object>; children: null };
type PageModule = { default: (props: Props) => ReactElement | Promise<ReactElement>; metadata?: unknown; generateMetadata?: (props: Props) => unknown };

const PAUSED_DOWNLOAD =
  /\/download\/(android|windows|linux|server)\b|play\.google\.com|snapcraft\.io|flathub\.org|apps\.microsoft\.com|\.(apk|exe|msi|msix|deb|rpm|spk|appimage|flatpak|snap)(?=["'?#\s\\]|$)/i;
/** Text that presents a paused product by name. Without "coming soon" (or "not yet") close by, it reads as available. */
const PAUSED_NAME = /Folevi Server|Folevi for (?:Android|Windows|Linux)|(?:Android|Windows|Linux) app\b|your own server|host (?:Folevi|it) yourself/gi;
const NOT_YET = /coming soon|not yet|isn[’']t available|There[’']s no \w+ download/i;

function visibleText(html: string): string {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]*?\b(?:aria-label|alt|title)="([^"]*)"[^>]*>/g, " $1 ")
    .replace(/<\/?(?:span|a|strong|em|mark|code)\b[^>]*>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
}

function unlabeled(text: string): string[] {
  return [...text.matchAll(PAUSED_NAME)].map((m) => text.slice(Math.max(0, m.index - 200), m.index + m[0].length + 200)).filter((around) => !NOT_YET.test(around));
}

function structuredData(html: string): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== "object") return;
    found.push(value as Record<string, unknown>);
    Object.values(value).forEach(walk);
  };
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) walk(JSON.parse(m[1]!));
  return found;
}

const pages: { name: string; html: string; meta: string }[] = [];

beforeAll(async () => {
  vi.stubGlobal("fetch", async () => new Response("null", { status: 404 }));
  const files = globSync("**/{page,layout,not-found}.tsx", { cwd: ROOT });
  for (const file of files.sort()) {
    const page = (await import(join(ROOT, file))) as PageModule;
    if (file.includes("[") && !SLUGS[file]) throw new Error(`Add ${file} to SLUGS`);
    for (const slug of SLUGS[file] ?? [undefined]) {
      const props: Props = { params: Promise.resolve({ slug, key: slug }), searchParams: Promise.resolve({}), children: null };
      const html = renderToStaticMarkup(await page.default(props));
      const meta = JSON.stringify((page.generateMetadata ? await page.generateMetadata(props) : page.metadata) ?? {});
      pages.push({ name: slug ? file.replace(/\[\w+\]/, slug) : file, html, meta });
    }
  }
  vi.unstubAllGlobals();
}, 60_000);

describe("public pages offer only the web, Mac, iPhone and iPad", () => {
  test("every public page is checked, the footer and header with them", () => {
    const names = pages.map((p) => p.name);
    for (const name of ["page.tsx", "layout.tsx", "downloads/page.tsx", "apps/page.tsx", "pricing/page.tsx", "terms/page.tsx", "help-center/page.tsx", HISTORY]) expect(names).toContain(name);
    expect(names.length).toBeGreaterThan(80);
  });

  test("no page links to, or names a file of, a paused product", () => {
    // The downloads page lists the kinds of Linux package under "Coming soon"; a file or link is what counts.
    const hits = pages.flatMap((p) => {
      const targets = [...p.html.matchAll(/\b(?:href|src|content)="([^"]*)"/g)].map((m) => m[1]!);
      const ld = structuredData(p.html).flatMap((node) => Object.values(node).filter((v): v is string => typeof v === "string" && /^https?:/.test(v)));
      return [...targets, ...ld, p.meta].filter((t) => PAUSED_DOWNLOAD.test(t)).map((t) => `${p.name}: ${t.slice(0, 160)}`);
    });
    expect(hits).toEqual([]);
  });

  test("structured data names no paused platform as one Folevi runs on", () => {
    const apps = pages.flatMap((p) => structuredData(p.html).filter((n) => n.operatingSystem !== undefined && n.name === "Folevi").map((n) => ({ page: p.name, os: String(n.operatingSystem) })));
    expect(apps.length).toBeGreaterThan(0);
    expect(apps.filter((a) => /android|windows|linux/i.test(a.os))).toEqual([]);
  });

  test("a page that names a paused product says it's coming soon", () => {
    const hits = pages
      .filter((p) => p.name !== HISTORY)
      .flatMap((p) => [visibleText(p.html), p.meta, ...structuredData(p.html).flatMap((n) => (typeof n.text === "string" ? [n.text] : []))].flatMap(unlabeled).map((around) => `${p.name}: ${around}`));
    expect(hits).toEqual([]);
  });

  test("the terms list no paused app", () => {
    const terms = pages.find((p) => p.name === "terms/page.tsx")!;
    expect(visibleText(terms.html)).not.toMatch(/\b(Windows|Linux|Android)\b/);
  });
});
