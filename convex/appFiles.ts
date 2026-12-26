// Files a connected app or an API token adds to a note (MCP add_file, start_upload, finish_upload; REST /files).
//
//   from a link:    Folevi downloads its own copy (lib/apps/download.ts) and puts it in the note.
//   the file:       start_upload gives a one-time address in Folevi's storage; the app sends the bytes there, then
//                   finish_upload puts the file in the note. The bytes never pass through the app's messages.
//
// Either way the bytes go through what the app itself uses (files.ts): the real type, size limits, picture metadata
// taken out, the storage plan. Finding the note and placing the file run as the person, through the same checks as
// every other app write; with "Ask me before changes are made to existing notes" the file waits in Changes.
import { ConvexError, v } from "convex/values";
import { ulid, SCHEMA_VERSION, rankBetween, type WireBlock } from "@folevi/editor-schema";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { ActionCtx, MutationCtx } from "./_generated/server";
import { internalMutation } from "./lib/functions";
import { finalizeFor, generateUploadUrlAs } from "./files";
import { assertWritable, getDocumentByPublicId } from "./lib/auth";
import { makeChanges } from "./lib/apps/edit";
import { download } from "./lib/apps/download";
import { editable, str, type AppWrite } from "./lib/apps/types";
import { vCaller, type Caller } from "./lib/apps/caller";
import { dropUnusedFile } from "./lib/apps/unusedFiles";
import { applyAsApp, claimWrite, contextOf, earlierWrite, keepWrite, link, opId } from "./mcp";
import { keepRequest, keptRequest, touch, type Kept } from "./restApi";
import { tokenContext } from "./apiTokens";
import { failE2ee, isSealed } from "./lib/e2ee/state";
import { fail } from "./lib/errors";
import { MAX_FILE_BYTES, MAX_IMAGE_BYTES, safeFilename } from "./lib/images";
import { liveBlocks, toWireBlock } from "./lib/documents";
import { snapshot } from "./documents";

type Args = Record<string, unknown>;
type Answer = Record<string, unknown>;

/** The note a file goes into: one the connection may change, where the server can put files. */
async function noteFor(w: Pick<AppWrite, "ctx" | "reach" | "profile" | "places">, a: Args): Promise<Doc<"documents">> {
  await assertWritable(w.ctx, w.profile);
  const doc = await editable(w.ctx, w, str(a.noteId));
  if (isSealed(doc)) failE2ee("e2ee_unavailable", "Apps can't add files to encrypted notes. Add it in Folevi.");
  if (typeof a.afterLineId === "string") {
    const line = (await liveBlocks(w.ctx, doc._id)).some((b) => b.blockId === a.afterLineId);
    if (!line) fail("not_found", `There's no line "${str(a.afterLineId)}" in this note.`);
    if (a.asCover === true) fail("invalid_argument", "Use afterLineId or asCover, not both.");
  }
  return doc;
}

/** Before any bytes move: the request is allowed, new, within limits, and its note can take a file. */
export const begin = internalMutation({
  args: { caller: vCaller, tool: v.string(), args: v.any(), requestKey: v.string() },
  handler: async (ctx, { caller, tool, args, requestKey }): Promise<{ repeated: Answer } | { profileId: Id<"profiles"> }> => {
    const w = await contextOf(ctx, caller);
    if (!w.reach.scopes.includes("notes:edit") || w.reach.createOnly) fail("forbidden", "This connection may not add files to notes.");
    const earlier = await claimWrite(ctx, caller, requestKey);
    if (earlier) return { repeated: earlier };
    await noteFor({ ctx, ...w }, args as Args);
    if (tool === "finish_upload") {
      await ownIntent(ctx, str((args as Args).uploadId), w.writer.device);
      if (!ctx.db.system.normalizeId("_storage", str((args as Args).storageId))) fail("invalid_argument", "That storageId isn't one the upload address gave.");
    }
    return { profileId: w.profile._id };
  },
});

/** An upload this same connection started, not finished and still open. */
async function ownIntent(ctx: MutationCtx, id: string, device: string): Promise<Doc<"uploadIntents">> {
  const intentId = ctx.db.normalizeId("uploadIntents", id);
  const intent = intentId ? await ctx.db.get(intentId) : null;
  if (!intent || intent.app !== device || intent.consumedAt || intent.expiresAt < Date.now()) fail("not_found", "That upload isn't open anymore. Start a new one.");
  return intent;
}

/** A place in Folevi's storage for a file of this size, for the note (start_upload, and a downloaded link). */
export const intent = internalMutation({
  args: { caller: vCaller, noteId: v.string(), filename: v.string(), size: v.number(), mimeType: v.string() },
  handler: async (ctx, a): Promise<{ uploadUrl: string; intentId: string }> => await openIntent(ctx, a.caller, a),
});

async function openIntent(ctx: MutationCtx, caller: Caller, a: { noteId: string; filename: string; size: number; mimeType: string }) {
  const w = await contextOf(ctx, caller);
  const doc = await noteFor({ ctx, ...w }, { noteId: a.noteId });
  const image = /^image\/(png|jpe?g|gif|webp)$/i.test(a.mimeType);
  return await generateUploadUrlAs(ctx, w.profile, { documentId: doc.publicId, filename: a.filename, size: a.size, mimeType: a.mimeType, kind: image ? "image" : "file", app: w.writer.device });
}

/** start_upload: allowed, counted and remembered like any other write. */
export const start = internalMutation({
  args: { caller: vCaller, args: v.any(), requestKey: v.string() },
  handler: async (ctx, { caller, args, requestKey }): Promise<Answer> => {
    await claimWrite(ctx, caller, requestKey);
    return await startUpload(ctx, caller, args as Args, requestKey);
  },
});

/** Opens an upload for a caller whose request was counted already. */
export async function startUpload(ctx: MutationCtx, caller: Caller, a: Args, requestKey: string): Promise<Answer> {
  const w = await contextOf(ctx, caller);
  if (!w.reach.scopes.includes("notes:edit") || w.reach.createOnly) fail("forbidden", "This connection may not add files to notes.");
  const mimeType = str(a.mimeType) || "application/octet-stream";
  const opened = await openIntent(ctx, caller, { noteId: str(a.noteId), filename: str(a.filename), size: Number(a.size), mimeType });
  const answer = {
    uploadId: opened.intentId,
    uploadUrl: opened.uploadUrl,
    method: "POST",
    headers: { "Content-Type": mimeType },
    expiresInSeconds: 600,
    next: "Send the file's bytes to uploadUrl with that method and header. The answer has a storageId. Then call finish_upload with uploadId and storageId.",
  };
  // (The address is a key to one upload: it isn't kept with the request.)
  await keepWrite(ctx, caller, { tool: "start_upload", requestKey, result: null, targets: [str(a.noteId)] });
  return answer;
}

/**
 * The file into the note, as a line of its own or as its cover, and the request remembered. Bytes take a while to
 * arrive, so the same request may have come again and finished meanwhile: then this file goes, and its answer stands.
 */
export const place = internalMutation({
  args: { caller: vCaller, tool: v.string(), args: v.any(), requestKey: v.string(), kept: v.optional(v.object({ key: v.string(), requestHash: v.string() })), fileId: v.string(), from: v.optional(v.string()) },
  handler: async (ctx, { caller, tool, args, requestKey, kept, fileId, from }): Promise<{ answer: Answer; repeated: boolean }> => {
    const a = args as Args;
    const w = await contextOf(ctx, caller);
    const doc = await noteFor({ ctx, ...w }, a);
    const done = "tokenId" in caller ? await keptAnswer(ctx, kept) : (await earlierWrite(ctx, requestKey)).answer;
    if (done) {
      await dropUnusedFile(ctx, doc, fileId);
      return { answer: done, repeated: true };
    }
    const file = await ctx.db
      .query("files")
      .withIndex("by_public_id", (q) => q.eq("publicId", fileId))
      .unique();
    if (!file || file.documentId !== doc._id) fail("not_found", "That file isn't in this note.");
    const image = file.kind === "image";
    // Placed once per request (it's remembered below in the same step), so its operations have ids of their own.
    const key = ulid();
    const about = { fileId, name: file.filename, mimeType: file.mimeType, size: file.size, ...(image ? { markdown: `![](folevi-file:${fileId})` } : { markdown: `[${file.filename}](folevi-file:${fileId})` }) };
    let result: Answer;
    if (a.asCover === true) {
      if (!image) fail("invalid_argument", "A cover has to be a picture.");
      await snapshot(ctx, doc, w.profile._id, w.writer.reason);
      await applyAsApp(ctx, w.profile, w.writer.device, [{ opId: opId(key, 0), kind: "document.update", documentId: doc.publicId, patch: { cover: { kind: "image", value: fileId } }, baseRevision: null }]);
      result = { noteId: doc.publicId, title: doc.title || "Untitled", file: about, cover: true, url: link(doc.publicId) };
    } else {
      const rows = (await liveBlocks(ctx, doc._id)).map(toWireBlock);
      const after = typeof a.afterLineId === "string" ? rows.find((r) => r.id === a.afterLineId) : undefined;
      if (a.afterLineId !== undefined && !after) fail("conflict", "The note changed while the file was on its way. Read it again and add the file again.");
      const siblings = rows.filter((r) => r.parentId === (after?.parentId ?? null)).sort((x, y) => (x.rank < y.rank ? -1 : 1));
      const prev = after ?? siblings[siblings.length - 1];
      const next = after ? siblings[siblings.indexOf(after) + 1] : undefined;
      const block: WireBlock = {
        id: ulid(),
        type: image ? "image" : "file",
        parentId: after?.parentId ?? null,
        rank: rankBetween(prev?.rank ?? null, next?.rank ?? null),
        schemaVersion: SCHEMA_VERSION,
        text: [],
        props: image ? { fileId, alt: str(a.alt).slice(0, 500), caption: str(a.caption).slice(0, 500), ...(file.width && file.height ? { naturalWidth: file.width, naturalHeight: file.height } : {}) } : { fileId, name: file.filename, size: file.size, mimeType: file.mimeType },
      };
      const made = await makeChanges({ ctx, ...w, requestKey: key }, doc, rows, { writes: [{ block, base: null, fields: ["content", "position"] }], deletes: [] }, { addedFile: fileId });
      result = { ...made, file: about, ...("proposed" in made ? {} : { lineId: block.id }) };
    }
    if (from) result = { ...result, from };
    await keepWrite(ctx, caller, { tool, requestKey, result, targets: [doc.publicId, ...(from ? [from] : [])] });
    if ("tokenId" in caller) {
      const { token } = await tokenContext(ctx, caller.tokenId);
      if (kept) await keepRequest(ctx, token, kept, { answer: { status: result.proposed ? 202 : 201, body: result } });
      await touch(ctx, token);
    }
    return { answer: result, repeated: false };
  },
});

async function keptAnswer(ctx: MutationCtx, kept: Kept | undefined): Promise<Answer | null> {
  const row = kept ? await keptRequest(ctx, kept) : null;
  return row ? (JSON.parse(row.body) as Answer) : null;
}

/** A file that wasn't placed, or whose change (`proposalId`) won't be made: it goes, unless the note could still show it. */
export const discard = internalMutation({
  args: { noteId: v.string(), fileId: v.string(), proposalId: v.optional(v.string()) },
  handler: async (ctx, { noteId, fileId, proposalId }) => {
    const doc = await getDocumentByPublicId(ctx, noteId);
    if (doc) await dropUnusedFile(ctx, doc, fileId, proposalId);
  },
});

/** add_file and finish_upload: bytes from a link or already sent, checked, kept and placed. */
export async function addFile(ctx: ActionCtx, caller: Caller, tool: "add_file" | "finish_upload", args: Args, requestKey: string, kept?: Kept): Promise<{ answer: Answer; repeated: boolean }> {
  const begun = await ctx.runMutation(internal.appFiles.begin, { caller, tool, args, requestKey });
  if ("repeated" in begun) return { answer: begun.repeated, repeated: true };
  let intentId = str(args.uploadId);
  let storageId = str(args.storageId) as Id<"_storage">;
  let from: string | undefined;
  if (tool === "add_file") {
    const got = await download(str(args.url), Math.max(MAX_FILE_BYTES, MAX_IMAGE_BYTES));
    from = got.host;
    const filename = safeFilename(str(args.filename) || got.filename);
    const opened = await ctx.runMutation(internal.appFiles.intent, { caller, noteId: str(args.noteId), filename, size: got.bytes.length, mimeType: got.mimeType });
    intentId = opened.intentId;
    storageId = await ctx.storage.store(new Blob([got.bytes as Uint8Array<ArrayBuffer>], { type: got.mimeType }));
  }
  const sha256 = typeof args.sha256 === "string" ? args.sha256 : undefined;
  const file = await finalizeFor(ctx, begun.profileId, { intentId, storageId, ...(sha256 ? { sha256 } : {}) });
  try {
    return await ctx.runMutation(internal.appFiles.place, { caller, tool, args, requestKey, ...(kept ? { kept } : {}), fileId: file.fileId, ...(from ? { from } : {}) });
  } catch (e) {
    // Refused, so nothing was placed (any other failure may have been after the file was).
    if (e instanceof ConvexError) await ctx.runMutation(internal.appFiles.discard, { noteId: str(args.noteId), fileId: file.fileId });
    throw e;
  }
}
