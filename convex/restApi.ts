// The REST API's database side (convex/restApiServer.ts handles HTTP). Every request runs as the caller's
// person (a personal access token's, or a connected app's), inside the places they gave it, through what connected apps use (convex/mcp.ts): the same place and
// access checks for reads, and the same writes (runWrite: the sync engine as device "api:<token>", a version
// saved with reason "api" before an existing note changes, shown in Changes as a connected app).
//
// Writes with an Idempotency-Key keep their answer for a day (apiRequests): a retry gets the first answer.
import { v } from "convex/values";
import { internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internalMutation } from "./lib/functions";
import type { Doc } from "./_generated/dataModel";
import { localDate, ulid } from "@folevi/editor-schema";
import { accessAtLeast, documentAccess, PageReader } from "./lib/auth";
import { fail } from "./lib/errors";
import { inScope } from "./lib/scope";
import { consume } from "./lib/rateLimit";
import { sha256Base64url } from "./lib/crypto";
import { appsCopy, grantContext, grantPlaces, grantWriter, link, noteActivity, noteDetail, placeOf, readableHere, runRead, runWrite, sealedTasks, tokenWriter, writePlace, type Place, type Reach, type Writer } from "./mcp";
import { callerId, vApiCaller, type ApiCaller } from "./lib/apps/caller";
import { isLocked, isSealed, readableFor } from "./lib/e2ee/state";
import { searchMirrors } from "./e2ee/mirrors";
import { reachOf, tokenContext } from "./apiTokens";
import { searchDocuments } from "./search";
import { listTasks } from "./tasks";
import { toolRoute, type RouteName } from "./lib/restApi";
import { TOOL_BY_NAME } from "./lib/mcp/tools";
import { versionOf } from "./lib/apps/edit";
import { startUpload } from "./appFiles";
import { createForCaller, listForCaller, removeForCaller, type HookOwner } from "./webhooks";
import { listTemplates, noteFromTemplate } from "./lib/apps/templates";

const DAY = 24 * 60 * 60_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

type Args = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** A caller of the REST API, checked again inside each request's own transaction. */
interface Asker {
  /** The token, or the connected app's grant. */
  row: Doc<"apiTokens"> | Doc<"mcpGrants">;
  owner: HookOwner;
  profile: Doc<"profiles">;
  reach: Reach;
  writer: Writer;
  /** A token the iPhone or iPad app made for itself. */
  device: boolean;
}

export async function askerOf(ctx: QueryCtx, caller: ApiCaller): Promise<Asker> {
  if ("grantId" in caller) {
    const { grant, profile } = await grantContext(ctx, caller.grantId);
    return { row: grant, owner: { grantId: grant._id }, profile, reach: grant, writer: grantWriter(grant, true), device: false };
  }
  const { token, profile } = await tokenContext(ctx, caller.tokenId);
  return { row: token, owner: { tokenId: token._id }, profile, reach: await reachOf(ctx, token), writer: tokenWriter(token), device: token.device !== undefined };
}

/** Last used: at most once a minute, so a busy script doesn't rewrite the token (or grant) on every call. */
export async function touch(ctx: MutationCtx, { row }: Pick<Asker, "row">) {
  const now = Date.now();
  if (!row.lastUsedAt || now - row.lastUsedAt > 60_000) await ctx.db.patch(row._id, { lastUsedAt: now });
}

/** Rate limit for a read (searches count separately), checked before it runs. */
export const limit = internalMutation({
  args: { caller: vApiCaller, kind: v.union(v.literal("read"), v.literal("search")) },
  handler: async (ctx, args) => {
    const asker = await askerOf(ctx, args.caller);
    await consume(ctx, args.kind === "search" ? "apiSearch" : "apiRead", callerId(args.caller));
    await touch(ctx, asker);
  },
});

/** The places named by `place` (all of them when it's left out); one the token can't use is refused. */
function placesFor(places: Place[], arg: unknown): Place[] {
  if (arg === undefined || arg === "") return places;
  const found = places.find((p) => p.id === arg);
  if (!found) fail("forbidden", `This token can't use the place "${String(arg).slice(0, 64)}". GET /api/v1/places lists the ones it can.`);
  return [found];
}

const placeRef = (p: Place) => ({ id: p.id, name: p.name });

/** Cursors are opaque to clients: the edit time listing continues before. */
const encodeCursor = (before: number) => btoa(JSON.stringify({ b: before })).replace(/=+$/, "");
function decodeCursor(cursor: string): number {
  try {
    const b = (JSON.parse(atob(cursor)) as { b?: unknown }).b;
    if (typeof b === "number" && Number.isFinite(b)) return b;
  } catch {
    // Falls through.
  }
  fail("invalid_argument", "That cursor isn't valid. Use nextCursor from the previous page.");
}

/**
 * Notes edited before `before`, newest first, across `places` (only ones the person can open). Each place
 * is read up to a cap; when a place has more than that, only notes at least as new as the oldest one read
 * there are certain to be in order, so the page stops there and the cursor carries on from it.
 */
async function recentPage(ctx: QueryCtx, profile: Doc<"profiles">, places: Place[], before: number, limit: number) {
  const cap = limit * 2 + 1;
  const found: { doc: Doc<"documents">; place: Place; title: string }[] = [];
  let floor = -Infinity;
  for (const p of places) {
    const s = p.scope;
    const rows = await (
      s.kind === "personal"
        ? ctx.db.query("documents").withIndex("by_owner_trash", (q) => q.eq("ownerProfileId", s.profileId).eq("inTrash", false).lt("updatedAt", before))
        : ctx.db.query("documents").withIndex("by_workspace_trash", (q) => q.eq("workspaceId", s.workspaceId).eq("inTrash", false).lt("updatedAt", before))
    )
      .order("desc")
      .take(cap);
    if (rows.length === cap) floor = Math.max(floor, rows[rows.length - 1]!.updatedAt);
    const reader = await PageReader.forScope(ctx, profile, s);
    for (const doc of await reader.filter(rows.filter((d) => (d.kind === "document" || d.kind === "daily") && !d.archivedAt && d.deletedAt === undefined))) {
      // An encrypted note shows only through its readable copy for apps (Apps and integrations on).
      const title = isSealed(doc) ? (await readableFor(ctx, doc, "apps"))?.title : doc.title;
      if (title === undefined) continue;
      found.push({ doc, place: p, title: title || "Untitled" });
    }
  }
  const certain = found.filter((f) => f.doc.updatedAt >= floor).sort((a, b) => b.doc.updatedAt - a.doc.updatedAt);
  const page = certain.slice(0, limit);
  if (certain.length > limit) return { page, nextCursor: encodeCursor(page[page.length - 1]!.doc.updatedAt) };
  return { page, nextCursor: floor > -Infinity ? encodeCursor(floor) : null };
}

/** What a tool answers, as a response: lists under `data`, everything else as it is. */
const LISTS: Record<string, string> = { list_folders: "folders", list_tags: "tags", list_versions: "versions", list_comments: "threads" };

/** A read that is a connected-app tool, as the caller's person. */
export const readTool = internalQuery({
  args: { caller: vApiCaller, route: v.string(), args: v.any() },
  handler: async (ctx, args): Promise<Record<string, unknown>> => {
    const { owner, profile, reach } = await askerOf(ctx, args.caller);
    const a = args.args as Args;
    if (a.place !== undefined) placesFor(await grantPlaces(ctx, reach, profile), a.place);
    const { tool } = toolRoute(args.route as RouteName)!;
    const r = await runRead(ctx, reach, profile, tool, a, { ...owner, raw: true });
    const list = LISTS[tool];
    return list ? { data: r[list] } : r;
  },
});

/** A read, as the caller's person. Returns the response body. */
export const read = internalQuery({
  args: { caller: vApiCaller, route: v.string(), id: v.optional(v.string()), query: v.any() },
  handler: async (ctx, args): Promise<Record<string, unknown>> => {
    const { owner, profile, reach } = await askerOf(ctx, args.caller);
    const places = await grantPlaces(ctx, reach, profile);
    const q = (args.query ?? {}) as Args;
    switch (args.route as RouteName) {
      case "me":
        // Whose token this is: an id that never changes and a name, nothing else about them.
        return { id: profile._id, name: profile.displayName };

      case "templates.list":
        return { data: await listTemplates(ctx, profile, placesFor(places, q.place)) };

      case "webhooks.list":
        return { data: await listForCaller(ctx, owner, places) };

      case "places":
        return { data: places.map(placeRef) };

      case "notes.list": {
        const within = placesFor(places, q.place);
        const text = str(q.q).trim();
        if (!text && (q.folder !== undefined || q.in !== undefined)) {
          const where = str(q.in) || "notes";
          if (!["notes", "archive", "trash"].includes(where)) fail("invalid_argument", 'in must be "notes", "archive" or "trash".');
          const r = await runRead(ctx, reach, profile, "list_recent_notes", { ...(q.place !== undefined ? { place: q.place } : {}), ...(q.folder !== undefined ? { folderId: str(q.folder) } : {}), in: where, limit: Math.min(Number(q.limit ?? 50) || 50, 200) }, { ...owner, raw: true });
          return { data: (r.notes as { id: string; title: string; place: string; updatedAt: string; url: string }[]).map((n) => ({ ...n, place: placeRef(places.find((p) => p.name === n.place) ?? within[0]!) })), nextCursor: null };
        }
        if (text) {
          const limit = Math.min(Number(q.limit ?? 10) || 10, 20);
          const out: Record<string, unknown>[] = [];
          for (const p of within) {
            const seen = new Set<string>();
            for (const r of await searchDocuments(ctx, profile, p.scope, { query: text, limit })) {
              seen.add(r.id);
              out.push({ id: r.id, title: r.title || "Untitled", place: placeRef(p), snippet: r.snippet ?? "", updatedAt: new Date(r.updatedAt).toISOString(), url: link(r.id) });
            }
            // Encrypted notes, through their readable copies for apps.
            for (const m of await searchMirrors(ctx, p.scope, "apps", text, limit)) {
              const d = await ctx.db.get(m.documentId);
              if (!d || seen.has(d.publicId) || d.inTrash || d.deletedAt !== undefined || (await isLocked(ctx, d))) continue;
              if (!accessAtLeast(await documentAccess(ctx, profile, d), "read")) continue;
              seen.add(d.publicId);
              out.push({ id: d.publicId, title: m.title || "Untitled", place: placeRef(p), snippet: m.text.replace(/\s+/g, " ").slice(0, 200), updatedAt: new Date(d.updatedAt).toISOString(), url: link(d.publicId) });
            }
          }
          return { data: out.slice(0, limit), nextCursor: null };
        }
        if (q.starred === "true") {
          // Starred by the person, most recently starred first (one page: stars are few).
          const limit = Math.min(Number(q.limit ?? 20) || 20, 50);
          const stars = await ctx.db
            .query("stars")
            .withIndex("by_profile", (x) => x.eq("profileId", profile._id))
            .order("desc")
            .take(200);
          const out: Record<string, unknown>[] = [];
          for (const star of stars) {
            if (out.length >= limit) break;
            const doc = await ctx.db.get(star.documentId);
            if (!doc || doc.inTrash || doc.archivedAt || doc.deletedAt !== undefined || (doc.kind !== "document" && doc.kind !== "daily")) continue;
            const place = within.find((p) => inScope(doc, p.scope));
            if (!place || !(await (await PageReader.forScope(ctx, profile, place.scope)).filter([doc])).length) continue;
            const title = isSealed(doc) ? (await readableFor(ctx, doc, "apps"))?.title : doc.title;
            if (title === undefined) continue;
            out.push({ id: doc.publicId, title: title || "Untitled", place: placeRef(place), updatedAt: new Date(doc.updatedAt).toISOString(), url: link(doc.publicId) });
          }
          return { data: out, nextCursor: null };
        }
        const limit = Math.min(Number(q.limit ?? 20) || 20, 50);
        const before = typeof q.cursor === "string" && q.cursor ? decodeCursor(q.cursor) : Number.MAX_SAFE_INTEGER;
        const { page, nextCursor } = await recentPage(ctx, profile, within, before, limit);
        return {
          data: page.map(({ doc, place, title }) => ({ id: doc.publicId, title, place: placeRef(place), updatedAt: new Date(doc.updatedAt).toISOString(), url: link(doc.publicId) })),
          nextCursor,
        };
      }

      case "notes.get": {
        const doc = await readableHere(ctx, reach, profile, places, args.id ?? "");
        const { markdown, folder, tags } = await noteDetail(ctx, profile, doc, places);
        const place = places.find((p) => inScope(doc, p.scope));
        return {
          id: doc.publicId,
          title: isSealed(doc) ? (await appsCopy(ctx, doc)).title || "Untitled" : doc.title || "Untitled",
          place: place ? placeRef(place) : { id: null, name: await placeOf(ctx, doc, places) },
          folder,
          tags,
          url: link(doc.publicId),
          createdAt: new Date(doc.createdAt).toISOString(),
          updatedAt: new Date(doc.updatedAt).toISOString(),
          version: await versionOf(ctx, doc),
          markdown,
        };
      }

      case "tasks.list": {
        const status = str(q.status) || "open";
        if (!["open", "done", "all"].includes(status)) fail("invalid_argument", 'status must be "open", "done" or "all".');
        const dueBefore = str(q.due_before);
        if (dueBefore && !DATE.test(dueBefore)) fail("invalid_argument", "due_before must be a date as YYYY-MM-DD.");
        const limit = Math.min(Number(q.limit ?? 100) || 100, 200);
        const today = localDate(Date.now(), profile.timeZone);
        const out: Record<string, unknown>[] = [];
        for (const p of placesFor(places, q.place)) {
          const views = status === "open" ? (["all"] as const) : status === "done" ? (["completed"] as const) : (["all", "completed"] as const);
          for (const view of views) {
            for (const t of await listTasks(ctx, profile, p.scope, view, today)) {
              if (dueBefore && (!t.dueDate || t.dueDate > dueBefore)) continue;
              out.push({
                id: t.blockId,
                text: t.title || "Untitled task",
                status: t.status,
                dueDate: t.dueDate ?? null,
                dueTime: t.dueTime ?? null,
                priority: t.priority,
                assigneeId: t.assigneeId ?? null,
                note: { id: t.documentId, title: t.documentTitle || "Untitled", url: link(t.documentId) },
                place: placeRef(p),
                url: `${link(t.documentId)}#block-${t.blockId}`,
              });
            }
            // To-dos of encrypted notes, from their readable copies for apps.
            for (const t of await sealedTasks(ctx, profile, p.scope, view, today)) {
              if (dueBefore && (!t.dueDate || t.dueDate > dueBefore)) continue;
              out.push({
                id: t.taskId,
                text: t.text || "Untitled task",
                status: t.done ? "done" : "open",
                dueDate: t.dueDate,
                dueTime: t.dueTime,
                priority: "none",
                assigneeId: null,
                note: { id: t.noteId, title: t.noteTitle, url: link(t.noteId) },
                place: placeRef(p),
                url: `${link(t.noteId)}#block-${t.taskId}`,
              });
            }
          }
        }
        return { data: out.slice(0, limit), nextCursor: null };
      }
    }
    fail("not_found", "There's no such endpoint.");
  },
});

/** A write's answer (the HTTP layer sends it as is). */
type Answer = { status: number; body: Record<string, unknown>; replayed?: boolean };

/** A request's Idempotency-Key as it's kept, and what the request was. */
export interface Kept {
  key: string;
  requestHash: string;
}

/** The request an Idempotency-Key was used for today, or nothing. */
export async function keptRequest(ctx: MutationCtx, kept: Kept): Promise<Doc<"apiRequests"> | null> {
  const rows = await ctx.db
    .query("apiRequests")
    .withIndex("by_key", (q) => q.eq("key", kept.key))
    .take(5);
  const row = rows.find((r) => r.createdAt > Date.now() - DAY);
  if (row && row.requestHash !== kept.requestHash) fail("idempotency_key_reused", "This Idempotency-Key was already used for a different request.");
  return row ?? null;
}

/**
 * The answer the same Idempotency-Key already got today, or what a new change is made under (`requestKey`: its
 * operation ids and proposal). That's always new for a new change: the sync engine remembers operation ids for
 * weeks, so a key used again after its day would otherwise change nothing and say it did.
 */
async function keyed(ctx: MutationCtx, caller: ApiCaller, idempotencyKey: string | undefined, requestHash: string): Promise<{ requestKey: string; kept?: Kept; known?: boolean; answer: Answer | null }> {
  if (idempotencyKey === undefined) return { requestKey: ulid(), answer: null };
  const kept = { key: await sha256Base64url(`${callerId(caller)}|${idempotencyKey}`), requestHash };
  const earlier = await keptRequest(ctx, kept);
  if (!earlier) return { requestKey: ulid(), kept, answer: null };
  if (earlier.requestKey !== undefined) return { requestKey: earlier.requestKey, kept, known: true, answer: null };
  return { requestKey: earlier.key, kept, answer: { status: earlier.status, body: JSON.parse(earlier.body) as Record<string, unknown>, replayed: true } };
}

/** Keeps a request's answer for a day (or, for one with something shown only once, just what it was made under). */
export async function keepRequest(ctx: MutationCtx, { owner, profile }: Pick<Asker, "owner" | "profile">, kept: Kept, was: { answer: Answer } | { requestKey: string }): Promise<void> {
  await ctx.db.insert("apiRequests", {
    ...owner,
    profileId: profile._id,
    ...kept,
    ...("answer" in was ? { status: was.answer.status, body: JSON.stringify(was.answer.body) } : { status: 0, body: "", requestKey: was.requestKey }),
    createdAt: Date.now(),
  });
}

/** For a write that takes several steps (files): what the key already got, before the first. */
export const replay = internalMutation({
  args: { caller: vApiCaller, idempotencyKey: v.optional(v.string()), requestHash: v.string() },
  handler: async (ctx, args) => {
    await askerOf(ctx, args.caller);
    return await keyed(ctx, args.caller, args.idempotencyKey, args.requestHash);
  },
});

/** What a route of the REST API's own shows as in a connected app's activity (the others are tools already). */
const ACTIVITY: Partial<Record<RouteName, string>> = { "notes.create": "create_note", "notes.append": "append_to_note", "tasks.create": "add_task", "tasks.update": "update_task" };

/**
 * A write, as the caller's person. With an Idempotency-Key, the first answer is kept for a day and sent
 * again for the same request (the same key with a different request is refused).
 */
export const write = internalMutation({
  args: { caller: vApiCaller, route: v.string(), id: v.optional(v.string()), ids: v.optional(v.record(v.string(), v.string())), body: v.any(), idempotencyKey: v.optional(v.string()), requestHash: v.string() },
  handler: async (ctx, args): Promise<Answer> => {
    const asker = await askerOf(ctx, args.caller);
    const { row, owner, profile, reach, writer } = asker;
    const { requestKey, kept, known, answer: earlier } = await keyed(ctx, args.caller, args.idempotencyKey, args.requestHash);
    if (earlier) return earlier;
    const route = toolRoute(args.route as RouteName);
    await consume(ctx, "apiWrite", callerId(args.caller));
    await consume(ctx, "apiWriteDaily", callerId(args.caller));
    if (route?.tool === "start_upload") {
      const body = await startUpload(ctx, args.caller, { ...(args.body as Args), ...args.ids }, requestKey);
      if (kept && !known) await keepRequest(ctx, asker, kept, { requestKey });
      await touch(ctx, asker);
      return { status: 201, body };
    }
    const places = await grantPlaces(ctx, reach, profile);
    const b = (args.body ?? {}) as Args;
    // A place the token can't use is a 403 here (the shared code would say it isn't found).
    if (b.place !== undefined) placesFor(places, b.place);
    const run = async (tool: string, input: Args) => (await runWrite(ctx, reach, profile, tool, input, requestKey, writer)).result;
    // An encrypted place: the write waits for one of the person's devices (202, docs/E2EE_DESIGN.md §7.4).
    const queued = (r: Record<string, unknown>): Answer | null =>
      r.status === "queued" ? { status: 202, body: { status: "queued", id: r.id, message: r.message, ...(r.noteId ? { noteId: r.noteId } : {}), ...(r.taskId ? { taskId: r.taskId } : {}) } } : null;
    let answer: Answer;
    switch (args.route as RouteName) {
      case "notes.create": {
        // Where it goes, as connected apps decide it: the place named, else Personal, else the only one.
        const target = b.place !== undefined ? placesFor(places, b.place)[0] : (places.find((p) => p.id === "personal") ?? (places.length === 1 ? places[0] : undefined));
        if (b.templateId !== undefined) {
          const place = writePlace(places, b.place);
          const note = await noteFromTemplate(ctx, profile, places, place, { title: str(b.title), templateId: str(b.templateId), ...(b.folderId !== undefined ? { folderId: str(b.folderId) } : {}) }, writer);
          answer = { status: 201, body: { id: note.id, title: note.title, place: placeRef(place), inInbox: false, url: link(note.id) } };
          break;
        }
        const r = await run("create_note", b);
        const q = queued(r);
        if (q) {
          answer = q;
          break;
        }
        answer = { status: 201, body: { id: r.noteId, title: r.title, place: target ? placeRef(target) : null, inInbox: r.inInbox === true, url: r.url } };
        break;
      }
      case "notes.append": {
        const r = await run("append_to_note", { noteId: args.id, markdown: b.markdown });
        const q = queued(r);
        if (q) {
          answer = q;
          break;
        }
        // Waiting for the person's review (they asked to see changes to existing notes first): 202, not made yet.
        answer = r.proposed
          ? { status: 202, body: { id: r.noteId, title: r.title, proposed: true, status: "pending", proposalId: r.proposalId, expiresAt: r.expiresAt, message: r.message, url: r.url } }
          : { status: 200, body: { id: r.noteId, title: r.title, added: r.added, url: r.url } };
        break;
      }
      case "tasks.create": {
        const r = await run("add_task", b);
        const q = queued(r);
        if (q) {
          answer = q;
          break;
        }
        const note = r.note as { id: string; title: string };
        answer = { status: 201, body: { id: r.taskId, note: { ...note, url: link(note.id) }, url: r.url } };
        break;
      }
      case "tasks.update": {
        const fields = Object.keys(b).filter((k) => k !== "completed");
        const r = fields.length
          ? await run("update_task", { taskId: args.id, ...Object.fromEntries(fields.map((k) => [k, b[k]])), ...(typeof b.completed === "boolean" ? { done: b.completed } : {}) })
          : await run("complete_task", { taskId: args.id, done: b.completed !== false });
        const q = queued(r);
        if (q) {
          answer = q;
          break;
        }
        answer = { status: 200, body: { id: r.taskId, completed: r.done, dueDate: r.dueDate, dueTime: r.dueTime, priority: r.priority, remindAt: r.remindAt } };
        break;
      }
      case "webhooks.create": {
        const chosen = Array.isArray(b.places) ? [...new Set(b.places)].flatMap((id) => placesFor(places, id || "none")) : places;
        answer = { status: 201, body: await createForCaller(ctx, { owner, scopes: reach.scopes, device: asker.device }, profile, places, chosen, { url: str(b.url), events: b.events as string[], requestKey, again: known === true }), ...(known ? { replayed: true } : {}) };
        break;
      }
      case "webhooks.delete":
        answer = { status: 200, body: await removeForCaller(ctx, owner, args.id ?? "") };
        break;
      default: {
        if (!route) fail("not_found", "There's no such endpoint.");
        const r = await run(route.tool, { ...b, ...args.ids });
        answer = queued(r) && !r.updated ? queued(r)! : { status: r.proposed || r.status === "queued" ? 202 : (route.status ?? 200), body: r };
      }
    }
    // (An answer with something shown only once isn't kept: a retry with the key gets a new one for the same change.)
    const secret = args.route === "webhooks.create" || (route && TOOL_BY_NAME.get(route.tool)?.secretAnswer);
    if (kept && !known) await keepRequest(ctx, asker, kept, secret ? { requestKey } : { answer });
    const did = route?.tool ?? ACTIVITY[args.route as RouteName];
    if ("clientId" in row && did) await noteActivity(ctx, row, did, [answer.body.id, answer.body.noteId].filter((x): x is string => typeof x === "string").slice(0, 1));
    await touch(ctx, asker);
    return answer;
  },
});

/** Drops kept answers older than a day (hourly). */
export const sweep = internalMutation({
  args: {},
  handler: async (ctx) => {
    const old = await ctx.db
      .query("apiRequests")
      .withIndex("by_created", (q) => q.lt("createdAt", Date.now() - DAY))
      .take(500);
    for (const r of old) await ctx.db.delete(r._id);
    return old.length;
  },
});
