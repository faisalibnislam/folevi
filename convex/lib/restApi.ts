// Folevi's REST API v1 (/api/v1, convex/restApiServer.ts): its routes, what each needs (scope) and takes
// (a schema in the same subset connected-app tools use, checked by lib/mcp/tools.ts checkArgs), and how
// errors look: always { "error": { "code", "message" } } with a matching HTTP status.
import { ConvexError } from "convex/values";
import { checkArgs, missingScope, TOOL_BY_NAME, type ToolDef } from "./mcp/tools";
import type { McpScope } from "./mcp/config";
import { WEBHOOK_EVENTS } from "./webhooks";

type OwnRoute = "me" | "places" | "templates.list" | "webhooks.list" | "webhooks.create" | "webhooks.delete" | "notes.list" | "notes.get" | "notes.create" | "notes.append" | "tasks.list" | "tasks.create" | "tasks.update";

/**
 * Routes that are a connected-app tool under another name: the path's ids and the body (or the query) are the tool's
 * arguments, and its answer is the response. One tool, one set of rules, whichever way it's asked.
 */
interface ToolRoute {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Segments after /api/v1; ":name" is an argument of the tool. */
  path: string;
  tool: string;
  /** The status when it's done at once (202 when it waits for the person or a device). */
  status?: 201;
  /** GET: query parameters and the arguments they are. */
  query?: Record<string, { arg: string; as?: "integer" | "boolean" }>;
}

const LIMIT = { arg: "limit", as: "integer" } as const;
const PLACE_Q = { place: { arg: "place" } };

export const TOOL_ROUTES = {
  "notes.lines": { method: "GET", path: "notes/:noteId/lines", tool: "get_note", query: { from: { arg: "fromLine", as: "integer" } } },
  "notes.edit": { method: "POST", path: "notes/:noteId/edit", tool: "edit_note" },
  "notes.rewrite": { method: "PUT", path: "notes/:noteId/content", tool: "rewrite_note" },
  "notes.update": { method: "PATCH", path: "notes/:noteId", tool: "update_note" },
  "notes.duplicate": { method: "POST", path: "notes/:noteId/duplicate", tool: "duplicate_note", status: 201 },
  "notes.delete": { method: "DELETE", path: "notes/:noteId", tool: "delete_note" },
  "notes.restore": { method: "POST", path: "notes/:noteId/restore", tool: "restore_note" },
  "folders.list": { method: "GET", path: "folders", tool: "list_folders", query: PLACE_Q },
  "folders.create": { method: "POST", path: "folders", tool: "create_folder", status: 201 },
  "folders.update": { method: "PATCH", path: "folders/:folderId", tool: "update_folder" },
  "folders.delete": { method: "DELETE", path: "folders/:folderId", tool: "delete_folder" },
  "tags.list": { method: "GET", path: "tags", tool: "list_tags", query: PLACE_Q },
  "versions.list": { method: "GET", path: "notes/:noteId/versions", tool: "list_versions", query: { limit: LIMIT } },
  "versions.get": { method: "GET", path: "notes/:noteId/versions/:versionId", tool: "get_version" },
  "versions.restore": { method: "POST", path: "notes/:noteId/versions/:versionId/restore", tool: "restore_version" },
  "comments.list": { method: "GET", path: "notes/:noteId/comments", tool: "list_comments", query: { resolved: { arg: "resolved", as: "boolean" } } },
  "comments.create": { method: "POST", path: "notes/:noteId/comments", tool: "add_comment", status: 201 },
  "comments.resolve": { method: "PATCH", path: "notes/:noteId/comments/:threadId", tool: "resolve_comment" },
  "files.create": { method: "POST", path: "notes/:noteId/files", tool: "add_file", status: 201 },
  "uploads.start": { method: "POST", path: "notes/:noteId/uploads", tool: "start_upload", status: 201 },
  "uploads.finish": { method: "POST", path: "notes/:noteId/uploads/:uploadId/finish", tool: "finish_upload", status: 201 },
  "sharing.get": { method: "GET", path: "notes/:noteId/sharing", tool: "get_sharing" },
  "sharing.publish": { method: "POST", path: "notes/:noteId/publish", tool: "publish_note" },
  "sharing.invite": { method: "POST", path: "notes/:noteId/invite", tool: "invite_to_note" },
  "sharing.stop": { method: "POST", path: "notes/:noteId/stop-sharing", tool: "stop_sharing" },
  "changes.get": { method: "GET", path: "changes/:changeId", tool: "get_change" },
} as const satisfies Record<string, ToolRoute>;

type ToolRouteName = keyof typeof TOOL_ROUTES;
export type RouteName = OwnRoute | ToolRouteName;

export const toolRoute = (name: RouteName): ToolRoute | null => (Object.hasOwn(TOOL_ROUTES, name) ? TOOL_ROUTES[name as ToolRouteName] : null);

export interface Matched {
  name: RouteName;
  /** The id in the path (a note or a task). */
  id?: string;
  /** A tool route's ids, by the tool's argument. */
  ids?: Record<string, string>;
}

const ID = /^[0-9A-Za-z_-]{1,64}$/;

/**
 * The route for a method and path (after /api/v1). `allowed` lists the methods a known path takes, for a
 * 405 with Allow when the method is wrong; null when the path isn't one at all.
 */
export function matchRoute(method: string, path: string): { route: Matched } | { allowed: string[] } | null {
  const own = ownRoute(method, path);
  if (own && "route" in own) return own;
  const parts = path.split("/").filter(Boolean);
  const m = method.toUpperCase();
  const allowed = new Set(own?.allowed ?? []);
  for (const [name, r] of Object.entries(TOOL_ROUTES)) {
    const want = r.path.split("/");
    if (want.length !== parts.length) continue;
    const ids: Record<string, string> = {};
    if (!want.every((w, i) => (w.startsWith(":") ? ID.test(parts[i]!) && ((ids[w.slice(1)] = parts[i]!), true) : w === parts[i]))) continue;
    if (r.method === m) return { route: { name: name as ToolRouteName, ids } };
    allowed.add(r.method);
  }
  return allowed.size ? { allowed: [...allowed] } : null;
}

function ownRoute(method: string, path: string): { route: Matched } | { allowed: string[] } | null {
  const parts = path.split("/").filter(Boolean);
  const m = method.toUpperCase();
  const pick = (table: Record<string, RouteName>, id?: string) => (table[m] ? { route: { name: table[m]!, ...(id ? { id } : {}) } } : { allowed: Object.keys(table) });
  if (parts.length === 1 && parts[0] === "me") return pick({ GET: "me" });
  if (parts.length === 1 && parts[0] === "templates") return pick({ GET: "templates.list" });
  if (parts.length === 1 && parts[0] === "webhooks") return pick({ GET: "webhooks.list", POST: "webhooks.create" });
  if (parts.length === 2 && parts[0] === "webhooks" && ID.test(parts[1]!)) return pick({ DELETE: "webhooks.delete" }, parts[1]);
  if (parts.length === 1 && parts[0] === "places") return pick({ GET: "places" });
  if (parts.length === 1 && parts[0] === "notes") return pick({ GET: "notes.list", POST: "notes.create" });
  if (parts.length === 2 && parts[0] === "notes" && ID.test(parts[1]!)) return pick({ GET: "notes.get" }, parts[1]);
  if (parts.length === 3 && parts[0] === "notes" && parts[2] === "append" && ID.test(parts[1]!)) return pick({ POST: "notes.append" }, parts[1]);
  if (parts.length === 1 && parts[0] === "tasks") return pick({ GET: "tasks.list", POST: "tasks.create" });
  if (parts.length === 2 && parts[0] === "tasks" && ID.test(parts[1]!)) return pick({ PATCH: "tasks.update" }, parts[1]);
  return null;
}

/** The scope each route needs (null: any token). A webhook needs the scopes that read its events, checked as it's made. */
const OWN_SCOPE: Record<OwnRoute, McpScope | null> = {
  me: null,
  places: null,
  "templates.list": "notes:read",
  "webhooks.list": null,
  "webhooks.create": null,
  "webhooks.delete": null,
  "notes.list": "notes:read",
  "notes.get": "notes:read",
  "notes.create": "notes:write",
  "notes.append": "notes:write",
  "tasks.list": "tasks:read",
  "tasks.create": "tasks:write",
  "tasks.update": "tasks:write",
};

/** The scopes that allow a route: any one of them (null: any token). */
export function routeScopes(name: RouteName): McpScope[] | null {
  const r = toolRoute(name);
  if (!r) return OWN_SCOPE[name as OwnRoute] ? [OWN_SCOPE[name as OwnRoute]!] : null;
  const tool = TOOL_BY_NAME.get(r.tool)!;
  return [tool.scope, ...(tool.alsoWith ?? []), ...(tool.addsWith ? [tool.addsWith] : [])];
}

/** What a token with `scopes` lacks for a route (null: it may use it). */
export function routeLacks(name: RouteName, scopes: readonly string[]): McpScope | null {
  const r = toolRoute(name);
  if (r) return missingScope(TOOL_BY_NAME.get(r.tool)!, scopes);
  const own = OWN_SCOPE[name as OwnRoute];
  return own && !scopes.includes(own) ? own : null;
}

/** The scope for a connected app to ask for next: the smallest that allows the route. */
export const smallestScope = (name: RouteName, needed: McpScope): McpScope => TOOL_BY_NAME.get(toolRoute(name)?.tool ?? "")?.addsWith ?? needed;

export const isWrite = (name: RouteName) => {
  const r = toolRoute(name);
  return r ? r.method !== "GET" : Object.hasOwn(BODIES, name);
};

type Schema = Record<string, unknown>;
const props = (tool: string) => (TOOL_BY_NAME.get(tool)!.inputSchema as { properties: Record<string, Schema> }).properties;
const body = (name: string, properties: Record<string, Schema>, required: string[], scope: McpScope): ToolDef => ({
  name,
  title: name,
  description: name,
  scope,
  kind: "write",
  inputSchema: { type: "object", properties, required, additionalProperties: false },
});

const PRIORITY = { type: "string", enum: ["none", "low", "medium", "high"] };

/** A tool route's body: the tool's arguments, but for the ids in the path. */
export function bodyOf(name: RouteName): ToolDef {
  const r = toolRoute(name);
  if (!r) return BODIES[name]!;
  const tool = TOOL_BY_NAME.get(r.tool)!;
  const schema = tool.inputSchema as { properties: Record<string, Schema>; required: string[] };
  const inPath = new Set(r.path.split("/").flatMap((p) => (p.startsWith(":") ? [p.slice(1)] : [])));
  return body(name, Object.fromEntries(Object.entries(schema.properties).filter(([k]) => !inPath.has(k))), schema.required.filter((k) => !inPath.has(k)), tool.scope);
}

/** A GET tool route's arguments, from its query (a problem is a message for a 400). */
export function argsFromQuery(name: RouteName, ids: Record<string, string>, get: (key: string) => string | null): { args: Record<string, unknown> } | { problem: string } {
  const r = toolRoute(name)!;
  const args: Record<string, unknown> = { ...ids, ...(name === "notes.lines" ? { lines: true } : {}) };
  for (const [key, spec] of Object.entries(r.query ?? {})) {
    const value = get(key);
    if (value === null) continue;
    if (spec.as === "integer") {
      if (!/^\d{1,6}$/.test(value)) return { problem: `${key} must be a whole number.` };
      args[spec.arg] = Number(value);
    } else if (spec.as === "boolean") {
      if (value !== "true" && value !== "false") return { problem: `${key} must be true or false.` };
      args[spec.arg] = value === "true";
    } else args[spec.arg] = value.slice(0, 500);
  }
  const problem = checkArgs(TOOL_BY_NAME.get(r.tool)!, args);
  return problem ? { problem } : { args };
}

/** Request bodies, checked before anything runs (a problem is a 422 naming the field). */
const BODIES: Partial<Record<RouteName, ToolDef>> = {
  // Markdown or a template, one of them (restApiServer.ts checks which).
  "notes.create": body("notes.create", { ...props("create_note"), templateId: { type: "string", description: "Start from a template instead of markdown: an id from GET /templates.", minLength: 1, maxLength: 80 } }, ["title"], "notes:write"),
  "webhooks.create": body(
    "webhooks.create",
    {
      url: { type: "string", minLength: 1, maxLength: 2000 },
      events: { type: "array", items: { type: "string", enum: [...WEBHOOK_EVENTS] }, minItems: 1, maxItems: 20 },
      places: { type: "array", items: { type: "string", maxLength: 64 }, minItems: 1, maxItems: 50 },
    },
    ["url", "events"],
    "notes:read",
  ),
  "webhooks.delete": body("webhooks.delete", {}, [], "notes:read"),
  "notes.append": body("notes.append", { markdown: props("append_to_note").markdown! }, ["markdown"], "notes:write"),
  "tasks.create": body("tasks.create", { ...props("add_task"), priority: PRIORITY, assigneeId: { type: "string", description: "A member of the workspace (or you).", maxLength: 64 } }, ["text"], "tasks:write"),
  "tasks.update": body(
    "tasks.update",
    {
      completed: { type: "boolean" },
      dueDate: props("update_task").dueDate!,
      dueTime: props("update_task").dueTime!,
      priority: PRIORITY,
      repeat: props("update_task").repeat!,
      // REST only (the iOS app's Snooze): when the reminder rings, as an ISO 8601 time, or null for none.
      remindAt: { anyOf: [{ type: "string", maxLength: 40 }, { type: "null" }], description: "When to remind, as an ISO 8601 time, or null to clear it." },
    },
    [],
    "tasks:write",
  ),
};

/** An Idempotency-Key a client may send: 1 to 255 visible ASCII characters. */
export function idempotencyKeyProblem(key: string): string | null {
  return /^[\x21-\x7e]{1,255}$/.test(key) ? null : "Idempotency-Key must be 1 to 255 visible ASCII characters.";
}

/** How a failure inside Folevi answers: the HTTP status and error code for the client. */
export function errorFor(e: unknown): { status: number; code: string; message: string; retryAfterMs?: number } {
  if (e instanceof ConvexError) {
    const data = (typeof e.data === "object" && e.data ? e.data : { message: String(e.data) }) as { code?: string; message?: string; retryAfterMs?: number };
    const message = typeof data.message === "string" ? data.message : "That couldn't be done.";
    switch (data.code) {
      case "unauthenticated":
      case "suspended":
      case "account_deleted":
        return { status: 401, code: "unauthorized", message };
      case "forbidden":
        return { status: 403, code: "forbidden", message };
      case "not_found":
        return { status: 404, code: "not_found", message };
      case "conflict":
        return { status: 409, code: "conflict", message };
      case "idempotency_key_reused":
        return { status: 422, code: data.code, message };
      case "invalid_argument":
      case "invalid_block":
      case "limit_exceeded":
      case "quota_exceeded":
        return { status: 422, code: "validation_failed", message };
      case "rate_limited":
        return { status: 429, code: "rate_limited", message: "Too many requests for this token. Wait a moment and try again.", retryAfterMs: typeof data.retryAfterMs === "number" ? data.retryAfterMs : 60_000 };
      case "maintenance":
        return { status: 503, code: "unavailable", message };
      // End-to-end encrypted places (docs/E2EE_DESIGN.md §7.4): the switch is off, the note is locked, or the
      // server can't do it for an encrypted note. The message says what to change.
      case "e2ee_switch_off":
      case "e2ee_locked":
      case "e2ee_unavailable":
        return { status: 403, code: data.code, message };
      case "e2ee_required":
      case "e2ee_device_only":
        return { status: 409, code: data.code, message };
    }
  }
  return { status: 500, code: "internal_error", message: "Something went wrong in Folevi. Try again in a moment." };
}
