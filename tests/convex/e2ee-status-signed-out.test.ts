// The e2ee status query answers null for a caller with no identity (FOLEVI-CONVEX-1 in Sentry): the web app
// watches it from the first page load, before the sign-in token reaches Convex. A signed-in person still gets
// their status.
import { expect, test } from "vitest";
import { api } from "../../convex/_generated/api";
import { person, setup } from "./helpers";

test("e2ee status is null when nobody is signed in, and the status when someone is", async () => {
  const t = setup();
  expect(await t.query(api.e2ee.keys.status, {})).toBeNull();
  const p = await person(t, "status-signed-out@example.com");
  const s = await p.as.query(api.e2ee.keys.status, {});
  expect(s).toMatchObject({ setUp: false });
});

test("listWraps and spaces.mine are empty when nobody is signed in", async () => {
  const t = setup();
  expect(await t.query(api.e2ee.keys.listWraps, {})).toEqual([]);
  expect(await t.query(api.e2ee.spaces.mine, {})).toEqual([]);
});
