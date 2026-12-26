// Connected apps going back to earlier versions of a note, and commenting on it.
import { describe, expect, test } from "vitest";
import { api } from "../../convex/_generated/api";
import { ALL_SCOPES, call, connect, linesOf, note, textOfNote } from "./appHelpers";
import { join, person, setup, teamWorkspace } from "./helpers";

async function start(email: string) {
  const t = setup();
  const a = await person(t, email);
  return { t, a, bearer: await connect(t, a, { scopes: ALL_SCOPES }), id: await note(a, "Trip", ["one", "two"]) };
}
type Version = { versionId: string; why: string };

describe("versions", () => {
  test("an app can undo its own mistake, and undo the undo", async () => {
    const { t, a, bearer, id } = await start("versions@example.com");
    const { version } = await textOfNote(t, bearer, id);
    await call(t, bearer, "rewrite_note", { noteId: id, version, markdown: "all gone" });
    const versions = ((await call(t, bearer, "list_versions", { noteId: id })).data as { versions: Version[] }).versions;
    expect(versions[0]).toMatchObject({ why: "before a connected app changed it" });
    const old = await call(t, bearer, "get_version", { noteId: id, versionId: versions[0]!.versionId });
    expect((old.data as { markdown: string }).markdown).toContain("one\n\ntwo");
    const back = await call(t, bearer, "restore_version", { noteId: id, versionId: versions[0]!.versionId });
    expect(back.isError, back.text).toBe(false);
    expect((await textOfNote(t, bearer, id)).markdown).toBe("one\n\ntwo");
    await call(t, bearer, "restore_version", { noteId: id, versionId: back.data!.undoVersionId });
    expect((await textOfNote(t, bearer, id)).markdown).toBe("all gone");
    // What it changed is marked as the app's.
    const vias = await t.run(async (ctx) => (await ctx.db.query("blocks").collect()).filter((b) => b.deletedAt === undefined && JSON.stringify(b.text).includes("all gone")).map((b) => b.updatedVia));
    expect(vias).toEqual(["app"]);
    void a;
  });

  test("another note's version isn't this one's; with review on, going back waits", async () => {
    const { t, a, bearer, id } = await start("versions-review@example.com");
    const other = await note(a, "Other", ["x"]);
    for (const n of [id, other]) await call(t, bearer, "append_to_note", { noteId: n, markdown: "more" });
    const of = async (noteId: string) => ((await call(t, bearer, "list_versions", { noteId })).data as { versions: Version[] }).versions[0]!.versionId;
    expect((await call(t, bearer, "restore_version", { noteId: id, versionId: await of(other) })).text).toMatch(/no version with that id/);
    expect((await call(t, bearer, "get_version", { noteId: id, versionId: await of(other) })).isError).toBe(true);
    await a.as.mutation(api.users.updateProfile, { reviewAppEdits: true });
    const waits = await call(t, bearer, "restore_version", { noteId: id, versionId: await of(id) });
    expect(waits.data).toMatchObject({ proposed: true });
    expect((await a.as.query(api.proposals.list, { now: Date.now() }))[0]).toMatchObject({ kind: "restore", summary: expect.stringMatching(/^Go back to the version from /) });
    expect((await textOfNote(t, bearer, id)).markdown).toContain("more");
    await a.as.mutation(api.proposals.accept, { proposalId: waits.data!.proposalId as string });
    expect((await textOfNote(t, bearer, id)).markdown).toBe("one\n\ntwo");
  });

  test("someone who can only read a note can't read what was taken out of it", async () => {
    const t = setup();
    const owner = await person(t, "versions-owner@example.com");
    const viewer = await person(t, "versions-viewer@example.com");
    const ws = await teamWorkspace(owner);
    await join(t, owner, viewer, "versions-viewer@example.com", ws.workspaceId, "viewer");
    const id = await note(owner, "Plan", ["one"], ws.scope);
    const bearer = await connect(t, viewer, { scopes: ALL_SCOPES, workspaceIds: [ws.workspaceId] });
    expect((await call(t, bearer, "get_note", { noteId: id })).isError).toBe(false);
    expect((await call(t, bearer, "list_versions", { noteId: id })).text).toMatch(/only read/);
    expect((await call(t, bearer, "add_comment", { noteId: id, text: "hi" })).text).toMatch(/can't comment/);
  });
});

describe("comments", () => {
  test("on the note, on a line, as a reply; resolved; marked with the app's name", async () => {
    const { t, a, bearer, id } = await start("comments@example.com");
    const [line] = await linesOf(t, bearer, id);
    const first = (await call(t, bearer, "add_comment", { noteId: id, lineId: line![0], text: "Is this **right**?" })).data as { threadId: string };
    await call(t, bearer, "add_comment", { noteId: id, threadId: first.threadId, text: "Yes." });
    await call(t, bearer, "add_comment", { noteId: id, text: "Whole note" });
    const list = async (args = {}) => ((await call(t, bearer, "list_comments", { noteId: id, ...args })).data as { threads: { threadId: string; lineId?: string; resolved: boolean; comments: { via: string; text: string }[] }[] }).threads;
    const threads = await list();
    expect(threads).toHaveLength(2);
    const mine = threads.find((x) => x.threadId === first.threadId)!;
    expect(mine).toMatchObject({ lineId: line![0], resolved: false });
    expect(mine.comments.map((c) => c.via)).toEqual(["Claude", "Claude"]);
    expect(mine.comments[0]!.text).toContain("Is this right?");
    const seen = await a.as.query(api.comments.threads, { documentId: id });
    expect(seen.threads.flatMap((x) => x.comments.map((c) => c.via))).toEqual(["Claude", "Claude", "Claude"]);
    await call(t, bearer, "resolve_comment", { noteId: id, threadId: first.threadId });
    expect(await list()).toHaveLength(1);
    expect(await list({ resolved: true })).toHaveLength(2);
    // A thread of another note, or an empty comment, isn't one.
    const other = await note(a, "Other", ["x"]);
    expect((await call(t, bearer, "add_comment", { noteId: other, threadId: first.threadId, text: "x" })).text).toMatch(/no comment thread/);
    expect((await call(t, bearer, "add_comment", { noteId: id, text: "  " })).text).toMatch(/can't be empty/);
  });
});
