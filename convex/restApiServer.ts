// Folevi's REST API v1 over HTTP: /api/v1/* on this deployment, served to scripts as
// https://app.folevi.com/api/v1 (apps/web/src/app/api/v1/[...path]/route.ts forwards it here).
//
// Every request needs `Authorization: Bearer …`: a personal access token (fvpat_) from Settings → Connected
// apps, or the access token (fvat_) of an app the person connected with OAuth for this API (its `resource`). Answers are JSON; errors are always { "error": { "code", "message" } } with a matching status:
// 400 a malformed request, 401 no or a dead token, 403 a scope or place the token doesn't have, 404, 405,
// 409 a note changed meanwhile, 413, 422 a field that isn't valid, 429 with Retry-After. Any origin may
// call it from a browser: the token is the only credential (no cookies), so CORS allows any origin
// without credentials. The work itself happens in convex/restApi.ts.
import { ConvexError } from "convex/values";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { TokenAuth } from "./apiTokens";
import type { ApiCaller } from "./lib/apps/caller";
import { ACCESS_TOKEN_PREFIX, apiResourceUrl, type McpScope } from "./lib/mcp/config";
import type { Kept } from "./restApi";
import type { Authorized } from "./mcp";
import { TOKEN_PREFIX } from "./apiTokens";
import { sha256Base64url } from "./lib/crypto";
import { checkArgs } from "./lib/mcp/tools";
import { argsFromQuery, bodyOf, errorFor, idempotencyKeyProblem, isWrite, matchRoute, routeLacks, smallestScope, toolRoute } from "./lib/restApi";
import { addFile } from "./appFiles";
import type { ActionCtx } from "./_generated/server";

const MAX_BODY_BYTES = 256 * 1024;
const PREFIX = "/api/v1";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-expose-headers": "retry-after, idempotent-replayed",
};

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...CORS, ...extra } });
}

export function apiError(status: number, code: string, message: string, extra: Record<string, string> = {}): Response {
  return json(status, { error: { code, message } }, extra);
}

/** JSON with sorted keys, so the same request always hashes the same. */
function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  return `{${Object.keys(value as Record<string, unknown>)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`)
    .join(",")}}`;
}

function failure(e: unknown, log: (fields: Record<string, unknown>) => void): Response {
  const err = errorFor(e);
  log({ status: err.status, code: err.code });
  if (err.status === 500 && !(e instanceof ConvexError)) console.error(JSON.stringify({ event: "api.error", name: e instanceof Error ? e.name : "unknown" }));
  return apiError(err.status, err.code, err.message, err.retryAfterMs !== undefined ? { "retry-after": String(Math.max(1, Math.ceil(err.retryAfterMs / 1000))) } : {});
}

/** A file from a link, or one already sent, into a note; its answer is kept for a retry as the file is placed. */
async function addedFile(ctx: ActionCtx, caller: ApiCaller, tool: "add_file" | "finish_upload", args: Record<string, unknown>, by: { requestKey: string; kept?: Kept }): Promise<{ status: number; body: Record<string, unknown>; replayed?: boolean }> {
  const { answer: body, repeated } = await addFile(ctx, caller, tool, args, by.requestKey, by.kept);
  return { status: body.proposed ? 202 : 201, body, replayed: repeated };
}

type ApiAuth = { ok: true; caller: ApiCaller; scopes: McpScope[] } | { ok: false; reason: string };

/** Whose request it is: a personal access token, or a connected app's access token issued for this API. */
async function authorizeBearer(ctx: ActionCtx, bearer: string): Promise<ApiAuth> {
  if (bearer.length < 200 && bearer.startsWith(TOKEN_PREFIX)) {
    const auth: TokenAuth = await ctx.runQuery(internal.apiTokens.authorize, { tokenHash: await sha256Base64url(bearer) });
    return auth.ok ? { ok: true, caller: { tokenId: auth.tokenId }, scopes: auth.scopes } : auth;
  }
  if (bearer.length < 200 && bearer.startsWith(ACCESS_TOKEN_PREFIX)) {
    const auth: Authorized = await ctx.runQuery(internal.mcp.authorize, { tokenHash: await sha256Base64url(bearer.slice(ACCESS_TOKEN_PREFIX.length)), at: "api" });
    return auth.ok ? { ok: true, caller: { grantId: auth.grantId, api: true }, scopes: auth.scopes } : { ok: false, reason: auth.reason === "account" ? "account" : "connection" };
  }
  return { ok: false, reason: "invalid_token" };
}

const REFUSED: Record<string, string> = {
  expired: "This token has expired. Make a new one in Settings.",
  account: "This Folevi account can't be used right now.",
  connection: "This connection to Folevi has expired, was removed or isn't for this API. Connect again.",
};

/** WWW-Authenticate: with where an app finds how to connect (RFC 9728). */
function challenge(more = ""): Record<string, string> {
  const url = new URL(apiResourceUrl());
  return { "www-authenticate": `Bearer realm="Folevi"${more}, resource_metadata="${url.origin}/.well-known/oauth-protected-resource${url.pathname}"` };
}

export const restApiHttp = httpAction(async (ctx, request) => {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: { ...CORS, "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-allow-headers": "authorization, content-type, idempotency-key", "access-control-max-age": "600" },
    });
  }
  const path = url.pathname.startsWith(PREFIX) ? url.pathname.slice(PREFIX.length) : url.pathname;
  const matched = matchRoute(method, path);
  if (!matched) return apiError(404, "not_found", "There's no such endpoint. See https://app.folevi.com/api/v1/openapi.json.");
  if ("allowed" in matched) return apiError(405, "method_not_allowed", `Use ${matched.allowed.join(" or ")} here.`, { allow: [...matched.allowed, "OPTIONS"].join(", ") });
  const route = matched.route;
  const log = (fields: Record<string, unknown>) => console.log(JSON.stringify({ event: "api.request", route: route.name, ...fields }));

  // The token: by its hash, never logged.
  const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;
  if (!bearer) return apiError(401, "unauthorized", "Send a personal access token: Authorization: Bearer fvpat_…", challenge());
  const auth = await authorizeBearer(ctx, bearer);
  if (!auth.ok) {
    log({ status: 401, code: auth.reason });
    return apiError(401, "unauthorized", REFUSED[auth.reason] ?? "This token isn't valid. It may have been revoked.", challenge(', error="invalid_token"'));
  }
  const { caller } = auth;
  const lacks = routeLacks(route.name, auth.scopes);
  const needed = lacks && "grantId" in caller ? smallestScope(route.name, lacks) : lacks;
  if (needed) {
    log({ status: 403, code: "insufficient_scope" });
    return apiError(403, "insufficient_scope", `This token can't do that: it needs the ${needed} scope.`, challenge(`, error="insufficient_scope", scope="${needed}"`));
  }

  if (!isWrite(route.name) && route.ids) {
    const asked = argsFromQuery(route.name, route.ids, (key) => url.searchParams.get(key));
    if ("problem" in asked) return apiError(400, "bad_request", asked.problem);
    try {
      await ctx.runMutation(internal.restApi.limit, { caller, kind: "read" });
      const body = await ctx.runQuery(internal.restApi.readTool, { caller, route: route.name, args: asked.args });
      log({ status: 200 });
      return json(200, body);
    } catch (e) {
      return failure(e, log);
    }
  }

  if (!isWrite(route.name)) {
    const query: Record<string, string> = {};
    for (const key of ["place", "q", "limit", "cursor", "status", "due_before", "starred", "folder", "in"]) {
      const value = url.searchParams.get(key);
      if (value !== null) query[key] = value.slice(0, 500);
    }
    if (query.limit !== undefined && !/^\d{1,3}$/.test(query.limit)) return apiError(400, "bad_request", "limit must be a whole number.");
    try {
      await ctx.runMutation(internal.restApi.limit, { caller, kind: route.name === "notes.list" && query.q ? "search" : "read" });
      const body = await ctx.runQuery(internal.restApi.read, { caller, route: route.name, id: route.id, query });
      log({ status: 200 });
      return json(200, body);
    } catch (e) {
      return failure(e, log);
    }
  }

  // Writes: a JSON object body, checked against the route's schema before anything runs. (None at all is an empty one.)
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) return apiError(413, "payload_too_large", "The body is too large (at most 256 KB).");
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return apiError(413, "payload_too_large", "The body is too large (at most 256 KB).");
  if (raw.trim() && !(request.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) return apiError(400, "bad_request", "Send the body as JSON (Content-Type: application/json).");
  let body: unknown;
  try {
    body = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return apiError(400, "bad_request", "The body isn't valid JSON.");
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return apiError(400, "bad_request", "The body must be a JSON object.");
  const problem = checkArgs(bodyOf(route.name), body);
  if (problem) return apiError(422, "validation_failed", problem);
  if (route.name === "notes.create") {
    const { markdown, templateId, inInbox } = body as Record<string, unknown>;
    if (markdown === undefined && templateId === undefined) return apiError(422, "validation_failed", '"markdown" is required (or a templateId to start from).');
    if (markdown !== undefined && templateId !== undefined) return apiError(422, "validation_failed", "Use markdown or templateId, not both.");
    if (templateId !== undefined && inInbox === true) return apiError(422, "validation_failed", "A note from a template can't go in the Inbox. Use folderId.");
  }
  if (route.name === "tasks.update" && !Object.keys(body).length) return apiError(422, "validation_failed", "Say what to change: completed, dueDate, dueTime, priority, repeat or remindAt.");
  const idempotencyKey = request.headers.get("idempotency-key") ?? undefined;
  if (idempotencyKey !== undefined) {
    const bad = idempotencyKeyProblem(idempotencyKey);
    if (bad) return apiError(400, "bad_request", bad);
  }
  try {
    const requestHash = await sha256Base64url(`${method} ${path}\n${canonical(body)}`);
    const file = toolRoute(route.name)?.tool;
    if (file === "add_file" || file === "finish_upload") {
      const begun = await ctx.runMutation(internal.restApi.replay, { caller, idempotencyKey, requestHash });
      const done = begun.answer ?? (await addedFile(ctx, caller, file, { ...(body as Record<string, unknown>), ...route.ids }, begun));
      log({ status: done.status, replayed: done.replayed === true });
      return json(done.status, done.body, done.replayed ? { "idempotent-replayed": "true" } : {});
    }
    const answer = await ctx.runMutation(internal.restApi.write, { caller, route: route.name, id: route.id, ...(route.ids ? { ids: route.ids } : {}), body, idempotencyKey, requestHash });
    log({ status: answer.status, replayed: answer.replayed === true });
    return json(answer.status, answer.body, answer.replayed ? { "idempotent-replayed": "true" } : {});
  } catch (e) {
    return failure(e, log);
  }
});
