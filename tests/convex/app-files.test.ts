// Files connected apps add to notes: from a public link (Folevi's own copy, never from a private address) and as the
// file itself (a one-time address, finished only by the app that asked for it).
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { ALL_SCOPES, call, connect, linesOf, note, textOfNote } from "./appHelpers";
import { person, setup, type T } from "./helpers";

/** A 1 by 1 PNG. */
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));

/** A small web: names and their addresses, and what each link answers. */
function web(pages: Record<string, () => Response>, dns: Record<string, string> = {}) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (url.hostname === "dns.google") {
      const name = url.searchParams.get("name")!;
      const data = url.searchParams.get("type") === "A" ? (dns[name] ?? "93.184.216.34") : null;
      return new Response(JSON.stringify({ Status: 0, Answer: data ? [{ type: 1, data }] : [] }));
    }
    asked.push(url.href);
    expect(init?.credentials).toBe("omit");
    const page = pages[url.href];
    return page ? page() : new Response("no", { status: 404 });
  });
  return asked;
}
afterEach(() => vi.unstubAllGlobals());

async function start(email: string) {
  const t = setup();
  const a = await person(t, email);
  return { t, a, bearer: await connect(t, a, { scopes: ALL_SCOPES }), id: await note(a, "Trip", ["one", "two"]) };
}
const png = () => new Response(PNG, { headers: { "content-type": "image/png" } });
const files = async (t: T) => await t.run(async (ctx) => await ctx.db.query("files").collect());

describe("add_file", () => {
  test("a picture from a link becomes Folevi's own file: at the end, after a line, or as the cover", async () => {
    const { t, bearer, id } = await start("files-link@example.com");
    web({ "https://pics.example.com/cat.png?w=9": png, "https://short.example.com/c": () => new Response(null, { status: 302, headers: { location: "https://pics.example.com/cat.png?w=9" } }) });
    const r = await call(t, bearer, "add_file", { noteId: id, url: "https://short.example.com/c", alt: "A cat" });
    expect(r.isError, r.text).toBe(false);
    const file = (r.data as { file: { fileId: string; name: string } }).file;
    expect(file.name).toBe("cat.png");
    expect((await textOfNote(t, bearer, id)).markdown).toBe(`one\n\ntwo\n\n![A cat](folevi-file:${file.fileId})`);
    const [first] = await linesOf(t, bearer, id);
    await call(t, bearer, "add_file", { noteId: id, url: "https://pics.example.com/cat.png?w=9", afterLineId: first![0], filename: "second.png" });
    expect((await linesOf(t, bearer, id)).map((l) => l[1].slice(0, 5))).toEqual(["one", "![](f", "two", "![A c"]);
    expect((await call(t, bearer, "add_file", { noteId: id, url: "https://pics.example.com/cat.png?w=9", asCover: true })).data).toMatchObject({ cover: true });
    const rows = await files(t);
    expect(rows.map((f) => [f.filename, f.mimeType, f.kind, f.status])).toEqual([["cat.png", "image/png", "image", "ready"], ["second.png", "image/png", "image", "ready"], ["cat.png", "image/png", "image", "ready"]]);
    // The app's activity names the site, never the address.
    const events = await t.run(async (ctx) => await ctx.db.query("mcpEvents").collect());
    expect(JSON.stringify(events)).toContain("pics.example.com");
    expect(JSON.stringify(events)).not.toContain("w=9");
    // A rewrite that keeps the line keeps the picture.
    const { version, markdown } = await textOfNote(t, bearer, id);
    expect((await call(t, bearer, "rewrite_note", { noteId: id, version, markdown: markdown.replace("two", "two more") })).data).toMatchObject({ changed: 1, removed: 0 });
  });

  test("never from a private address, straight or through a redirect, and only https", async () => {
    const { t, bearer, id } = await start("files-private@example.com");
    const asked = web({ "https://evil.example.com/r": () => new Response(null, { status: 302, headers: { location: "https://inside.example.com/secret" } }), "https://plain.example.com/r": () => new Response(null, { status: 302, headers: { location: "http://pics.example.com/cat.png" } }) }, { "inside.example.com": "10.0.0.5" });
    for (const url of ["http://pics.example.com/cat.png", "https://127.0.0.1/x", "https://169.254.169.254/latest/meta-data", "https://localhost/x", "https://inside.example.com/secret", "https://evil.example.com/r", "https://plain.example.com/r", "file:///etc/passwd"]) {
      const r = await call(t, bearer, "add_file", { noteId: id, url });
      expect(r.isError, url).toBe(true);
    }
    expect(asked).toEqual(["https://evil.example.com/r", "https://plain.example.com/r"]);
    expect(await files(t)).toEqual([]);
    expect((await textOfNote(t, bearer, id)).markdown).toBe("one\n\ntwo");
  });

  test("too large, empty, endless redirects and errors are said plainly", async () => {
    const { t, bearer, id } = await start("files-bad@example.com");
    const pages: Record<string, () => Response> = {
      "https://x.example.com/big": () => new Response("x", { headers: { "content-length": String(900 * 1024 * 1024) } }),
      "https://x.example.com/empty": () => new Response(new Uint8Array()),
      "https://x.example.com/loop": () => new Response(null, { status: 301, headers: { location: "https://x.example.com/loop" } }),
      "https://x.example.com/fake.png": () => new Response("not a picture", { headers: { "content-type": "image/png" } }),
    };
    web({ "https://x.example.com/page": () => new Response("<html></html>", { headers: { "content-type": "text/html; charset=utf-8" } }) });
    expect((await call(t, bearer, "add_file", { noteId: id, url: "https://x.example.com/page" })).text).toMatch(/is a web page/);
    web(pages);
    const say = async (path: string) => (await call(t, bearer, "add_file", { noteId: id, url: `https://x.example.com/${path}` })).text;
    expect(await say("big")).toMatch(/too large/);
    expect(await say("empty")).toMatch(/nothing in it/);
    expect(await say("loop")).toMatch(/redirects too many times/);
    expect(await say("missing")).toMatch(/error \(404\)/);
    expect(await say("fake.png")).toMatch(/PNG, JPEG, GIF or WebP/);
    expect(await files(t)).toEqual([]);
  });

  test("with review on, the picture waits in Changes", async () => {
    const { t, a, bearer, id } = await start("files-review@example.com");
    web({ "https://pics.example.com/cat.png": png });
    await a.as.mutation(api.users.updateProfile, { reviewAppEdits: true });
    const r = await call(t, bearer, "add_file", { noteId: id, url: "https://pics.example.com/cat.png" });
    expect(r.data).toMatchObject({ proposed: true });
    expect((await textOfNote(t, bearer, id)).markdown).toBe("one\n\ntwo");
    await a.as.mutation(api.proposals.accept, { proposalId: r.data!.proposalId as string });
    expect((await textOfNote(t, bearer, id)).markdown).toContain("folevi-file:");
  });
});

describe("uploads", () => {
  const sent = async (t: T, bytes: Uint8Array) => await t.run(async (ctx) => (await ctx.storage.store(new Blob([bytes as Uint8Array<ArrayBuffer>]))) as string);

  test("start, send, finish; a finished one can't be finished again", async () => {
    const { t, bearer, id } = await start("upload@example.com");
    const begun = (await call(t, bearer, "start_upload", { noteId: id, filename: "report.pdf", size: 9, mimeType: "application/pdf" })).data as { uploadId: string; uploadUrl: string };
    expect(begun.uploadUrl).toMatch(/^https?:/);
    const storageId = await sent(t, new TextEncoder().encode("%PDF-1.7\n"));
    const done = await call(t, bearer, "finish_upload", { noteId: id, uploadId: begun.uploadId, storageId });
    expect(done.isError, done.text).toBe(false);
    expect((await textOfNote(t, bearer, id)).markdown).toMatch(/\[report\.pdf\]\(folevi-file:\w+\)$/);
    expect((await call(t, bearer, "finish_upload", { noteId: id, uploadId: begun.uploadId, storageId })).text).toMatch(/isn't open anymore/);
    // The address is a key: it isn't kept.
    expect(JSON.stringify(await t.run(async (ctx) => await ctx.db.query("mcpEvents").collect()))).not.toContain(begun.uploadUrl);
  });

  test("another app, another person, a wrong size or a made-up id can't finish it", async () => {
    const { t, bearer, id } = await start("upload-other@example.com");
    const begun = (await call(t, bearer, "start_upload", { noteId: id, filename: "a.png", size: PNG.length, mimeType: "image/png" })).data as { uploadId: string };
    const storageId = await sent(t, PNG);
    await t.run(async (ctx) => await ctx.db.patch(begun.uploadId as Id<"uploadIntents">, { app: "mcp:someone-else" }));
    expect((await call(t, bearer, "finish_upload", { noteId: id, uploadId: begun.uploadId, storageId })).text).toMatch(/isn't open anymore/);
    await t.run(async (ctx) => await ctx.db.patch(begun.uploadId as Id<"uploadIntents">, { app: "mcp:claude-test-client" }));
    expect((await call(t, bearer, "finish_upload", { noteId: id, uploadId: begun.uploadId, storageId: "nope" })).text).toMatch(/isn't one the upload address gave/);
    const wrong = await sent(t, new Uint8Array([1, 2, 3]));
    expect((await call(t, bearer, "finish_upload", { noteId: id, uploadId: begun.uploadId, storageId: wrong })).text).toMatch(/size didn't match/);
    expect((await call(t, bearer, "finish_upload", { noteId: id, uploadId: begun.uploadId, storageId, sha256: "0".repeat(64) })).text).toMatch(/damaged/);
    expect(await files(t)).toEqual([]);
  });

  test("a file another note holds can't be taken by naming its bytes", async () => {
    const { t, bearer, id } = await start("upload-steal@example.com");
    web({ "https://pics.example.com/cat.png": png });
    await call(t, bearer, "add_file", { noteId: id, url: "https://pics.example.com/cat.png" });
    const held = (await files(t))[0]!.storageId as string;
    const begun = (await call(t, bearer, "start_upload", { noteId: id, filename: "a.png", size: PNG.length, mimeType: "image/png" })).data as { uploadId: string };
    expect((await call(t, bearer, "finish_upload", { noteId: id, uploadId: begun.uploadId, storageId: held })).isError).toBe(true);
    expect(await files(t)).toHaveLength(1);
    expect(await t.run(async (ctx) => (await ctx.storage.get(held as Id<"_storage">)) !== null)).toBe(true);
  });
});
