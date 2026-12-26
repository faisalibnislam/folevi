import { v } from "convex/values";
import { action, internalAction, internalQuery, query } from "./_generated/server";
import { internalMutation, mutation } from "./lib/functions";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { ActionCtx, MutationCtx, QueryCtx } from "./_generated/server";
import { ulid } from "@folevi/editor-schema";
import {
  accessAtLeast,
  assertWritable,
  documentAccess,
  isScheduledForDeletion,
  membership,
  memberLevel,
  requireDocument,
  requireProfile,
  requireWorkspace,
  resolveScope,
  memberAtLeast,
} from "./lib/auth";
import { fail } from "./lib/errors";
import { adjustStorageUsed, assertStorageFor, storageChargeFor } from "./lib/entitlements";
import {
  insertScoped,
  personalScope,
  sameScope,
  scopeOfRow,
  vScopeArg,
  workspaceScope,
  type Scope,
  type ScopeArg,
} from "./lib/scope";
import { vImagePalette } from "./lib/validators";
import { consume } from "./lib/rateLimit";
import {
  MAX_FILE_BYTES,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_PIXELS,
  safeFilename,
  sameBytes,
  sniff,
  sniffAudio,
  stripImageMetadata,
} from "./lib/images";
import { toHex } from "./lib/crypto";
import { signFileUrl as sign } from "./lib/fileUrls";
import { bump } from "./lib/metrics";
import { MAX_IDENTITY_IMAGE_BYTES } from "./lib/identityImages";
import { FileCopies } from "./lib/fileCopies";
import { MAX_ATTACHMENT_UPLOAD } from "./lib/ai/attachments";
import { ATTACHMENTS_OFF } from "./lib/ai/attachmentFiles";
import { aiPrefsOf } from "./lib/ai/prefs";
import { failE2ee, requirePlainWrite } from "./lib/e2ee/state";

const INTENT_TTL_MS = 10 * 60_000;
/**
 * An import's attachment may be bigger than a file added in the editor (Apple Notes hands over files of any
 * size). Past MAX_FILE_BYTES, finalize never holds the bytes: it checks the size and checksum the storage
 * recorded and reads only the start to tell the type (finalizeLarge). Its intent lasts long enough for a slow upload.
 */
export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024 * 1024;
const LARGE_INTENT_TTL_MS = 3 * 60 * 60_000;
/** How much earlier than its intent an upload's bytes may seem to be stored (clocks, not order: the address comes from the intent). */
const UPLOAD_CLOCK_SLACK_MS = 60_000;
const vKind = v.union(
  v.literal("image"),
  v.literal("file"),
  v.literal("audio"),
  v.literal("avatar"),
  v.literal("logo"),
  v.literal("cover"),
  v.literal("attachment"),
);

function maxBytesFor(kind: Doc<"uploadIntents">["kind"]): number {
  if (kind === "attachment") return MAX_ATTACHMENT_UPLOAD;
  return kind === "file" || kind === "audio"
    ? MAX_FILE_BYTES
    : kind === "avatar" || kind === "logo"
      ? MAX_IDENTITY_IMAGE_BYTES
      : MAX_IMAGE_BYTES;
}

/**
 * Step 1: authorize and issue a short-lived upload URL. Every file belongs to exactly one scope and counts
 * toward that scope's storage only: a page attachment to the page's scope; a profile picture to your
 * Personal; a workspace logo to that workspace; anything else to `scope`. An AI chat attachment goes to
 * the conversation's scope (`scope`), is never a page's, and only its uploader can open it.
 */
export async function generateUploadUrlAs(ctx: MutationCtx, profile: Doc<"profiles">, args: { scope?: ScopeArg; documentId?: string; filename: string; size: number; mimeType: string; kind: Doc<"uploadIntents">["kind"]; forImport?: boolean; app?: string }) {
  await assertWritable(ctx, profile);
  // Uploading into a page needs write access to that page, and the file belongs to the page's scope,
  // so someone a page was shared with ("Can edit") can add images to it without being in its
  // workspace (or being its Personal's owner). Uploads not tied to a page need to be able to edit there.
  let scope: Scope;
  let documentId: Id<"documents"> | undefined;
  if (args.kind === "avatar" || args.kind === "logo") {
    // Profile pictures and workspace logos are never page attachments; the server decides where they live.
    if (args.documentId)
      fail("invalid_argument", "Profile pictures and logos can't be attached to a page.");
    if (args.kind === "avatar") {
      // Your profile picture is a Personal file (it counts toward your personal storage).
      scope = personalScope(profile._id);
    } else {
      if (args.scope?.kind !== "workspace")
        fail("invalid_argument", "Logos belong to a workspace.");
      scope = workspaceScope(
        (await requireWorkspace(ctx, profile, args.scope.workspaceId, "admin")).workspace._id,
      );
    }
  } else if (args.kind === "attachment") {
    if (args.documentId) fail("invalid_argument", "Chat attachments aren't added to a page.");
    if (!args.scope) fail("invalid_argument", "Say where the file goes.");
    if (profile.aiEnabled === false) fail("forbidden", "Foli AI is turned off in your settings.");
    if (!aiPrefsOf(profile).attachments) fail("forbidden", ATTACHMENTS_OFF);
    scope = (await resolveScope(ctx, profile, args.scope, "edit")).scope;
  } else if (args.documentId) {
    const { doc } = await requireDocument(ctx, profile, args.documentId, "write");
    // A sealed note's files are uploaded sealed (e2ee.files.generateUploadUrl).
    await requirePlainWrite(ctx, doc);
    scope = scopeOfRow(doc);
    if (scope.kind === "workspace") {
      const owner = await ctx.db.get(scope.workspaceId);
      if (!owner || owner.status !== "active") fail("not_found", "Workspace not found.");
    }
    documentId = doc._id;
  } else {
    if (!args.scope) fail("invalid_argument", "Say where the file goes.");
    scope = (await resolveScope(ctx, profile, args.scope, "edit")).scope;
  }
  const forImport = args.forImport === true && (args.kind === "image" || args.kind === "file");
  await consume(ctx, args.app ? "appUpload" : forImport ? "importUpload" : "upload", profile._id);
  const max = forImport && args.kind === "file" ? MAX_IMPORT_FILE_BYTES : maxBytesFor(args.kind);
  if (!Number.isFinite(args.size) || args.size <= 0 || args.size > max)
    fail("invalid_argument", `Files can be up to ${Math.round(max / 1024 / 1024)} MB.`);
  // Under the scope's own rule (lib/entitlements.ts): the owner's free pool, the uploader's own quota in a
  // paid workspace (a guest's: the page owner's), or an admin's override.
  const storageProblem = await assertStorageFor(ctx, scope, args.size, profile._id, documentId);
  if (storageProblem) fail("quota_exceeded", storageProblem);
  const intentId = await insertScoped(ctx, "uploadIntents", scope, {
    profileId: profile._id,
    documentId,
    kind: args.kind,
    filename: safeFilename(args.filename),
    declaredSize: args.size,
    declaredMime: args.mimeType.slice(0, 100),
    ...(args.app ? { app: args.app } : {}),
    createdAt: Date.now(),
    expiresAt: Date.now() + (args.size > MAX_FILE_BYTES ? LARGE_INTENT_TTL_MS : INTENT_TTL_MS),
  });
  return { uploadUrl: await ctx.storage.generateUploadUrl(), intentId: intentId as string };
}

export const generateUploadUrl = mutation({
  args: {
    scope: v.optional(vScopeArg),
    documentId: v.optional(v.string()),
    filename: v.string(),
    size: v.number(),
    mimeType: v.string(),
    kind: vKind,
    /** Made by an import (Settings > Import, Apple Notes): its own upload budget, and files past MAX_FILE_BYTES. */
    forImport: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    return await generateUploadUrlAs(ctx, await requireProfile(ctx), args);
  },
});

export const intentForFinalize = internalQuery({
  args: { intentId: v.id("uploadIntents"), storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const intent = await ctx.db.get(args.intentId);
    const meta = await ctx.db.system.get(args.storageId);
    return { intent, meta, held: await isStorageReferenced(ctx, args.storageId) };
  },
});

/** Whether stored bytes are already a file's (or a version's): finalize never takes or deletes those. */
export const storageHeld = internalQuery({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, args) => await isStorageReferenced(ctx, args.storageId),
});

export const commitFile = internalMutation({
  args: {
    intentId: v.id("uploadIntents"),
    profileId: v.id("profiles"),
    storageId: v.id("_storage"),
    mimeType: v.string(),
    size: v.number(),
    sha256: v.string(),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    kind: vKind,
  },
  handler: async (ctx, args) => {
    const intent = await ctx.db.get(args.intentId);
    if (
      !intent ||
      intent.consumedAt ||
      intent.profileId !== args.profileId ||
      intent.expiresAt < Date.now()
    )
      fail("expired", "Upload expired. Try again.");
    // Bytes a file already holds are that file's: an upload never becomes a second claim on them.
    if (await isStorageReferenced(ctx, args.storageId)) fail("expired", "Upload expired. Try again.");
    // The note was sealed between the upload URL and now: its files are sealed only (docs/E2EE_DESIGN.md §5.7).
    const forDoc = intent.documentId ? await ctx.db.get(intent.documentId) : null;
    // A note's file belongs to the note's place, which may have changed while it uploaded (convex/moves.ts).
    const scope = scopeOfRow(forDoc ?? intent);
    // (Except a plain image or file made on purpose for its published copy, docs/E2EE_DESIGN.md §9.3.)
    if (forDoc?.sealedAt !== undefined && !intent.forPublish) failE2ee("e2ee_required");
    const storageProblem = await assertStorageFor(
      ctx,
      scope,
      args.size,
      args.profileId,
      intent.documentId,
    );
    if (storageProblem) fail("quota_exceeded", storageProblem);
    await ctx.db.patch(intent._id, { consumedAt: Date.now() });
    // In a team workspace, whose per-person storage it counts against (kept on the file for when it's deleted).
    const chargedTo =
      scope.kind === "workspace"
        ? await storageChargeFor(ctx, scope.workspaceId, args.profileId, intent.documentId)
        : undefined;
    const publicId = ulid();
    await insertScoped(ctx, "files", scope, {
      publicId,
      storageId: args.storageId,
      documentId: intent.documentId,
      uploadedBy: args.profileId,
      chargedTo,
      filename: intent.filename,
      mimeType: args.mimeType,
      size: args.size,
      sha256: args.sha256,
      kind: args.kind,
      width: args.width,
      height: args.height,
      status: "ready",
      createdAt: Date.now(),
      ...(intent.forPublish ? { publishedCopy: true } : {}),
    });
    await adjustStorageUsed(ctx, scope, args.size, chargedTo);
    await bump(ctx, "storage_bytes", args.size);
    return publicId;
  },
});

export const currentProfileId = internalQuery({
  args: {},
  handler: async (ctx) => (await requireProfile(ctx))._id,
});

/** The storage's SHA-256 (base64, as `_storage` keeps it) as hex. */
export function storedSha256Hex(b64: string): string {
  const bin = atob(b64);
  let out = "";
  for (let i = 0; i < bin.length; i++) out += bin.charCodeAt(i).toString(16).padStart(2, "0");
  return out;
}

/** The first bytes of a stored file (enough to tell its type), read without loading the rest. */
async function headOf(ctx: { storage: { getUrl(id: Id<"_storage">): Promise<string | null> } }, storageId: Id<"_storage">, bytes = 4096): Promise<Uint8Array> {
  const url = await ctx.storage.getUrl(storageId);
  if (!url) return new Uint8Array();
  const res = await fetch(url, { headers: { Range: `bytes=0-${bytes - 1}` } });
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let have = 0;
  while (have < bytes) {
    const { value, done } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    have += value.length;
  }
  await reader.cancel().catch(() => undefined);
  const out = new Uint8Array(Math.min(have, bytes));
  let at = 0;
  for (const c of chunks) {
    const part = c.subarray(0, out.length - at);
    out.set(part, at);
    at += part.length;
    if (at >= out.length) break;
  }
  return out;
}

export interface Finalized {
  fileId: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  size: number;
}

/**
 * Step 2: verify the uploaded bytes. Sniffs the real type, enforces limits, checks the client
 * checksum, strips image metadata (re-storing a clean copy), and records the file.
 * Without a checksum (an app that can't work one out), the size it declared is what's checked.
 */
export async function finalizeFor(ctx: ActionCtx, profileId: Id<"profiles">, args: { intentId: string; storageId: Id<"_storage">; sha256?: string }): Promise<Finalized> {
  const intentId = args.intentId as Id<"uploadIntents">;
  const { intent, meta, held } = await ctx.runQuery(internal.files.intentForFinalize, {
    intentId,
    storageId: args.storageId,
  });
  // The storage id comes from the caller, so it may name anything stored. Refused uploads are cleaned up
  // only when the bytes can be this upload's own: stored after the caller's own intent was made, and not
  // held by a file (checked again at the last moment). Anything else is left as it is; bytes nothing
  // holds go with the daily sweep (sweepOrphanedStorage).
  const discard = async (): Promise<void> => {
    const own = intent !== null && intent.profileId === profileId && meta !== null && meta._creationTime >= intent.createdAt - UPLOAD_CLOCK_SLACK_MS;
    if (!own || (await ctx.runQuery(internal.files.storageHeld, { storageId: args.storageId }))) return;
    await ctx.storage.delete(args.storageId);
  };
  const reject = async (message: string): Promise<never> => {
    await discard();
    fail("unsupported_file", message);
  };
  if (
    !intent ||
    intent.profileId !== profileId ||
    intent.consumedAt ||
    intent.expiresAt < Date.now() ||
    !meta ||
    // Bytes a file already holds are never taken as a new upload.
    held
  )
    return await reject("Upload expired. Try again.");
  // Only an import's file is ever this big (generateUploadUrl): checked without holding its bytes.
  if (intent.kind === "file" && intent.declaredSize > MAX_FILE_BYTES) {
    if (intent.declaredSize > MAX_IMPORT_FILE_BYTES || meta.size !== intent.declaredSize) return await reject("The file size didn't match.");
    const stored = storedSha256Hex(meta.sha256);
    // (A file this big is hashed on the device only when it can be: "unchecked" leaves the storage's own check.)
    if (args.sha256 !== undefined && args.sha256 !== "unchecked" && stored !== args.sha256.toLowerCase()) return await reject("The file was damaged during upload. Try again.");
    const head = await headOf(ctx, args.storageId);
    const sniffedLarge = sniffAudio(head) ? ({ kind: "file", mime: sniffAudio(head)! } as const) : sniff(head);
    const mimeType = sniffedLarge.kind === "image" ? "application/octet-stream" : sniffedLarge.mime;
    const fileId: string = await ctx.runMutation(internal.files.commitFile, {
      intentId,
      profileId,
      storageId: args.storageId,
      mimeType,
      size: meta.size,
      sha256: stored,
      kind: "file",
    });
    return { fileId, mimeType, width: null, height: null, size: meta.size };
  }
  const blob = await ctx.storage.get(args.storageId);
  if (!blob) return await reject("Upload not found.");
  let bytes = new Uint8Array(await blob.arrayBuffer());
  const max = maxBytesFor(intent.kind);
  if (bytes.length > max || bytes.length !== intent.declaredSize)
    return await reject("The file size didn't match.");
  const serverHash = toHex(await crypto.subtle.digest("SHA-256", bytes));
  if (args.sha256 !== undefined && args.sha256.toLowerCase() !== serverHash)
    return await reject("The file was damaged during upload. Try again.");
  // Audio recordings are checked against the audio formats browsers record and play; nothing else passes.
  // A chat attachment may be a recording too (anything else it is, it's checked when it's sent).
  const audioMime = intent.kind === "audio" || intent.kind === "attachment" ? sniffAudio(bytes) : null;
  if (intent.kind === "audio" && !audioMime)
    return await reject("Recordings must be WebM, Ogg, MP4, WAV or MP3 audio.");
  const sniffed = audioMime
    ? ({ kind: "file", mime: audioMime, risky: false } as const)
    : sniff(bytes);
  const wantsImage = intent.kind !== "file" && intent.kind !== "audio" && intent.kind !== "attachment";
  if (wantsImage && sniffed.kind !== "image")
    return await reject("Images must be PNG, JPEG, GIF or WebP.");
  let storageId = args.storageId;
  let width: number | undefined;
  let height: number | undefined;
  if (sniffed.kind === "image") {
    width = sniffed.width;
    height = sniffed.height;
    if (width && height && width * height > MAX_IMAGE_PIXELS)
      return await reject("That image is too large.");
    if (!width || !height)
      return await reject("That image couldn't be read. Try exporting it again as PNG or JPEG.");
    const stripped = stripImageMetadata(sniffed.mime, bytes);
    if (!sameBytes(stripped, bytes)) {
      storageId = await ctx.storage.store(
        new Blob([stripped as Uint8Array<ArrayBuffer>], { type: sniffed.mime }),
      );
      await discard();
      bytes = stripped as Uint8Array<ArrayBuffer>;
    }
  }
  const finalHash = toHex(await crypto.subtle.digest("SHA-256", bytes));
  const fileId: string = await ctx.runMutation(internal.files.commitFile, {
    intentId,
    profileId,
    storageId,
    mimeType: sniffed.mime,
    size: bytes.length,
    sha256: finalHash,
    width,
    height,
    kind: intent.kind === "file" && sniffed.kind === "image" ? "image" : intent.kind,
  });
  return {
    fileId,
    mimeType: sniffed.mime,
    width: width ?? null,
    height: height ?? null,
    size: bytes.length,
  };
}

export const finalize = action({
  args: { intentId: v.string(), storageId: v.id("_storage"), sha256: v.string() },
  handler: async (ctx, args): Promise<Finalized> => await finalizeFor(ctx, await ctx.runQuery(internal.files.currentProfileId, {}), args),
});

/**
 * A file not attached to a page: its Personal's owner, or a member of its workspace, may see it (a
 * workspace scheduled for deletion: only its owner). An export ZIP only ever goes to the person it was
 * made for (a workspace export holds everything its admin could see, restricted pages included), and an
 * AI chat attachment only to the person who attached it.
 */
async function canSeeLooseFile(
  ctx: QueryCtx,
  profile: Doc<"profiles">,
  file: Doc<"files">,
): Promise<boolean> {
  if (file.kind === "export") return file.uploadedBy === profile._id;
  if (file.kind === "attachment" && file.uploadedBy !== profile._id) return false;
  const scope = scopeOfRow(file);
  if (scope.kind === "personal") return scope.profileId === profile._id;
  const workspace = await ctx.db.get(scope.workspaceId);
  if (!workspace || workspace.status === "deleting") return false;
  const m = await membership(ctx, profile._id, scope.workspaceId);
  if (!m) return false;
  return !isScheduledForDeletion(workspace) || memberLevel(m) === "owner";
}

/** …and its Personal's owner, or a workspace member who can edit (not while it's closing), may change it. */
async function canEditLooseFile(
  ctx: QueryCtx,
  profile: Doc<"profiles">,
  file: Doc<"files">,
): Promise<boolean> {
  if (file.kind === "export" || file.kind === "attachment") return false;
  const scope = scopeOfRow(file);
  if (scope.kind === "personal") return scope.profileId === profile._id;
  const workspace = await ctx.db.get(scope.workspaceId);
  if (!workspace || workspace.status === "deleting" || isScheduledForDeletion(workspace))
    return false;
  const m = await membership(ctx, profile._id, scope.workspaceId);
  return memberAtLeast(m, "edit");
}

/** How far a client's clock may run ahead of the server's when it asks for file links. */
const MAX_CLOCK_SKEW_MS = 5 * 60_000;

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Saves the page and text colours picked (in the browser) from a note theme image. Only colours are
 * accepted (six-digit hex values and a tone), and only by someone who can edit the note it belongs to.
 */
export const setPalette = mutation({
  args: { fileId: v.string(), palette: vImagePalette },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    const file = await ctx.db
      .query("files")
      .withIndex("by_public_id", (q) => q.eq("publicId", args.fileId))
      .unique();
    if (!file || file.status !== "ready" || (file.kind !== "cover" && file.kind !== "image"))
      fail("not_found", "File not found.");
    // A sealed file's palette lives in its sealed details (e2ee.files.updateMeta).
    if (file.sealed) failE2ee("e2ee_required");
    if (file.documentId) {
      const doc = await ctx.db.get(file.documentId);
      if (!doc || !accessAtLeast(await documentAccess(ctx, profile, doc), "write"))
        fail("not_found", "File not found.");
    } else if (!(await canEditLooseFile(ctx, profile, file))) fail("not_found", "File not found.");
    const p = args.palette;
    const lower = (list: string[] | undefined) => list?.map((c) => c.toLowerCase());
    const colours = [
      p.paper,
      p.ink,
      p.paperDark,
      p.inkDark,
      p.accent,
      p.accentDark,
      ...(p.text ?? []),
      ...(p.textDark ?? []),
      ...(p.highlight ?? []),
      ...(p.highlightDark ?? []),
    ].filter((c): c is string => c !== undefined);
    if (!colours.every((c) => HEX.test(c))) fail("invalid_argument", "Colors must be #rrggbb.");
    if (
      (p.text && p.text.length !== 5) ||
      (p.textDark && p.textDark.length !== 5) ||
      (p.highlight && p.highlight.length !== 4) ||
      (p.highlightDark && p.highlightDark.length !== 4)
    )
      fail("invalid_argument", "Unexpected palette size.");
    if (p.names && (p.names.length !== 5 || !p.names.every((n) => /^[A-Za-z ]{1,20}$/.test(n))))
      fail("invalid_argument", "Unexpected color names.");
    // Convex values can't hold undefined: drop the fields this palette doesn't have.
    const palette = Object.fromEntries(
      Object.entries({
        paper: p.paper.toLowerCase(),
        ink: p.ink.toLowerCase(),
        paperDark: p.paperDark.toLowerCase(),
        inkDark: p.inkDark.toLowerCase(),
        tone: p.tone,
        accent: p.accent?.toLowerCase(),
        accentDark: p.accentDark?.toLowerCase(),
        text: lower(p.text),
        textDark: lower(p.textDark),
        names: p.names,
        highlight: lower(p.highlight),
        highlightDark: lower(p.highlightDark),
      }).filter(([, v]) => v !== undefined),
    ) as Doc<"files">["palette"];
    await ctx.db.patch(file._id, { palette });
    return null;
  },
});

/** Short-lived signed URLs served by our HTTP action with safe headers (never the raw storage URL). */
export const urls = query({
  args: { fileIds: v.array(v.string()), now: v.number() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const site = process.env.CONVEX_SITE_URL ?? "";
    // Round expiry to the hour so the query result is cacheable and stable for re-renders. The client's
    // clock is only trusted up to a few minutes ahead of the server's: a link never lasts more than ~2 hours.
    const now = Math.min(args.now, Date.now() + MAX_CLOCK_SKEW_MS);
    const exp = Math.floor(now / 3_600_000) * 3_600_000 + 2 * 3_600_000;
    const out: Record<
      string,
      {
        url: string;
        mimeType: string;
        filename: string;
        size: number;
        width: number | null;
        height: number | null;
        palette: Doc<"files">["palette"] | null;
        /** A sealed file (docs/E2EE_DESIGN.md §6.8): the bytes behind `url` are ciphertext; the device opens them with this. */
        sealed?: Doc<"files">["sealed"];
      }
    > = {};
    for (const id of args.fileIds.slice(0, 200)) {
      const file = await ctx.db
        .query("files")
        .withIndex("by_public_id", (q) => q.eq("publicId", id))
        .unique();
      if (!file || file.status !== "ready") continue;
      let allowed: boolean;
      if (file.documentId) {
        const doc = await ctx.db.get(file.documentId);
        allowed = Boolean(doc && accessAtLeast(await documentAccess(ctx, profile, doc), "read"));
      } else allowed = await canSeeLooseFile(ctx, profile, file);
      if (!allowed) continue;
      const sig = await sign(`${file.publicId}:${exp}`);
      out[id] = {
        url: `${site}/files/${file.publicId}?exp=${exp}&sig=${sig}`,
        mimeType: file.mimeType,
        filename: file.filename,
        size: file.size,
        width: file.width ?? null,
        height: file.height ?? null,
        palette: file.palette ?? null,
        ...(file.sealed ? { sealed: file.sealed } : {}),
      };
    }
    return out;
  },
});

export const byPublicId = internalQuery({
  args: { fileId: v.string() },
  handler: async (ctx, args) =>
    await ctx.db
      .query("files")
      .withIndex("by_public_id", (q) => q.eq("publicId", args.fileId))
      .unique(),
});

// ---------------------------------------------------------------- pasted blocks

/** Kinds of file a pasted block can show. */
const PASTED_KINDS = new Set<Doc<"files">["kind"]>(["image", "file", "audio"]);

/**
 * Images, files and recordings in blocks pasted into another note: the new note gets file rows of its own,
 * so its readers can open them and deleting the original note for good doesn't take them away. Returns each
 * pasted file id's id in this note (left out: files this person can't open, which the blocks keep as they are).
 *
 * In the same Personal or workspace the row shares the original's stored bytes and adds nothing to storage
 * (`sharesBlob`; deleting either copy keeps the bytes the other uses, and whichever is left counts them). Into
 * another place (a workspace from Personal, another workspace, someone else's page) the file is copied and
 * counts toward that place's storage, like Duplicate's copies (FileCopies): one place's storage never holds
 * another's files.
 */
export const shareForPaste = mutation({
  args: { documentId: v.string(), fileIds: v.array(v.string()) },
  handler: async (ctx, args): Promise<Record<string, string>> => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    const { doc } = await requireDocument(ctx, profile, args.documentId, "write");
    if (doc.inTrash) fail("not_found", "Document not found.");
    const here = scopeOfRow(doc);
    const out: Record<string, string> = {};
    const elsewhere: string[] = [];
    const now = Date.now();
    for (const id of [...new Set(args.fileIds)].slice(0, 50)) {
      const f = await ctx.db
        .query("files")
        .withIndex("by_public_id", (q) => q.eq("publicId", id))
        .unique();
      if (!f || f.status !== "ready" || !f.documentId || !PASTED_KINDS.has(f.kind)) continue;
      if (f.documentId === doc._id) {
        out[id] = id;
        continue;
      }
      // Into or out of a sealed note: the file key is wrapped for the target note on the device (e2ee.files.rewrap).
      if (f.sealed || doc.sealedAt !== undefined) failE2ee("e2ee_device_only");
      const source = await ctx.db.get(f.documentId);
      if (!source || !accessAtLeast(await documentAccess(ctx, profile, source), "read")) continue;
      if (!sameScope(scopeOfRow(f), here)) {
        elsewhere.push(id);
        continue;
      }
      // Pasted here before: the same row again.
      const before = (
        await ctx.db
          .query("files")
          .withIndex("by_storage", (q) => q.eq("storageId", f.storageId))
          .take(50)
      ).find((r) => r.documentId === doc._id && r.status === "ready");
      if (before) {
        out[id] = before.publicId;
        continue;
      }
      const publicId = ulid();
      await insertScoped(ctx, "files", here, {
        publicId,
        storageId: f.storageId,
        documentId: doc._id,
        uploadedBy: f.uploadedBy,
        chargedTo: f.chargedTo,
        sharesBlob: true,
        filename: f.filename,
        mimeType: f.mimeType,
        size: f.size,
        sha256: f.sha256,
        kind: f.kind,
        width: f.width,
        height: f.height,
        palette: f.palette,
        status: "ready",
        createdAt: now,
      });
      out[id] = publicId;
    }
    if (elsewhere.length) {
      const copies = new FileCopies(ctx, profile);
      const blocks = await copies.blocks(elsewhere.map((fileId) => ({ id: fileId, type: "image", parentId: null, rank: "a", schemaVersion: 1, text: [], props: { fileId } })));
      blocks.forEach((b, i) => {
        const next = (b.props as { fileId?: string }).fileId;
        if (next && next !== elsewhere[i]) out[elsewhere[i]!] = next;
      });
      // Refused (the storage there is full): nothing is shared or copied, and the blocks keep their files.
      await copies.commit(doc);
    }
    return out;
  },
});

// ---------------------------------------------------------------- copies (lib/fileCopies.ts)

/**
 * Gives a copied note's file its own bytes: until this runs the copy's row shares the original's blob.
 * Copies the blob, then points the row at it (a row that's gone or changed meanwhile keeps nothing).
 */
export const copyBlob = internalAction({
  args: { fileId: v.id("files"), from: v.id("_storage") },
  handler: async (ctx, args) => {
    const blob = await ctx.storage.get(args.from);
    if (!blob) return null;
    const to = await ctx.storage.store(blob);
    const kept = await ctx.runMutation(internal.files.swapBlob, { fileId: args.fileId, from: args.from, to });
    if (!kept) await ctx.storage.delete(to);
    return null;
  },
});

export const swapBlob = internalMutation({
  args: { fileId: v.id("files"), from: v.id("_storage"), to: v.id("_storage") },
  handler: async (ctx, args) => {
    const file = await ctx.db.get(args.fileId);
    if (!file || file.storageId !== args.from) return false;
    await ctx.db.patch(file._id, { storageId: args.to });
    // The original was purged meanwhile: its bytes stayed for this copy, and nothing needs them now.
    if (!(await isStorageReferenced(ctx, args.from))) await ctx.storage.delete(args.from);
    return true;
  },
});

// ---------------------------------------------------------------- orphan cleanup (cron)

/** Blobs younger than this are never swept: an upload may still be between upload and finalize. */
const ORPHAN_GRACE_MS = 24 * 60 * 60 * 1000;
/** Workspace export ZIPs are downloaded through a 1-hour link; the blob is kept a day, then removed. */
const EXPORT_RETENTION_MS = 24 * 60 * 60 * 1000;

/**
 * Whether a stored blob is still referenced by a Folevi table. Every table that keeps an
 * `Id<"_storage">` must be checked here, or the orphan sweep will delete its blobs.
 */
async function isStorageReferenced(ctx: QueryCtx | MutationCtx, storageId: Id<"_storage">): Promise<boolean> {
  const file = await ctx.db
    .query("files")
    .withIndex("by_storage", (q) => q.eq("storageId", storageId))
    .first();
  if (file) return true;
  const snapshot = await ctx.db
    .query("documentSnapshots")
    .withIndex("by_storage", (q) => q.eq("storageId", storageId))
    .first();
  return Boolean(snapshot);
}

/**
 * Deletes stored blobs that no row references: uploads that were never finalized (the browser went
 * away between upload and verification) and leftovers of failed replacements. Walks the storage table
 * in pages and reschedules itself until done.
 */
export const sweepOrphanedStorage = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())), now: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const now = args.now ?? Date.now();
    const page = await ctx.db.system
      .query("_storage")
      .paginate({ cursor: args.cursor ?? null, numItems: 100 });
    let deleted = 0;
    for (const blob of page.page) {
      if (blob._creationTime > now - ORPHAN_GRACE_MS) continue;
      if (await isStorageReferenced(ctx, blob._id)) continue;
      await ctx.storage.delete(blob._id);
      deleted++;
    }
    if (deleted) console.log(JSON.stringify({ event: "files.orphans_swept", deleted }));
    if (!page.isDone)
      await ctx.scheduler.runAfter(0, internal.files.sweepOrphanedStorage, {
        cursor: page.continueCursor,
        now,
      });
    return { deleted, done: page.isDone };
  },
});

/** Removes workspace export ZIPs after their retention window (they are not counted toward quota). */
export const purgeExpiredExports = internalMutation({
  args: { now: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const cutoff = (args.now ?? Date.now()) - EXPORT_RETENTION_MS;
    const rows = await ctx.db
      .query("files")
      .withIndex("by_kind_created", (q) => q.eq("kind", "export").lt("createdAt", cutoff))
      .take(100);
    for (const f of rows) {
      await ctx.storage.delete(f.storageId);
      await ctx.db.delete(f._id);
    }
    if (rows.length === 100)
      await ctx.scheduler.runAfter(0, internal.files.purgeExpiredExports, { now: args.now });
    return rows.length;
  },
});
