// What connected apps and API tokens may do since "Edit" and "Share" exist: the ones made before gain nothing, "Only
// add new things" rules both out, and a request sent again counts as a repeat only for a while.
import { describe, expect, test, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import { TOOLS } from "../../convex/lib/mcp/tools";
import { DEVICE_SCOPES } from "../../convex/apiTokens";
import { ALL_SCOPES, call, connect, note, rpc, textOfNote } from "./appHelpers";
import { person, setup } from "./helpers";

const listed = async (t: Parameters<typeof rpc>[0], bearer: string) => ((await rpc(t, bearer, "tools/list")).body!.result!.tools as { name: string; annotations: { destructiveHint: boolean } }[]);
const EDIT = TOOLS.filter((x) => x.scope === "notes:edit").map((x) => x.name);

describe("permissions", () => {
  test("a connection made before has nothing new, and is refused it", async () => {
    const t = setup();
    const a = await person(t, "perm-old@example.com");
    const bearer = await connect(t, a, { scopes: ["notes:read", "notes:write", "tasks:read", "tasks:write"] });
    const names = (await listed(t, bearer)).map((x) => x.name);
    expect(EDIT.length).toBeGreaterThan(8);
    for (const name of EDIT) expect(names).not.toContain(name);
    const id = await note(a, "Plan", ["one"]);
    const refused = await call(t, bearer, "delete_note", { noteId: id });
    expect(refused.status).toBe(403);
    expect(refused.raw.headers.get("www-authenticate")).toContain('scope="notes:edit"');
    expect((await textOfNote(t, bearer, id)).markdown).toBe("one");
  });

  test("with Edit allowed the tools are there, and say which ones take something away", async () => {
    const t = setup();
    const a = await person(t, "perm-new@example.com");
    const tools = await listed(t, await connect(t, a, { scopes: ALL_SCOPES }));
    const destructive = tools.filter((x) => x.annotations.destructiveHint).map((x) => x.name);
    expect(destructive).toEqual(expect.arrayContaining(["edit_note", "rewrite_note", "delete_note", "delete_folder"]));
    expect(destructive).not.toContain("create_note");
  });

  test('"Only add new things", and an app that can\'t read, never get Edit or Share', async () => {
    const t = setup();
    const a = await person(t, "perm-add@example.com");
    for (const grant of [{ scopes: ALL_SCOPES, createOnly: true }, { scopes: ["notes:write", "notes:edit", "notes:share"] }]) {
      const bearer = await connect(t, a, grant);
      const names = (await listed(t, bearer)).map((x) => x.name);
      for (const name of EDIT) expect(names).not.toContain(name);
      expect((await call(t, bearer, "create_folder", { name: "x" })).status).toBe(403);
    }
  });

  test("a phone's own token can't edit or share", () => {
    expect(DEVICE_SCOPES).toEqual(["notes:read", "notes:write", "tasks:read", "tasks:write"]);
  });
});

describe("the same request again", () => {
  test("a retry gets the first answer; the same id and arguments much later are a new change", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const t = setup();
      const a = await person(t, "perm-repeat@example.com");
      const bearer = await connect(t, a, { scopes: ALL_SCOPES });
      const id = await note(a, "Log", ["start"]);
      const send = async () => {
        const res = await t.fetch("/mcp", {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${bearer}` },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "append_to_note", arguments: { noteId: id, markdown: "again" } } }),
        });
        return ((await res.json()) as { result: { structuredContent: { repeated?: boolean } } }).result.structuredContent;
      };
      expect((await send()).repeated).toBeUndefined();
      expect((await send()).repeated).toBe(true);
      expect((await textOfNote(t, bearer, id)).markdown).toBe("start\n\nagain");
      vi.setSystemTime(Date.now() + 11 * 60_000);
      expect((await send()).repeated).toBeUndefined();
      expect((await textOfNote(t, bearer, id)).markdown).toBe("start\n\nagain\n\nagain");
      // And that one's own retry is a repeat too.
      expect((await send()).repeated).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

test("tokens: shared pages only when asked for", async () => {
  const t = setup();
  const a = await person(t, "perm-token@example.com");
  await a.as.mutation(api.apiTokens.create, { name: "one", scopes: ALL_SCOPES, personal: true, workspaceIds: [], includeShared: true, expiresInDays: 30 });
  await a.as.mutation(api.apiTokens.create, { name: "two", scopes: ["notes:read"], personal: true, workspaceIds: [], expiresInDays: 30 });
  const rows = await t.run(async (ctx) => await ctx.db.query("apiTokens").collect());
  expect(rows.map((r) => [r.name, r.includeShared ?? false, r.scopes.length])).toEqual([["one", true, 6], ["two", false, 1]]);
});
