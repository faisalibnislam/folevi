// The published API description (apps/web/src/lib/api/openapi.json, served at /api/v1/openapi.json) says what the API
// does: its routes for connected-app tools are written from the routes and the tools' own schemas.
// After changing either: UPDATE_OPENAPI=1 pnpm vitest run --project convex tests/convex/openapi.test.ts
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { bodyOf, routeScopes, TOOL_ROUTES, type RouteName } from "../../convex/lib/restApi";
import { TOOL_BY_NAME } from "../../convex/lib/mcp/tools";

const FILE = resolve(__dirname, "../../apps/web/src/lib/api/openapi.json");
type Json = Record<string, unknown>;

/** Fields of each answer worth naming, and their types ("date" is an ISO 8601 time, "[]" a list). */
const ANSWERS: Record<keyof typeof TOOL_ROUTES, Record<string, string>> = {
  "notes.lines": { id: "string", title: "string", version: "string", lineCount: "integer", lines: "string" },
  "notes.edit": { noteId: "string", title: "string", changed: "integer", added: "integer", removed: "integer", version: "string", url: "string" },
  "notes.rewrite": { noteId: "string", title: "string", changed: "integer", added: "integer", removed: "integer", version: "string", url: "string" },
  "notes.update": { noteId: "string", title: "string", updated: "string[]", url: "string" },
  "notes.duplicate": { noteId: "string", title: "string", copyOf: "string", url: "string" },
  "notes.delete": { noteId: "string", title: "string", inTrash: "boolean", pagesInside: "integer", message: "string" },
  "notes.restore": { noteId: "string", title: "string", inTrash: "boolean", url: "string" },
  "folders.list": { data: "object[]" },
  "folders.create": { folderId: "string", name: "string", path: "string", parentFolderId: "string?", color: "string?", place: "string" },
  "folders.update": { folderId: "string", name: "string", path: "string", parentFolderId: "string?", color: "string?", place: "string" },
  "folders.delete": { folderId: "string", name: "string", deleted: "boolean", movedToDrafts: "string[]", movedUp: "string[]" },
  "tags.list": { data: "object[]" },
  "versions.list": { data: "object[]" },
  "versions.get": { noteId: "string", versionId: "string", title: "string", savedAt: "date", markdown: "string" },
  "versions.restore": { noteId: "string", title: "string", restored: "string", undoVersionId: "string", version: "string", url: "string" },
  "comments.list": { data: "object[]" },
  "comments.create": { noteId: "string", threadId: "string", commentId: "string", url: "string" },
  "comments.resolve": { noteId: "string", threadId: "string", resolved: "boolean" },
  "files.create": { noteId: "string", title: "string", file: "object", lineId: "string", url: "string" },
  "uploads.start": { uploadId: "string", uploadUrl: "string", method: "string", headers: "object", expiresInSeconds: "integer" },
  "uploads.finish": { noteId: "string", title: "string", file: "object", lineId: "string", url: "string" },
  "sharing.get": { noteId: "string", restricted: "boolean", canPublish: "boolean", canInvite: "boolean", links: "object[]", people: "object[]", invitations: "object[]" },
  "sharing.publish": {},
  "sharing.invite": {},
  "sharing.stop": { noteId: "string", stopped: "boolean" },
  "changes.get": { id: "string", status: "string", what: "string", noteId: "string" },
};
/** A route that is one use of a tool, in its own words. */
const WORDS: Partial<Record<keyof typeof TOOL_ROUTES, { summary: string; description: string }>> = {
  "notes.lines": { summary: "Read a note's lines", description: "A note as lines, each with its id in brackets and indented as it's nested, for editing by line. A long note says where to read on (`from`)." },
};
/** Routes whose change always waits: there's no answer that says it's done. */
const ALWAYS_WAITS = new Set(["sharing.publish", "sharing.invite"]);
const TAG: Record<string, string> = { notes: "Notes", folders: "Folders", tags: "Folders", versions: "Versions", comments: "Comments", files: "Files", uploads: "Files", sharing: "Sharing", changes: "Changes" };

const typeOf = (t: string): Json => (t === "date" ? { type: "string", format: "date-time" } : t.endsWith("[]") ? { type: "array", items: { type: t.slice(0, -2) } } : t.endsWith("?") ? { type: [t.slice(0, -1), "null"] } : { type: t });
/** Tool words that only make sense to an app's model, as an API says them. */
const said = (text: string) =>
  text
    .replace(/ If the answer has proposed: true.*$/, "")
    .replace(/get_note with lines: true/g, "GET /notes/{noteId}/lines")
    .replace(/\(see edit_note\)/g, "(see POST /notes/{noteId}/edit)")
    .replace(/\(restore_note\)/g, "(POST /notes/{noteId}/restore)")
    .replace(/\blist_folders\b/g, "GET /folders")
    .replace(/\blist_places\b/g, "GET /places")
    .replace(/\blist_versions\b/g, "GET /notes/{noteId}/versions")
    .replace(/\blist_comments\b/g, "GET /notes/{noteId}/comments")
    .replace(/\bget_sharing\b/g, "GET /notes/{noteId}/sharing")
    .replace(/list_recent_notes and in: trash/g, "GET /notes?in=trash")
    .replace(/\bstart_upload\b/g, "POST /notes/{noteId}/uploads")
    .replace(/\bfinish_upload\b/g, "POST /notes/{noteId}/uploads/{uploadId}/finish")
    .replace(/\brewrite_note\b/g, "PUT /notes/{noteId}/content")
    .replace(/\bget_note returned\b/g, "GET /notes/{id} returned")
    .replace(/, so they don't go through this conversation/g, "")
    .replace(/ Tell them so\./g, "")
    .replace(/ For a file on this device use/g, " To send a file itself use")
    .replace(/ (Only publish when|Only invite people) .*$/, "");

function deepSaid(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(deepSaid);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "description" && typeof x === "string" ? said(x) : deepSaid(x)]));
  return v;
}

const ref = (name: string) => ({ $ref: `#/components/responses/${name}` });

function generated(): Record<string, Json> {
  const paths: Record<string, Json> = {};
  for (const [name, route] of Object.entries(TOOL_ROUTES)) {
    const tool = TOOL_BY_NAME.get(route.tool)!;
    const write = route.method !== "GET";
    const args = (tool.inputSchema as { properties: Record<string, Json> }).properties;
    const path = `/${route.path.replace(/:(\w+)/g, "{$1}")}`;
    const waits = write && (ALWAYS_WAITS.has(name) || tool.description.includes("proposed: true"));
    const body = write ? (deepSaid(bodyOf(name as RouteName).inputSchema) as { properties: Json; required: string[] }) : null;
    const answer = { type: "object", properties: Object.fromEntries(Object.entries(ANSWERS[name as keyof typeof ANSWERS]).map(([k, t]) => [k, typeOf(t)])) };
    const scopes = routeScopes(name as RouteName)!;
    (paths[path] ??= {})[route.method.toLowerCase()] = {
      tags: [TAG[name.split(".")[0]!]],
      operationId: name.replace(/\.(\w)/, (_, c: string) => c.toUpperCase()),
      summary: WORDS[name as keyof typeof WORDS]?.summary ?? tool.title,
      description: `${WORDS[name as keyof typeof WORDS]?.description ?? said(tool.description)} Needs ${scopes.map((s) => `\`${s}\``).join(" or ")}${tool.readsNotes ? " and `notes:read`" : ""}.`,
      parameters: [
        ...[...route.path.matchAll(/:(\w+)/g)].map((m) => ({ name: m[1], in: "path", required: true, ...(typeof args[m[1]!]?.description === "string" ? { description: said(String(args[m[1]!]!.description)) } : {}), schema: { type: "string" } })),
        ...Object.entries(("query" in route ? route.query : {}) as Record<string, { arg: string; as?: string }>).map(([key, q]) => {
          const { description, ...schema } = args[q.arg]!;
          return { name: key, in: "query", description: said(String(description)), schema };
        }),
        ...(write ? [{ $ref: "#/components/parameters/IdempotencyKey" }] : []),
      ],
      ...(body && Object.keys(body.properties).length ? { requestBody: { required: body.required.length > 0, content: { "application/json": { schema: body } } } } : {}),
      responses: {
        ...(ALWAYS_WAITS.has(name) ? {} : { [String(("status" in route ? route.status : undefined) ?? 200)]: { description: "Done.", content: { "application/json": { schema: answer } } } }),
        ...(waits ? { "202": ref("Waiting") } : {}),
        "400": ref("BadRequest"),
        "401": ref("Unauthorized"),
        "403": ref("Forbidden"),
        "404": ref("NotFound"),
        ...(write ? { "409": ref("Conflict"), "422": ref("ValidationFailed") } : {}),
        "429": ref("RateLimited"),
      },
    };
  }
  return paths;
}

describe("openapi.json", () => {
  test("has every route a tool stands behind, as the tool has it", () => {
    const doc = JSON.parse(readFileSync(FILE, "utf8")) as { paths: Record<string, Json> };
    const want = generated();
    if (process.env.UPDATE_OPENAPI) {
      // The API names a note's id {id} where it did before; the same path has one name for it.
      for (const [path, ops] of Object.entries(want)) doc.paths[path === "/notes/{noteId}" ? "/notes/{id}" : path] = { ...doc.paths[path === "/notes/{noteId}" ? "/notes/{id}" : path], ...rename(path, ops) };
      writeFileSync(FILE, `${JSON.stringify(doc, null, 2)}\n`);
    }
    for (const [path, ops] of Object.entries(want)) expect(doc.paths[path === "/notes/{noteId}" ? "/notes/{id}" : path], path).toMatchObject(rename(path, ops));
  });
  test("every reference in it leads somewhere", () => {
    const doc = JSON.parse(readFileSync(FILE, "utf8")) as Json;
    for (const m of JSON.stringify(doc).matchAll(/"\$ref":"#\/([^"]+)"/g)) expect(m[1]!.split("/").reduce<unknown>((o, k) => (o as Json | undefined)?.[k], doc), m[1]).toBeDefined();
    expect(JSON.stringify(doc)).not.toMatch(/\b(list|get|edit|start|finish|restore|rewrite)_(note|notes|folders|versions|upload|sharing|comments|places)\b/);
  });
});

/** "/notes/{id}" keeps its parameter's name. */
function rename(path: string, ops: Json): Json {
  if (path !== "/notes/{noteId}") return ops;
  return JSON.parse(JSON.stringify(ops).replace(/"name":"noteId"/g, '"name":"id"')) as Json;
}
