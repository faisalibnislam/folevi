// Crash reports through the real Sentry SDK (lib/diagnostics/client.ts), with a transport that keeps what would be
// sent: an SDK update once changed how traces leave, past the scrubber and the switch.
import * as Sentry from "@sentry/nextjs";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { setCrashReportsEnabled } from "@/lib/diagnostics/consent";
import { startCrashReports } from "@/lib/diagnostics/client";

// The browser SDK that @sentry/nextjs wraps (the test runner would pick its server build).
vi.mock("@sentry/nextjs", async () => {
  const { createRequire } = await import("node:module");
  const { realpathSync } = await import("node:fs");
  const own = createRequire(realpathSync("node_modules/@sentry/nextjs/package.json"));
  return { ...(own("@sentry/react") as object), captureRouterTransitionStart: () => {} };
});

const sent: string[] = [];

beforeAll(() => {
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://public@example.test/1");
  window.history.replaceState(null, "", "/s/TOKEN?q=SEARCH#k=KEY");
  startCrashReports({
    dsn: "https://public@example.test/1",
    tracesSampleRate: 1,
    transport: (options) =>
      Sentry.createTransport(options, async (request) => {
        sent.push(typeof request.body === "string" ? request.body : new TextDecoder().decode(request.body));
        return { statusCode: 200 };
      }),
  });
});
beforeEach(async () => {
  await Sentry.flush(1000);
  sent.length = 0;
});
afterEach(() => localStorage.clear());

const report = async () => {
  Sentry.startSpan({ name: "/s/TOKEN", op: "navigation", forceTransaction: true, attributes: { "url.full": window.location.href } }, () => {
    Sentry.startSpan({ name: "GET /s/TOKEN", op: "http.client", attributes: { "url.full": window.location.href } }, () => {});
  });
  Sentry.captureException(new Error(`Couldn't open “My diary” at ${window.location.href}`));
  await Sentry.flush(2000);
};

test("on: a trace and an error go out without the link's token, its key or the words", async () => {
  await report();
  const all = sent.join("\n");
  expect(all).toContain('"type":"transaction"');
  expect(all).toContain('"exception"');
  expect(all).not.toMatch(/TOKEN|KEY|SEARCH|diary/);
});

test("off: nothing goes out", async () => {
  setCrashReportsEnabled(false);
  await report();
  expect(sent).toEqual([]);
});
