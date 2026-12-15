// Better Auth's rate limits kept by convex/betterAuth/rateLimit.ts: one mutation counts a request, so two at once
// can't both insert the same key (FOLEVI-CONVEX-2 in Sentry).
import { expect, test } from "vitest";
import { components } from "../../convex/_generated/api";
import { setup } from "./helpers";

test("consume counts requests in a window, refuses past max, and set/get round-trip", async () => {
  const t = setup();
  const consume = (key: string, max = 2) =>
    t.run((ctx) => ctx.runMutation(components.betterAuth.rateLimit.consume, { key, window: 60, max, pruneAfterSeconds: 3600 }));
  const [a, b] = await Promise.all([consume("ip|/sign-in/email"), consume("ip|/sign-in/email")]);
  expect(a).toEqual({ allowed: true, retryAfter: null });
  expect(b).toEqual({ allowed: true, retryAfter: null });
  const c = await consume("ip|/sign-in/email");
  expect(c.allowed).toBe(false);
  expect(c.retryAfter).toBeGreaterThan(0);
  expect(c.retryAfter).toBeLessThanOrEqual(60);
  expect(await consume("other|/sign-in/email")).toEqual({ allowed: true, retryAfter: null });

  await t.run((ctx) => ctx.runMutation(components.betterAuth.rateLimit.set, { key: "k", count: 3, lastRequest: 1000 }));
  await t.run((ctx) => ctx.runMutation(components.betterAuth.rateLimit.set, { key: "k", count: 4, lastRequest: 2000 }));
  expect(await t.run((ctx) => ctx.runQuery(components.betterAuth.rateLimit.get, { key: "k" }))).toEqual({ key: "k", count: 4, lastRequest: 2000 });
});

test("a window that has passed starts again", async () => {
  const t = setup();
  await t.run((ctx) => ctx.runMutation(components.betterAuth.rateLimit.set, { key: "old", count: 99, lastRequest: Date.now() - 120_000 }));
  const r = await t.run((ctx) => ctx.runMutation(components.betterAuth.rateLimit.consume, { key: "old", window: 60, max: 5, pruneAfterSeconds: 3600 }));
  expect(r).toEqual({ allowed: true, retryAfter: null });
  expect(await t.run((ctx) => ctx.runQuery(components.betterAuth.rateLimit.get, { key: "old" }))).toMatchObject({ count: 1 });
});
