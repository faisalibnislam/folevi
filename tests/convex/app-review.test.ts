// "Ask me before changes are made to existing notes": edits, rewrites and deletions by apps wait in Changes; names,
// folders and tags don't. Accepting makes the change as proposed, or says why it can't be made anymore.
import { describe, expect, test } from "vitest";
import { api } from "../../convex/_generated/api";
import { ALL_SCOPES, call, connect, linesOf, note, textOfNote } from "./appHelpers";
import { person, setup } from "./helpers";

async function start(email: string, lines = ["alpha", "beta", "gamma"]) {
  const t = setup();
  const a = await person(t, email);
  await a.as.mutation(api.users.updateProfile, { reviewAppEdits: true });
  const bearer = await connect(t, a, { scopes: ALL_SCOPES });
  const id = await note(a, "Plan", lines);
  const pending = async () => await a.as.query(api.proposals.list, { now: Date.now() });
  const status = async (changeId: string) => (await call(t, bearer, "get_change", { changeId })).data as { status: string; what: string };
  return { t, a, bearer, id, pending, status };
}

describe("waiting for the person", () => {
  test("an edit waits, shows what goes and what comes, and is made once accepted", async () => {
    const { t, a, bearer, id, pending, status } = await start("review-edit@example.com");
    const [, beta] = await linesOf(t, bearer, id);
    const r = await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "replace_text", find: "alpha", replace: "ALPHA" }, { action: "delete_line", lineId: beta![0] }, { action: "insert_lines", markdown: "top" }] });
    expect(r.data).toMatchObject({ proposed: true, status: "pending" });
    const proposalId = r.data!.proposalId as string;
    expect((await textOfNote(t, bearer, id)).markdown).toBe("alpha\n\nbeta\n\ngamma");
    const [p] = await pending();
    expect(p).toMatchObject({ kind: "edit", summary: "Change 1 line, add 1 line and remove 1 line", problem: null, title: "Plan" });
    expect(p!.before.map((b) => b.text[0])).toEqual([{ type: "text", text: "alpha" }, { type: "text", text: "beta" }]);
    expect(await status(proposalId)).toMatchObject({ status: "pending", what: "edit" });
    await a.as.mutation(api.proposals.accept, { proposalId });
    expect((await textOfNote(t, bearer, id)).markdown).toBe("top\n\nALPHA\n\ngamma");
    expect(await status(proposalId)).toMatchObject({ status: "accepted" });
    // Accepting twice changes nothing more.
    await a.as.mutation(api.proposals.accept, { proposalId });
    expect((await textOfNote(t, bearer, id)).markdown).toBe("top\n\nALPHA\n\ngamma");
  });

  test("a line changed meanwhile: it can't be accepted, and can still be rejected", async () => {
    const { t, a, bearer, id, status } = await start("review-stale@example.com");
    const first = (await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "replace_text", find: "alpha", replace: "one" }] })).data!.proposalId as string;
    const second = (await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "replace_text", find: "alpha", replace: "two" }] })).data!.proposalId as string;
    await a.as.mutation(api.proposals.accept, { proposalId: second });
    await expect(a.as.mutation(api.proposals.accept, { proposalId: first })).rejects.toThrow(/This note changed/);
    expect((await textOfNote(t, bearer, id)).markdown).toContain("two");
    await a.as.mutation(api.proposals.reject, { proposalId: first });
    expect(await status(first)).toMatchObject({ status: "rejected" });
  });

  test("a rewrite and both deletions wait; names, folders and tags don't", async () => {
    const { t, a, bearer, id, pending } = await start("review-kinds@example.com");
    const { version } = await textOfNote(t, bearer, id);
    expect((await call(t, bearer, "rewrite_note", { noteId: id, version, markdown: "new" })).data).toMatchObject({ proposed: true });
    const folder = (await call(t, bearer, "create_folder", { name: "Work" })).data!.folderId as string;
    expect((await call(t, bearer, "update_note", { noteId: id, title: "Renamed", folderId: folder, addTags: ["x"] })).data).not.toHaveProperty("proposed");
    expect((await call(t, bearer, "delete_folder", { folderId: folder })).data).toMatchObject({ proposed: true });
    const trash = await call(t, bearer, "delete_note", { noteId: id });
    expect(trash.data).toMatchObject({ proposed: true });
    const waiting = await pending();
    expect(waiting.map((p) => p.kind).sort()).toEqual(["edit", "folder_delete", "trash"]);
    expect(waiting.find((p) => p.kind === "folder_delete")).toMatchObject({ title: "Work", documentId: null, problem: null });
    for (const kind of ["folder_delete", "trash"] as const) await a.as.mutation(api.proposals.accept, { proposalId: waiting.find((p) => p.kind === kind)!.id });
    expect((await call(t, bearer, "get_note", { noteId: id })).isError).toBe(true);
    expect((await call(t, bearer, "restore_note", { noteId: id })).isError).toBe(false);
    expect((await textOfNote(t, bearer, id)).folder).toBeNull();
    // The rewrite of the note that was away can be made again now it's back.
    expect((await pending()).map((p) => p.problem)).toEqual([null]);
  });

  test("disconnecting the app: the person can still accept what it proposed; another app never sees it", async () => {
    const { t, a, bearer, id } = await start("review-gone@example.com");
    const proposalId = (await call(t, bearer, "edit_note", { noteId: id, edits: [{ action: "replace_text", find: "alpha", replace: "one" }] })).data!.proposalId as string;
    const other = await person(t, "review-other@example.com");
    const theirs = await connect(t, other, { scopes: ALL_SCOPES });
    expect((await call(t, theirs, "get_change", { changeId: proposalId })).isError).toBe(true);
    await expect(other.as.mutation(api.proposals.accept, { proposalId })).rejects.toThrow();
    const [grant] = await a.as.query(api.mcp.listGrants, {});
    await a.as.mutation(api.mcp.revokeGrant, { grantId: grant!.id });
    await a.as.mutation(api.proposals.accept, { proposalId });
    const again = await connect(t, a, { scopes: ALL_SCOPES });
    expect((await textOfNote(t, again, id)).markdown).toContain("one");
  });
});
