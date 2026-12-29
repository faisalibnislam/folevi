// Which pages the app may show inside its own frames, as the browser sees it: the proxy's policy and next.config's
// headers. Chrome's floating note (lib/app/float.ts) and the sync page (components/places/PlaceRunners.tsx) are frames
// of Folevi's own pages; everything else refuses to be framed. No other site may frame any of them.
import { beforeAll, describe, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import { floatPath } from "@/lib/app/float";

const APP = "https://app.folevi.com";
const FLOAT = `${floatPath("01ARZ3NDEKTSV4RRFFQ69G5FAV")}?pip=1`;

let proxy: typeof import("@/proxy").proxy;
let rules: { source: string; headers: { key: string; value: string }[] }[];

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", APP);
  vi.stubEnv("NEXT_PUBLIC_MARKETING_URL", "https://folevi.com");
  vi.resetModules();
  ({ proxy } = await import("@/proxy"));
  rules = (await (await import("../next.config")).default.headers!()) as typeof rules;
  vi.unstubAllEnvs();
});

const ancestors = (policy: string | null | undefined) => policy?.split("; ").find((d) => d.startsWith("frame-ancestors"));
async function proxyAncestors(path: string) {
  const res = await proxy(new NextRequest(APP + path, { headers: { host: "app.folevi.com" } }));
  return ancestors(res.headers.get("content-security-policy"));
}
const configHeader = (source: string, key: string) => rules.find((r) => r.source === source)?.headers.find((h) => h.key === key)?.value;

describe("pages the app frames itself", () => {
  test.each([FLOAT, "/place-sync"])("%s may be framed by Folevi, and by nobody else", async (path) => {
    expect(await proxyAncestors(path)).toBe("frame-ancestors 'self'");
  });

  test.each(["/float/:id", "/place-sync"])("next.config's headers for %s agree", (source) => {
    expect(configHeader(source, "X-Frame-Options")).toBe("SAMEORIGIN");
    expect(ancestors(configHeader(source, "Content-Security-Policy"))).toBe("frame-ancestors 'self'");
  });

  test.each(["/documents", "/d/01ARZ3NDEKTSV4RRFFQ69G5FAV", "/settings", "/signin", "/oauth/consent", "/float", "/floating/x"])("%s refuses to be framed", async (path) => {
    expect(await proxyAncestors(path) ?? "frame-ancestors 'none'").toBe("frame-ancestors 'none'");
  });

  test("the site-wide headers still refuse frames", () => {
    expect(configHeader("/:path*", "X-Frame-Options")).toBe("DENY");
    expect(ancestors(configHeader("/:path*", "Content-Security-Policy"))).toBe("frame-ancestors 'none'");
  });
});
