// A new account's first page load watches these before users.bootstrap has created its profile. They used to
// throw "Finish setting up your account." (FOLEVI-CONVEX-5 in Sentry); now they answer empty until it exists.
import { expect, test } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import { setup, signedIn } from "./helpers";

test("signed in without a profile yet: the page-load queries answer empty, then for real once it's created", async () => {
  const t = setup();
  const { as } = await signedIn(t, "brand-new@example.com");
  expect(await as.query(api.workspaces.mine, {})).toEqual([]);
  expect(await as.query(api.e2ee.keys.status, {})).toBeNull();
  expect(await as.query(api.e2ee.keys.listWraps, {})).toEqual([]);
  expect(await as.query(api.e2ee.spaces.mine, {})).toEqual([]);
  expect(await as.query(internal.connect.me, {})).toBeNull();

  await as.mutation(api.users.bootstrap, { timeZone: "UTC", locale: "en" });
  expect(await as.query(api.e2ee.keys.status, {})).toMatchObject({ setUp: false });
  expect(await as.query(internal.connect.me, {})).toEqual(expect.any(String));
});

test("everything else is still refused: signed out, a dead session, a suspended account", async () => {
  const t = setup();
  await expect(t.query(api.workspaces.mine, {})).rejects.toThrow(/unauthenticated/);
  const gone = await signedIn(t, "gone@example.com", { sessionId: "nope" });
  await expect(gone.as.query(api.workspaces.mine, {})).rejects.toThrow();
  const { as } = await signedIn(t, "suspended@example.com");
  await as.mutation(api.users.bootstrap, { timeZone: "UTC", locale: "en" });
  await t.run(async (ctx) => {
    for (const p of await ctx.db.query("profiles").collect()) await ctx.db.patch(p._id, { status: "suspended" });
  });
  await expect(as.query(api.workspaces.mine, {})).rejects.toThrow(/suspended/);
});
