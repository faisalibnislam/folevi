import { afterEach, describe, expect, it } from "vitest";
import { isSecretPath, scrubBreadcrumb, scrubEvent, stripQuery } from "@/lib/diagnostics/scrub";
import { crashReportsEnabled, setCrashReportsEnabled } from "@/lib/diagnostics/consent";

describe("crash report scrubbing", () => {
  it("drops query strings and fragments", () => {
    expect(stripQuery("https://app.folevi.com/notes/abc?q=secret#x")).toBe("https://app.folevi.com/notes/abc");
    expect(stripQuery("/search#draft")).toBe("/search");
    expect(stripQuery("/plain")).toBe("/plain");
  });

  it("drops console and typing breadcrumbs, and clicked element names", () => {
    expect(scrubBreadcrumb({ category: "console", message: "note body: my diary" })).toBeNull();
    expect(scrubBreadcrumb({ category: "ui.input", message: "input" })).toBeNull();
    expect(scrubBreadcrumb({ category: "ui.click", message: 'div[title="My secret plan"]' })).toEqual({ category: "ui.click" });
  });

  it("keeps request shape but not queries or bodies in fetch breadcrumbs", () => {
    const crumb = scrubBreadcrumb({ category: "fetch", data: { url: "/api/search?q=private", method: "POST", status_code: 200, request_body: "x" } });
    expect(crumb).toEqual({ category: "fetch", data: { url: "/api/search", method: "POST", status_code: 200 } });
  });

  it("strips request bodies, cookies, extras and personal details from events", () => {
    const event = scrubEvent({
      request: { url: "https://app.folevi.com/d/1?share=tok", data: "note text", cookies: "a=b", query_string: "q=1", headers: { "User-Agent": "UA", Cookie: "a=b" } },
      extra: { note: "text" },
      user: { id: "u1", email: "a@b.c", ip_address: "1.2.3.4" },
      breadcrumbs: [{ category: "console", message: "x" }, { category: "navigation", data: { from: "/a?x=1", to: "/b#y" } }],
      transaction: "/search?q=hello",
      spans: [{ description: "GET /api/x?q=1", data: { "http.query": "q=1", url: "https://x.test/a?b=1" } }],
    });
    expect(event.request).toEqual({ url: "https://app.folevi.com/d/1", headers: { "User-Agent": "UA" } });
    expect(event.extra).toBeUndefined();
    expect(event.user).toEqual({ id: "u1" });
    expect(event.breadcrumbs).toEqual([{ category: "navigation", data: { from: "/a", to: "/b" } }]);
    expect(event.transaction).toBe("/search");
    expect(event.spans).toEqual([{ description: "GET /api/x", data: { url: "https://x.test/a" } }]);
  });
});

describe("addresses that are keys", () => {
  const links = ["/s/TOKEN", "/invite/TOKEN", "/share-invite/TOKEN", "/join/TOKEN", "/vault-link/TOKEN", "/api/calendar/TOKEN"];
  it.each(links)("%s goes nowhere", (path) => {
    expect(isSecretPath(path)).toBe(true);
    const url = `https://app.folevi.com${path}#k=KEY`;
    const event = scrubEvent({
      request: { url },
      transaction: path,
      message: `Failed at ${url}`,
      breadcrumbs: [{ category: "navigation", data: { from: path, to: url } }],
      exception: { values: [{ value: `No “My diary” at ${url}`, stacktrace: { frames: [{ filename: url, abs_path: url }] } }] },
      contexts: { trace: { data: { "url.full": url, "url.path": path, "url.fragment": "k=KEY" } } },
      spans: [{ description: `GET ${path}`, data: { "url.full": url, "http.url": url, "http.target": path } }],
    });
    expect(JSON.stringify(event)).not.toMatch(/TOKEN|KEY|diary/);
  });
  it("leaves ordinary addresses alone", () => {
    expect(isSecretPath("/d/01ABC")).toBe(false);
    expect(isSecretPath("/settings/security")).toBe(false);
    expect(stripQuery("/d/01ABC?x=1")).toBe("/d/01ABC");
  });
});

describe("the crash reports switch", () => {
  afterEach(() => localStorage.clear());
  it("is on by default and remembers off", () => {
    expect(crashReportsEnabled()).toBe(true);
    setCrashReportsEnabled(false);
    expect(crashReportsEnabled()).toBe(false);
    setCrashReportsEnabled(true);
    expect(crashReportsEnabled()).toBe(true);
  });
});
