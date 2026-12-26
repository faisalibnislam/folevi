import { v } from "convex/values";
import { query } from "./_generated/server";
import { mutation } from "./lib/functions";
import { internal } from "./_generated/api";
import { blocksFileIds, isValidId, ulid, type WireBlock } from "@folevi/editor-schema";
import {
  accessAtLeast,
  assertWritable,
  documentAccess,
  documentAccessInfo,
  getDocumentByPublicId,
  isScheduledForDeletion,
  maxShareRoleFor,
  membership,
  pageChain,
  pagesGranting,
  requireDocument,
  requireProfile,
  shareRoleAtMost,
  type DocumentAccessInfo,
  type ShareRole,
} from "./lib/auth";
import { fail } from "./lib/errors";
import { hashSharePassword, keyedHash, randomToken, sha256Hex, timingSafeEqualHex } from "./lib/crypto";
import { consume, ruleFor } from "./lib/rateLimit";
import { liveBlocks, toWireBlock } from "./lib/documents";
import { sharedLabels } from "./lib/linkLabels";
import { withSyncedShared } from "./lib/synced";
import { signFileUrl } from "./lib/fileUrls";
import { appUrl, notify, notifyAccessChange, notifyAccessLostOnRestrict, removeInviteNotices, shareRoleLabel } from "./lib/notify";
import { sharePermissions } from "./lib/permissions";
import { vPublishTheme, vShareRole } from "./lib/validators";
import { isFeatureEnabled } from "./lib/flags";
import { insertScoped, scopeOfRow } from "./lib/scope";
import { nextSeq } from "./lib/seq";
import { failE2ee, isLocked, isSealed, isSealedBlock } from "./lib/e2ee/state";
import { E2EE_LIMITS, vPublicLinkE2ee } from "./lib/e2ee/validators";
import { addPendingGrant, dropNoteGrant, hasAccountKeys, hasNoteGrant, sealedFieldOut, sealedTitleOut } from "./lib/e2ee/coreGuards";
import { sealedFieldsOf, toSealedWireBlock } from "./lib/e2ee/sealedRows";
import { publishedCopy } from "./e2ee/links";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";

/** A read-only snapshot of a collection embedded in a publicly shared page. */
export interface PublicCollection {
  name: string;
  viewType: Doc<"collectionViews">["type"];
  config: Doc<"collectionViews">["config"];
  properties: {
    id: string;
    name: string;
    type: Doc<"collectionProperties">["type"];
    options: Doc<"collectionProperties">["options"];
    /** Formula properties: the formula (results are worked out where the page is shown). */
    formula?: string | null;
    numberFormat?: Doc<"collectionProperties">["numberFormat"] | null;
  }[];
  rows: { id: string; title: string; icon: string | null; values: Record<string, unknown> }[];
}

/**
 * Collections hosted by the shared page, as the view the block points at. Row titles and property
 * values are part of what the page shows; relation values are reduced to a count (linked pages aren't
 * shared) and people to display names.
 */
async function publicCollections(ctx: MutationCtx, doc: Doc<"documents">, blocks: { type: string; props: Record<string, unknown> }[]): Promise<Record<string, PublicCollection>> {
  const out: Record<string, PublicCollection> = {};
  for (const b of blocks) {
    if (b.type !== "collection" || typeof b.props.collectionId !== "string" || out[b.props.collectionId]) continue;
    const publicId = b.props.collectionId;
    const collection = await ctx.db
      .query("collections")
      .withIndex("by_public_id", (q) => q.eq("publicId", publicId))
      .unique();
    if (!collection || collection.deletedAt || collection.documentId !== doc._id) continue;
    const props = (
      await ctx.db
        .query("collectionProperties")
        .withIndex("by_collection", (q) => q.eq("collectionId", collection._id))
        .collect()
    )
      .filter((p) => !p.deletedAt)
      .sort((a, b2) => (a.rank < b2.rank ? -1 : 1));
    const views = (
      await ctx.db
        .query("collectionViews")
        .withIndex("by_collection", (q) => q.eq("collectionId", collection._id))
        .collect()
    ).sort((a, b2) => (a.rank < b2.rank ? -1 : 1));
    const view = views.find((vw) => vw.publicId === b.props.viewId) ?? views[0];
    if (!view) continue;
    const byId = new Map(props.map((p) => [p._id as string, p]));
    const names = new Map<string, string>();
    const rows: PublicCollection["rows"] = [];
    const rowDocs = (
      await ctx.db
        .query("collectionRows")
        .withIndex("by_collection", (q) => q.eq("collectionId", collection._id))
        .take(1000)
    )
      .filter((r) => !r.deletedAt)
      .sort((a, b2) => (a.rank < b2.rank ? -1 : 1))
      .slice(0, 500);
    for (const r of rowDocs) {
      const rowDoc = await ctx.db.get(r.documentId);
      if (!rowDoc || rowDoc.inTrash) continue;
      const values: Record<string, unknown> = {};
      for (const val of await ctx.db
        .query("collectionValues")
        .withIndex("by_row", (q) => q.eq("rowId", r._id))
        .collect()) {
        const prop = byId.get(val.propertyId);
        if (!prop) continue;
        if (prop.type === "relation") values[prop.publicId] = Array.isArray(val.value) ? val.value.length : 0;
        else if (prop.type === "person" && typeof val.value === "string") {
          if (!names.has(val.value)) {
            const pid = ctx.db.normalizeId("profiles", val.value);
            const person = pid ? await ctx.db.get(pid) : null;
            names.set(val.value, person && person.status !== "deleted" ? person.displayName : "Former member");
          }
          values[prop.publicId] = names.get(val.value);
        } else values[prop.publicId] = val.value;
      }
      rows.push({ id: r.publicId, title: rowDoc.title, icon: rowDoc.icon ?? null, values });
    }
    out[publicId] = {
      name: collection.name,
      viewType: view.type,
      config: view.config,
      properties: props.map((p) => ({ id: p.publicId, name: p.name, type: p.type, options: p.options, formula: p.formula ?? null, numberFormat: p.numberFormat ?? null })),
      rows,
    };
  }
  return out;
}

/**
 * Whether a page's scope still serves public links: an active workspace not scheduled for deletion, or a
 * Personal whose account is in good standing.
 */
async function scopeIsOpen(ctx: QueryCtx | MutationCtx, doc: Doc<"documents">): Promise<boolean> {
  if (doc.ownerProfileId) {
    const owner = await ctx.db.get(doc.ownerProfileId);
    return Boolean(owner && (owner.status === "active" || owner.status === "pending_deletion"));
  }
  const workspace = doc.workspaceId ? await ctx.db.get(doc.workspaceId) : null;
  return Boolean(workspace && workspace.status === "active" && !isScheduledForDeletion(workspace));
}

/** A short-lived signed address for one of a shared page's files. */
async function signedFileUrl(fileId: string, exp: number): Promise<string> {
  return `${process.env.CONVEX_SITE_URL ?? ""}/files/${fileId}?exp=${exp}&sig=${await signFileUrl(`${fileId}:${exp}`)}`;
}

/**
 * What an encrypted link serves (docs/E2EE_DESIGN.md §9.1): the note's sealed title, appearance, meta and
 * blocks, its files' sealed keys and metadata with signed addresses for their ciphertext, its collection and
 * found-text records, and the note key wrapped by the link's key (the newest version, so a rotated note
 * still opens). Nothing here is readable without the secret in the URL fragment, which never reaches us.
 * Synced content from other notes is left out (their keys aren't the link's).
 */
async function sealedShare(ctx: MutationCtx, link: Doc<"publicLinks">, doc: Doc<"documents">) {
  const wraps = await ctx.db
    .query("e2eeNoteKeys")
    .withIndex("by_link", (q) => q.eq("linkId", link._id))
    .collect();
  const newest = wraps.filter((w) => w.wrappedBy === "link").sort((a, b) => b.version - a.version)[0];
  const noteKey = newest ? { version: newest.version, wrapped: newest.wrapped } : { version: link.e2ee!.noteVersion, wrapped: link.e2ee!.wrapped };
  const blocks = [];
  for (const row of await liveBlocks(ctx, doc._id)) {
    if (!isSealedBlock(row)) continue;
    // Who is mentioned stays with the server and the note's members: an anonymous reader doesn't need it.
    const { revision: _revision, ...block } = toSealedWireBlock(row);
    const { mentions: _mentions, ...sealed } = block.sealed;
    blocks.push({ ...block, sealed });
  }
  const exp = Date.now() + 60 * 60_000;
  const files = [];
  for (const f of await ctx.db
    .query("files")
    .withIndex("by_document", (q) => q.eq("documentId", doc._id))
    .take(2000)) {
    if (f.status !== "ready" || !f.sealed) continue;
    files.push({ id: f.publicId, url: await signedFileUrl(f.publicId, exp), size: f.size, sealed: { key: f.sealed.key, meta: f.sealed.meta, k: f.sealed.k, plainSize: f.sealed.plainSize } });
  }
  // Collections and found text belong to the note; records only one person reads (chats, study) never leave.
  const records = [];
  for (const r of await ctx.db
    .query("e2eeRecords")
    .withIndex("by_document", (q) => q.eq("documentId", doc._id))
    .take(2000)) {
    if (r.deletedAt !== undefined || r.profileId !== undefined || (r.kind !== "collection" && r.kind !== "fileText")) continue;
    records.push({ kind: r.kind, recordId: r.recordId, keyVersion: r.keyVersion, sealed: r.sealed });
  }
  return {
    status: "ok" as const,
    // Placeholders: the page renders from `e2ee` on the reader's device.
    document: { title: "", icon: null, style: doc.style, cover: { kind: "none" as const }, coverUrl: null, coverPalette: null, updatedAt: doc.updatedAt },
    blocks: [] as WireBlock[],
    fileUrls: {} as Record<string, string>,
    collections: {} as Record<string, PublicCollection>,
    e2ee: {
      documentId: doc.publicId,
      linkId: link.publicId,
      noteKey,
      title: sealedTitleOut(doc),
      appearance: sealedFieldOut(doc.sealedAppearance),
      meta: sealedFieldOut(doc.sealedMeta),
      blocks,
      files,
      records,
    },
  };
}

/**
 * The readable copy a person published on purpose for a sealed note (docs/E2EE_DESIGN.md §9.3), shaped like
 * a Standard page's share. e2ee.links (WP5) stores and reads it (`publishedCopy`): its chunks join into JSON
 * `{ blocks, collections?, fileIds }`; its images are plain files of the note. Null when nothing has been
 * published yet.
 */
async function servedCopy(ctx: MutationCtx, link: Doc<"publicLinks">, doc: Doc<"documents">) {
  const copy = await publishedCopy(ctx, link);
  if (!copy) return null;
  const blocks = copy.blocks;
  // The device built each collection in the shape a Standard shared page has.
  const collections = copy.collections as unknown as Record<string, PublicCollection>;
  const exp = Date.now() + 60 * 60_000;
  const plainFile = async (fileId: string) => {
    const file = await ctx.db
      .query("files")
      .withIndex("by_public_id", (q) => q.eq("publicId", fileId))
      .unique();
    return file && file.documentId === doc._id && file.status === "ready" && !file.sealed ? file : null;
  };
  const fileUrls: Record<string, string> = {};
  for (const fileId of blocksFileIds(blocks).slice(0, 2000)) if (await plainFile(fileId)) fileUrls[fileId] = await signedFileUrl(fileId, exp);
  let coverUrl: string | null = null;
  let coverPalette: Doc<"files">["palette"] | null = null;
  if (copy.cover.kind === "image" && copy.cover.value) {
    const file = await plainFile(copy.cover.value);
    if (file) {
      coverUrl = await signedFileUrl(file.publicId, exp);
      coverPalette = file.palette ?? null;
    }
  }
  return {
    status: "ok" as const,
    document: { title: copy.title, icon: copy.icon ?? null, style: copy.style, cover: copy.cover, coverUrl, coverPalette, updatedAt: copy.publishedAt },
    blocks,
    fileUrls,
    collections,
    description: null,
  };
}

/** A page and how the caller stands on it; anything they can't open reads as not found. */
async function sharingTarget(ctx: QueryCtx, profile: Doc<"profiles">, documentId: string): Promise<{ doc: Doc<"documents">; info: DocumentAccessInfo; manage: boolean; share: boolean }> {
  const doc = await getDocumentByPublicId(ctx, documentId);
  if (!doc) fail("not_found", "Document not found.");
  const info = await documentAccessInfo(ctx, profile, doc);
  if (info.access === "none") fail("not_found", "Document not found.");
  return { doc, info, ...sharePermissions(info) };
}

/** The grant `profile` holds on `doc` or the nearest page above it whose grants reach it (what a guest was given). */
async function nearestGrant(ctx: QueryCtx, profile: Doc<"profiles">, doc: Doc<"documents">): Promise<Doc<"documentPermissions"> | null> {
  for (const page of pagesGranting(await pageChain(ctx, doc))) {
    const g = await ctx.db
      .query("documentPermissions")
      .withIndex("by_document_profile", (q) => q.eq("documentId", page._id).eq("profileId", profile._id))
      .unique();
    if (g) return g;
  }
  return null;
}

const personName = async (ctx: QueryCtx, id: Id<"profiles"> | undefined) => {
  const p = id ? await ctx.db.get(id) : null;
  return p && p.status !== "deleted" ? p.displayName : null;
};

/**
 * The Share dialog. What it shows depends on who's asking:
 * - people in the page's scope (its Personal's owner, or members of its workspace) see everyone the page
 *   was shared with, marked as guests when they aren't members; emails only for the page's managers;
 * - a guest sees only their own access, the page's owner and who shared it with them, never the other
 *   people it's shared with.
 * Public links and the access mode are for the page's managers; pending email invitations for the people
 * who may see them (managers: all; members who share: their own).
 */
export async function sharingOf(ctx: QueryCtx, profile: Doc<"profiles">, args: { documentId: string }) {
  const { doc, info, manage, share } = await sharingTarget(ctx, profile, args.documentId);
  const access = info.access;
  const scope = scopeOfRow(doc);
  const ownerName = await personName(ctx, scope.kind === "personal" ? scope.profileId : doc.createdBy);
  const people = [];
  let sharedBy: string | null = null;
  if (info.inScope) {
    const grants = await ctx.db
      .query("documentPermissions")
      .withIndex("by_document", (q) => q.eq("documentId", doc._id))
      .collect();
    for (const g of grants) {
      const p = await ctx.db.get(g.profileId);
      if (!p || p.status === "deleted") continue;
      const guest = scope.kind === "personal" || !(await membership(ctx, p._id, scope.workspaceId));
      people.push({
        profileId: p._id as string,
        displayName: p.displayName,
        email: manage ? p.email : null,
        role: g.role,
        /** Not a member of the page's workspace (everyone in a Personal page's list is a guest). */
        guest,
        isYou: p._id === profile._id,
        /** Whether you may change or remove this grant (managers: any; members: the ones they made). */
        canChange: manage || (share && g.grantedBy === profile._id),
      });
    }
  } else {
    // A guest: only their own grant here, and who gave it.
    const own = await nearestGrant(ctx, profile, doc);
    if (own) sharedBy = await personName(ctx, own.grantedBy);
    if (own && own.documentId === doc._id) {
      people.push({ profileId: profile._id as string, displayName: profile.displayName, email: null, role: own.role, guest: true, isYou: true, canChange: false });
    }
  }
  const pendingInvites =
    manage || share
      ? (
          await ctx.db
            .query("pageInvites")
            .withIndex("by_document", (q) => q.eq("documentId", doc._id))
            .collect()
        )
          .filter((i) => i.status === "pending" && (manage || i.invitedBy === profile._id))
          .map((i) => ({ id: i.publicId, email: i.email, role: i.role, expiresAt: i.expiresAt, expired: i.expiresAt < Date.now() }))
      : [];
  const links = accessAtLeast(access, "manage")
    ? (
        await ctx.db
          .query("publicLinks")
          .withIndex("by_document", (q) => q.eq("documentId", doc._id))
          .collect()
      )
        .filter((l) => !l.revokedAt)
        .map((l) => ({
          id: l.publicId,
          tokenHint: l.tokenHint,
          expiresAt: l.expiresAt ?? null,
          expired: l.expiresAt !== undefined && l.expiresAt < Date.now(),
          hasPassword: Boolean(l.passwordHash),
          allowIndexing: l.allowIndexing,
          theme: l.theme ?? ("note" as const),
          showDna: l.showDna === true,
          viewCount: l.viewCount,
          createdAt: l.createdAt,
          // An encrypted link (the key is in the link) or a published readable copy (docs/E2EE_DESIGN.md §9).
          ...(l.e2ee ? { encrypted: true as const } : {}),
          ...(l.plainCopy ? { plainCopy: true as const } : {}),
        }))
    : [];
  return {
    accessMode: doc.accessMode,
    yourAccess: access,
    /** Access mode, public links and anyone's grants. */
    canManage: manage,
    /** Adding people (up to `maxRole`) and changing the grants and invitations you made. */
    canShare: share,
    maxRole: share ? maxShareRoleFor(access) : null,
    /** You're a guest here: the list shows only you. */
    youAreGuest: !info.inScope,
    /** Whose page it is: the Personal's owner, or the page's creator in a workspace. */
    ownerName,
    /** For a guest: who shared it with them. */
    sharedBy,
    people,
    pendingInvites,
    links,
    publicLinksAvailable: await isFeatureEnabled(ctx, "public_links"),
  };
}

export const get = query({
  args: { documentId: v.string() },
  handler: async (ctx, args) => {
    return await sharingOf(ctx, await requireProfile(ctx), args);
  },
});

export const setAccessMode = mutation({
  args: { documentId: v.string(), mode: v.union(v.literal("workspace"), v.literal("restricted")) },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    const { doc } = await requireDocument(ctx, profile, args.documentId, "manage");
    await ctx.db.patch(doc._id, { accessMode: args.mode, updatedAt: Date.now() });
    if (args.mode === "restricted" && doc.accessMode !== "restricted") await notifyAccessLostOnRestrict(ctx, profile, doc);
    return null;
  },
});

const SHARE_FORBIDDEN = "You can share this page only if you can edit it and it isn't restricted. Ask a workspace admin.";
/** How long an emailed page invitation stays valid. */
export const PAGE_INVITE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
/** Pending page invitations one page can have at once. */
const MAX_PENDING_PAGE_INVITES = 50;
const EMAIL_RE = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[a-z]{2,}$/i;

/** Whether `profile` may share `doc` with `email` at `role` now, or why not; the address as it's kept. */
export async function inviteCheck(ctx: QueryCtx, profile: Doc<"profiles">, args: { documentId: string; email: string; role: ShareRole }): Promise<string> {
  const { info, manage, share } = await sharingTarget(ctx, profile, args.documentId);
  if (!share) fail("forbidden", SHARE_FORBIDDEN);
  assertRoleAllowed(info, manage, args.role);
  const email = args.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) fail("invalid_argument", "Enter a valid email address.");
  if (email === profile.email) fail("invalid_argument", "That's you. You already have access.");
  return email;
}

/** Refuses a role above what the caller may give (a member gives at most their own access). */
function assertRoleAllowed(info: DocumentAccessInfo, manage: boolean, role: ShareRole) {
  if (manage) return;
  const max = maxShareRoleFor(info.access);
  if (!max || !shareRoleAtMost(role, max)) fail("forbidden", "You can't give more access than you have.");
}

/**
 * Shares one page (and its nested pages) with someone by email.
 * - A verified Folevi account gets a page grant right away (in a workspace, a non-member is a guest: no
 *   seat).
 * - Any other address gets a page invitation by email (`pageInvites`): it grants nothing until that person
 *   signs in with the address and accepts it.
 * Who may share: the page's managers (any role), and workspace members who can edit a page that isn't
 * restricted (up to Can edit; they can't change grants others made). Guests can't share.
 */
export async function grantAs(ctx: MutationCtx, profile: Doc<"profiles">, args: { documentId: string; email: string; role: ShareRole }): Promise<{ status: "shared" | "invited" }> {
  await assertWritable(ctx, profile);
  const { doc, info, manage, share } = await sharingTarget(ctx, profile, args.documentId);
  if (!share) fail("forbidden", SHARE_FORBIDDEN);
  assertRoleAllowed(info, manage, args.role);
  await consume(ctx, "invite", profile._id);
  const email = args.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) fail("invalid_argument", "Enter a valid email address.");
  if (email === profile.email) fail("invalid_argument", "That's you. You already have access.");
  const target = await ctx.db
    .query("profiles")
    .withIndex("by_email", (q) => q.eq("email", email))
    .unique();
  if (!target || target.status !== "active" || !target.emailVerified) {
    await invitePageByEmail(ctx, profile, doc, email, args.role);
    return { status: "invited" };
  }
  const existing = await ctx.db
    .query("documentPermissions")
    .withIndex("by_document_profile", (q) => q.eq("documentId", doc._id).eq("profileId", target._id))
    .unique();
  if (existing && !manage && existing.grantedBy !== profile._id) fail("forbidden", "Someone else already shared this page with them. A workspace admin can change their access.");
  // End-to-end encrypted (docs/E2EE_DESIGN.md §8.4): someone with keys gets the note key from the sharer's
  // device first (e2ee.grants.grantNote); someone without keys gets the page now and the key once they set
  // encryption up (a pending page grant any manager's device completes).
  const sealed = isSealed(doc);
  if (sealed && !existing) {
    if (await hasAccountKeys(ctx, target._id)) {
      if (!(await hasNoteGrant(ctx, doc._id, target._id))) failE2ee("e2ee_not_set_up", "Share the note's key with them first.");
    } else await addPendingGrant(ctx, scopeOfRow(doc), target._id, "page", doc._id);
  }
  if (existing) await ctx.db.patch(existing._id, { role: args.role });
  else await insertScoped(ctx, "documentPermissions", scopeOfRow(doc), { documentId: doc._id, profileId: target._id, role: args.role, grantedBy: profile._id, createdAt: Date.now() });
  if (existing) {
    if (existing.role !== args.role) {
      await notifyAccessChange(ctx, { recipientId: target._id, actor: profile, change: { type: "document_role", doc, role: args.role } });
    }
  } else {
    await notify(ctx, {
      recipientId: target._id,
      actor: profile,
      kind: "share",
      doc,
      // A sealed note's title stays on the device (docs/E2EE_DESIGN.md §7.7, §9.2).
      title: sealed ? `${profile.displayName} shared a note with you` : `${profile.displayName} shared ${doc.title || "Untitled"} with you`,
      email: { key: "share_notification", role: args.role },
    });
  }
  return { status: "shared" };
}

export const grant = mutation({
  args: { documentId: v.string(), email: v.string(), role: vShareRole },
  handler: async (ctx, args): Promise<{ status: "shared" | "invited" }> => {
    return await grantAs(ctx, await requireProfile(ctx), args);
  },
});

/**
 * A page invitation for an address without a (verified, active) account: stored with a hashed token and
 * emailed (the share email, whose link opens /share-invite/<token>). A newer invitation for the same page
 * and address replaces the older one.
 */
async function invitePageByEmail(ctx: MutationCtx, actor: Doc<"profiles">, doc: Doc<"documents">, email: string, role: ShareRole): Promise<void> {
  const existing = await ctx.db
    .query("pageInvites")
    .withIndex("by_document", (q) => q.eq("documentId", doc._id))
    .collect();
  const pending = existing.filter((i) => i.status === "pending" && i.expiresAt > Date.now());
  for (const i of existing) if (i.status === "pending" && i.email === email) await ctx.db.patch(i._id, { status: "revoked" });
  if (pending.filter((i) => i.email !== email).length >= MAX_PENDING_PAGE_INVITES) fail("limit_exceeded", "This page has too many invitations waiting. Revoke some first.");
  const token = randomToken(32);
  const publicId = ulid();
  const now = Date.now();
  await insertScoped(ctx, "pageInvites", scopeOfRow(doc), {
    publicId,
    documentId: doc._id,
    email,
    role,
    tokenHash: await sha256Hex(token),
    invitedBy: actor._id,
    status: "pending",
    expiresAt: now + PAGE_INVITE_TTL_MS,
    createdAt: now,
  });
  await ctx.scheduler.runAfter(0, internal.email.sendTemplate, {
    key: "share_notification",
    to: email,
    idempotencyKey: `page-invite:${publicId}`,
    dataVariables: {
      actorName: actor.displayName.slice(0, 80),
      // Invitation emails never carry a sealed note's title (docs/E2EE_DESIGN.md §9.2).
      documentTitle: isSealed(doc) ? "a note" : (doc.title || "Untitled").slice(0, 120),
      role: shareRoleLabel(role),
      documentUrl: `${appUrl()}/share-invite/${token}`,
      preferencesUrl: `${appUrl()}/settings/notifications`,
    },
  });
}

/** Removes someone's grant on a page (managers: anyone's; members who share: the grants they made). */
export async function revokeGrantAs(ctx: MutationCtx, profile: Doc<"profiles">, args: { documentId: string; profileId: string }) {
  await assertWritable(ctx, profile);
  const { doc, manage, share } = await sharingTarget(ctx, profile, args.documentId);
  if (!share) fail("forbidden", SHARE_FORBIDDEN);
  const pid = ctx.db.normalizeId("profiles", args.profileId);
  const row = pid
    ? await ctx.db
        .query("documentPermissions")
        .withIndex("by_document_profile", (q) => q.eq("documentId", doc._id).eq("profileId", pid))
        .unique()
    : null;
  if (row) {
    if (!manage && row.grantedBy !== profile._id) fail("forbidden", "Only a workspace admin can remove access someone else gave.");
    await ctx.db.delete(row._id);
    // The note key sealed to them goes too (the sharer's device rotates the note key next, §8.4).
    if (isSealed(doc)) await dropNoteGrant(ctx, doc._id, row.profileId);
    await notifyAccessChange(ctx, { recipientId: row.profileId, actor: profile, change: { type: "document_revoked", doc } });
  }
  return null;
}

export const revoke = mutation({
  args: { documentId: v.string(), profileId: v.string() },
  handler: async (ctx, args) => {
    return await revokeGrantAs(ctx, await requireProfile(ctx), args);
  },
});

async function pageInviteBy(ctx: QueryCtx, args: { token?: string; inviteId?: string }): Promise<Doc<"pageInvites"> | null> {
  if (args.token) {
    const hash = await sha256Hex(args.token);
    return await ctx.db
      .query("pageInvites")
      .withIndex("by_token_hash", (q) => q.eq("tokenHash", hash))
      .unique();
  }
  if (args.inviteId) {
    const id = args.inviteId;
    return await ctx.db
      .query("pageInvites")
      .withIndex("by_public_id", (q) => q.eq("publicId", id))
      .unique();
  }
  return null;
}

/** Revokes a pending page invitation (managers: any; members: the ones they sent). */
export async function revokePageInviteAs(ctx: MutationCtx, profile: Doc<"profiles">, args: { inviteId: string }) {
  await assertWritable(ctx, profile);
  const invite = await pageInviteBy(ctx, { inviteId: args.inviteId });
  if (!invite) fail("not_found", "Invitation not found.");
  const doc = await ctx.db.get(invite.documentId);
  if (!doc) fail("not_found", "Invitation not found.");
  const { manage, share } = await sharingTarget(ctx, profile, doc.publicId);
  if (!manage && !(share && invite.invitedBy === profile._id)) fail("forbidden", "Only a workspace admin can revoke an invitation someone else sent.");
  if (invite.status === "pending") await ctx.db.patch(invite._id, { status: "revoked" });
  return null;
}

export const revokePageInvite = mutation({
  args: { inviteId: v.string() },
  handler: async (ctx, args) => {
    return await revokePageInviteAs(ctx, await requireProfile(ctx), args);
  },
});

/**
 * Whether a page invitation can still be used: pending, not expired, its page still there, and the person
 * who sent it still allowed to share it at that level (someone removed from the workspace, or whose
 * access dropped, can't hand out access through an old invitation).
 */
async function usablePageInvite(ctx: QueryCtx, invite: Doc<"pageInvites"> | null): Promise<{ invite: Doc<"pageInvites">; doc: Doc<"documents"> } | null> {
  if (!invite || invite.status !== "pending" || invite.expiresAt < Date.now()) return null;
  const doc = await ctx.db.get(invite.documentId);
  if (!doc || doc.inTrash) return null;
  const inviter = await ctx.db.get(invite.invitedBy);
  if (!inviter || inviter.status !== "active") return null;
  const info = await documentAccessInfo(ctx, inviter, doc);
  const perms = sharePermissions(info);
  if (!perms.share) return null;
  const max = maxShareRoleFor(info.access);
  if (!perms.manage && (!max || !shareRoleAtMost(invite.role, max))) return null;
  return { invite, doc };
}

/** What /share-invite/<token> shows before accepting. The page's title only to the invited address. */
export const previewPageInvite = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const found = await usablePageInvite(ctx, await pageInviteBy(ctx, { token: args.token }));
    if (!found) return { valid: false as const };
    const { invite, doc } = found;
    const emailMatches = invite.email === profile.email;
    const inviter = await ctx.db.get(invite.invitedBy);
    return {
      valid: true as const,
      emailMatches,
      inviterName: inviter?.displayName ?? "Someone",
      // A sealed note's title opens on the invitee's device once they hold its key (docs/E2EE_DESIGN.md §5.7).
      title: emailMatches ? (isSealed(doc) ? "A note shared with you" : doc.title || "Untitled") : null,
      roleLabel: shareRoleLabel(invite.role),
    };
  },
});

/**
 * Accepts a page invitation: signed in, with the verified address it was sent to. Creates the page grant
 * (keeping a higher one they may already have). A guest takes no seat.
 */
export const acceptPageInvite = mutation({
  args: { token: v.optional(v.string()), inviteId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    const raw = await pageInviteBy(ctx, args);
    // (Housekeeping marks it expired; a failed mutation couldn't store that anyway.)
    if (raw && raw.status === "pending" && raw.expiresAt < Date.now()) fail("expired", "This invitation has expired. Ask for a new one.");
    const found = await usablePageInvite(ctx, raw);
    if (!found) fail("not_found", "This invitation is no longer valid.");
    const { invite, doc } = found;
    if (invite.email !== profile.email) fail("forbidden", "This invitation was sent to a different email address.");
    const existing = await ctx.db
      .query("documentPermissions")
      .withIndex("by_document_profile", (q) => q.eq("documentId", doc._id).eq("profileId", profile._id))
      .unique();
    if (existing) {
      if (!shareRoleAtMost(invite.role, existing.role)) await ctx.db.patch(existing._id, { role: invite.role });
    } else {
      await insertScoped(ctx, "documentPermissions", scopeOfRow(doc), { documentId: doc._id, profileId: profile._id, role: invite.role, grantedBy: invite.invitedBy, createdAt: Date.now() });
    }
    // A sealed page: the note key follows from the sharer's or a manager's device (docs/E2EE_DESIGN.md §8.4).
    if (isSealed(doc) && !(await hasNoteGrant(ctx, doc._id, profile._id))) await addPendingGrant(ctx, scopeOfRow(doc), profile._id, "page", doc._id);
    await ctx.db.patch(invite._id, { status: "accepted", acceptedBy: profile._id });
    const notes = await ctx.db
      .query("notifications")
      .withIndex("by_profile_created", (q) => q.eq("profileId", profile._id))
      .take(200);
    for (const n of notes) if (n.pageInviteId === invite._id && !n.readAt) await ctx.db.patch(n._id, { readAt: Date.now() });
    return { documentId: doc.publicId };
  },
});

/**
 * Declines a page invitation sent to this person's verified address: it can't be used any more, and its
 * notification goes from the bell. Nobody is told. Declining again (or one already used up) does nothing.
 */
export const declinePageInvite = mutation({
  args: { token: v.optional(v.string()), inviteId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const invite = await pageInviteBy(ctx, args);
    if (!invite) fail("not_found", "This invitation is no longer valid.");
    if (invite.email !== profile.email) fail("forbidden", "This invitation was sent to a different email address.");
    if (invite.status === "pending") await ctx.db.patch(invite._id, { status: "declined" });
    const id = invite._id;
    await removeInviteNotices(ctx, profile._id, (n) => n.pageInviteId === id);
    return null;
  },
});

export const sharedWithMe = query({
  args: {},
  handler: async (ctx) => {
    const profile = await requireProfile(ctx);
    const grants = await ctx.db
      .query("documentPermissions")
      .withIndex("by_profile", (q) => q.eq("profileId", profile._id))
      .take(500);
    const out = [];
    for (const g of grants) {
      const d = await ctx.db.get(g.documentId);
      if (!d || d.inTrash) continue;
      if (!accessAtLeast(await documentAccess(ctx, profile, d), "read")) continue;
      const by = await ctx.db.get(g.grantedBy);
      // Where it lives: a team workspace (its name), or someone's Personal (whose).
      const ws = d.workspaceId ? await ctx.db.get(d.workspaceId) : null;
      const owner = d.ownerProfileId ? await ctx.db.get(d.ownerProfileId) : null;
      out.push({
        id: d.publicId,
        title: d.title,
        icon: d.icon ?? null,
        role: g.role,
        sharedBy: by?.displayName ?? "Someone",
        sharedAt: g.createdAt,
        workspaceName: ws?.name ?? null,
        ownerName: owner && owner.status !== "deleted" ? owner.displayName : null,
        updatedAt: d.updatedAt,
        excerpt: d.excerpt,
        // End-to-end encrypted: the title and appearance are sealed; the device opens them with the note key.
        ...(isSealed(d) ? { sealed: sealedFieldsOf(d) } : {}),
      });
    }
    return out.sort((a, b) => b.sharedAt - a.sharedAt);
  },
});

// ---------------------------------------------------------------- public links

/** What's kept of a link's token: its hash, and its first characters to tell links apart. */
const linkKey = async (token: string) => ({ tokenHash: await sha256Hex(token), tokenHint: token.slice(0, 4) });

/** A link password as it's kept (5 to 200 characters; account passwords need 8, wrong guesses are rate limited). */
async function linkPassword(password: string): Promise<{ passwordHash: string; passwordSalt: string }> {
  if (password.length < 5) fail("invalid_argument", "Use a password of at least 5 characters.");
  if (password.length > 200) fail("invalid_argument", "Use a password of up to 200 characters.");
  const h = await hashSharePassword(password);
  return { passwordHash: h.hash, passwordSalt: h.salt };
}

/** A public link a connected app asked for, ready for its person to accept: nothing in it opens the page yet. */
export interface PreparedLink {
  tokenHash: string;
  tokenHint: string;
  expiresAt?: number;
  passwordHash?: string;
  passwordSalt?: string;
}

/** A page `profile` manages that can have a plain public link, or why not. */
async function publishable(ctx: QueryCtx, profile: Doc<"profiles">, documentId: string): Promise<Doc<"documents">> {
  const { doc } = await requireDocument(ctx, profile, documentId, "manage");
  if (!(await isFeatureEnabled(ctx, "public_links"))) fail("forbidden", "Public links are turned off for Folevi right now.");
  if (isSealed(doc)) failE2ee("e2ee_unavailable", "Encrypted notes can only be shared in Folevi.");
  return doc;
}

/** The link's address for the app that asked (shown once), and what's kept until the person accepts. */
export async function preparePublicLink(ctx: QueryCtx, profile: Doc<"profiles">, args: { documentId: string; expiresAt?: number; password?: string }): Promise<{ token: string; prepared: PreparedLink }> {
  await publishable(ctx, profile, args.documentId);
  if (args.expiresAt !== undefined && !(args.expiresAt > Date.now())) fail("invalid_argument", "Choose an expiry in the future.");
  const token = randomToken(32);
  return { token, prepared: { ...(await linkKey(token)), ...(args.expiresAt !== undefined ? { expiresAt: args.expiresAt } : {}), ...(args.password ? await linkPassword(args.password) : {}) } };
}

/** The person accepted it: the link opens the page from now on. Never offered to search engines. */
export async function publishPrepared(ctx: MutationCtx, profile: Doc<"profiles">, documentId: string, link: PreparedLink): Promise<void> {
  const doc = await publishable(ctx, profile, documentId);
  if (link.expiresAt !== undefined && link.expiresAt <= Date.now()) fail("conflict", "The link's end date has passed, so it can't be published. Ask the app again.");
  await insertScoped(ctx, "publicLinks", scopeOfRow(doc), { publicId: ulid(), documentId: doc._id, ...link, allowIndexing: false, createdBy: profile._id, createdAt: Date.now(), viewCount: 0 });
}

/** Creates an unguessable public link. The raw token is returned exactly once; only its hash is stored. */
export const createPublicLink = mutation({
  args: {
    documentId: v.string(),
    expiresAt: v.optional(v.number()),
    password: v.optional(v.string()),
    allowIndexing: v.optional(v.boolean()),
    theme: v.optional(vPublishTheme),
    /**
     * End-to-end encrypted notes (docs/E2EE_DESIGN.md §9): `e2ee` is the note key wrapped by the link's key
     * (whose secret is only in the URL fragment); `plainCopy` makes a link that serves a readable copy the
     * device publishes with e2ee.links.publishCopy. A sealed note needs exactly one of them. `linkId` is the
     * link's public id, chosen by the device because the wrap's context names it.
     */
    e2ee: v.optional(vPublicLinkE2ee),
    plainCopy: v.optional(v.boolean()),
    linkId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    const { doc } = await requireDocument(ctx, profile, args.documentId, "manage");
    if (!(await isFeatureEnabled(ctx, "public_links"))) fail("forbidden", "Public links are turned off for Folevi right now.");
    const sealed = isSealed(doc);
    if (sealed) {
      if (Boolean(args.e2ee) === Boolean(args.plainCopy)) failE2ee("e2ee_required");
      // An "Always fully encrypted" note is never shared in a readable form (docs/E2EE_DESIGN.md §10.8).
      if (args.plainCopy && (await isLocked(ctx, doc))) failE2ee("e2ee_locked");
      if (args.e2ee) {
        if (args.e2ee.wrapped.byteLength === 0 || args.e2ee.wrapped.byteLength > E2EE_LIMITS.keyWrapBytes) fail("invalid_argument", "Invalid link key.");
        const version = args.e2ee.noteVersion;
        const known = await ctx.db
          .query("e2eeNoteKeys")
          .withIndex("by_document", (q) => q.eq("documentId", doc._id).eq("version", version))
          .first();
        if (!known) fail("invalid_argument", "Unknown note key version.");
      }
    } else if (args.e2ee || args.plainCopy) fail("invalid_argument", "This note isn't end-to-end encrypted.");
    if (args.linkId !== undefined) {
      if (!isValidId(args.linkId)) fail("invalid_argument", "Invalid link id.");
      const taken = await ctx.db
        .query("publicLinks")
        .withIndex("by_public_id", (q) => q.eq("publicId", args.linkId!))
        .unique();
      if (taken) fail("invalid_argument", "That link id is taken.");
    }
    if (args.expiresAt !== undefined && args.expiresAt <= Date.now()) fail("invalid_argument", "Choose an expiry in the future.");
    let passwordHash: string | undefined;
    let passwordSalt: string | undefined;
    if (args.password) {
      ({ passwordHash, passwordSalt } = await linkPassword(args.password));
    }
    const token = randomToken(32);
    const publicId = args.linkId ?? ulid();
    const linkId = await insertScoped(ctx, "publicLinks", scopeOfRow(doc), {
      publicId,
      documentId: doc._id,
      ...(await linkKey(token)),
      expiresAt: args.expiresAt,
      passwordHash,
      passwordSalt,
      // A password-protected page can't be read by a search engine, so it is never offered to one; nor is an
      // encrypted link's (its HTML has no content).
      allowIndexing: !passwordHash && !args.e2ee && (args.allowIndexing ?? false),
      // The note's own style needs nothing stored.
      theme: args.theme === "note" ? undefined : args.theme,
      createdBy: profile._id,
      createdAt: Date.now(),
      viewCount: 0,
      ...(args.e2ee ? { e2ee: { noteVersion: args.e2ee.noteVersion, wrapped: args.e2ee.wrapped } } : {}),
      ...(args.plainCopy ? { plainCopy: true } : {}),
    });
    // The link's note key wrap is also a note key row, so rotating the note (§4.9) re-wraps it with the rest.
    if (args.e2ee) {
      await insertScoped(ctx, "e2eeNoteKeys", scopeOfRow(doc), {
        documentId: doc._id,
        version: args.e2ee.noteVersion,
        wrappedBy: "link",
        linkId,
        wrapped: args.e2ee.wrapped,
        createdBy: profile._id,
        createdAt: Date.now(),
        seq: await nextSeq(ctx, scopeOfRow(doc)),
      });
    }
    return { id: publicId, token };
  },
});

/** Changes how a public link's page looks (it applies the next time the page is opened). */
export const setPublicLinkTheme = mutation({
  args: { linkId: v.string(), theme: vPublishTheme },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    const link = await ctx.db
      .query("publicLinks")
      .withIndex("by_public_id", (q) => q.eq("publicId", args.linkId))
      .unique();
    if (!link || link.revokedAt) fail("not_found", "Link not found.");
    const doc = await ctx.db.get(link.documentId);
    if (!doc) fail("not_found", "Link not found.");
    await requireDocument(ctx, profile, doc.publicId, "manage");
    await ctx.db.patch(link._id, { theme: args.theme === "note" ? undefined : args.theme });
    return null;
  },
});

/** Shows or hides the small Foli DNA (the note's own links) on a public link's page. */
export const setPublicLinkDna = mutation({
  args: { linkId: v.string(), showDna: v.boolean() },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    const link = await ctx.db
      .query("publicLinks")
      .withIndex("by_public_id", (q) => q.eq("publicId", args.linkId))
      .unique();
    if (!link || link.revokedAt) fail("not_found", "Link not found.");
    const doc = await ctx.db.get(link.documentId);
    if (!doc) fail("not_found", "Link not found.");
    await requireDocument(ctx, profile, doc.publicId, "manage");
    await ctx.db.patch(link._id, { showDna: args.showDna ? true : undefined });
    return null;
  },
});

export async function revokePublicLinkAs(ctx: MutationCtx, profile: Doc<"profiles">, args: { linkId: string }) {
  const link = await ctx.db
    .query("publicLinks")
    .withIndex("by_public_id", (q) => q.eq("publicId", args.linkId))
    .unique();
  if (!link) fail("not_found", "Link not found.");
  const doc = (await ctx.db.get(link.documentId))!;
  await requireDocument(ctx, profile, doc.publicId, "manage");
  if (!link.revokedAt) await ctx.db.patch(link._id, { revokedAt: Date.now() });
  // An encrypted link's note key wraps go with it; the device then rotates the note key (docs/E2EE_DESIGN.md §9.1).
  if (link.e2ee) {
    for (const k of await ctx.db
      .query("e2eeNoteKeys")
      .withIndex("by_link", (q) => q.eq("linkId", link._id))
      .collect()) {
      await ctx.db.delete(k._id);
    }
  }
  return null;
}

export const revokePublicLink = mutation({
  args: { linkId: v.string() },
  handler: async (ctx, args) => {
    return await revokePublicLinkAs(ctx, await requireProfile(ctx), args);
  },
});

/** The Next.js server proves itself with FOLEVI_SERVER_SECRET (the share page and its link previews). */
function checkServerSecret(given: string): void {
  const secret = process.env.FOLEVI_SERVER_SECRET;
  if (!secret || given.length !== secret.length || !timingSafeEqualHex(given, secret)) fail("forbidden", "Not allowed.");
}

/**
 * Refuses (rate_limited) while a link's wrong-password budget is used up (rule publicLinkPasswordLink). Reads
 * the same counter lib/rateLimit.ts consume keeps for it (bucket and window as there), without counting.
 */
async function refuseLockedLink(ctx: MutationCtx, linkId: Id<"publicLinks">): Promise<void> {
  const rule = await ruleFor(ctx, "publicLinkPasswordLink");
  const now = Date.now();
  const windowStart = now - (now % rule.windowMs);
  const bucket = `publicLinkPasswordLink:${await keyedHash(linkId, "rate")}`;
  const row = await ctx.db
    .query("rateLimits")
    .withIndex("by_bucket", (q) => q.eq("bucket", bucket))
    .unique();
  if (row && row.windowStart === windowStart && row.count >= rule.limit) {
    fail("rate_limited", "Too many requests. Please wait a moment and try again.", { retryAfterMs: windowStart + rule.windowMs - now });
  }
}

/**
 * What a public link's preview shows in messages and on social sites (app/s/[token]/opengraph-image.tsx): the
 * note's card (title, its first lines, its theme and look). Only for a link anyone can open as it is: none
 * for a password-protected, expired or revoked link, nor an end-to-end encrypted note. A preview fetch is not a
 * view, so this reads without counting one. Server only (the server secret).
 */
export const publicLinkCard = query({
  args: { token: v.string(), serverSecret: v.string() },
  handler: async (ctx, args) => {
    checkServerSecret(args.serverSecret);
    if (!(await isFeatureEnabled(ctx, "public_links"))) return null;
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(args.token)) return null;
    const tokenHash = await sha256Hex(args.token);
    const found = await ctx.db
      .query("publicLinks")
      .withIndex("by_token_hash", (q) => q.eq("tokenHash", tokenHash))
      .unique();
    if (!found || found.revokedAt || found.passwordHash) return null;
    if (found.expiresAt !== undefined && found.expiresAt < Date.now()) return null;
    const doc = await ctx.db.get(found.documentId);
    if (!doc || doc.inTrash || isSealed(doc) || !(await scopeIsOpen(ctx, doc))) return null;
    // (The derived preview and excerpt already show only labels every reader of the note may see.)
    return { title: doc.title, excerpt: doc.excerpt.slice(0, 200), preview: doc.preview ?? null, cover: doc.cover, shape: doc.shape ?? null, kind: doc.kind };
  },
});

/**
 * Resolves a public link for the share page. Called only by the Next.js server route, which proves
 * itself with FOLEVI_SERVER_SECRET and passes a client key (hashed IP) for rate limiting.
 */
export const openPublicLink = mutation({
  args: { token: v.string(), password: v.optional(v.string()), serverSecret: v.string(), clientKey: v.string() },
  handler: async (ctx, args) => {
    checkServerSecret(args.serverSecret);
    const client = await keyedHash(args.clientKey, "client");
    await consume(ctx, "publicLinkOpen", client);
    if (!(await isFeatureEnabled(ctx, "public_links"))) return { status: "unavailable" as const };
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(args.token)) return { status: "not_found" as const };
    const tokenHash = await sha256Hex(args.token);
    const found = await ctx.db
      .query("publicLinks")
      .withIndex("by_token_hash", (q) => q.eq("tokenHash", tokenHash))
      .unique();
    if (!found || found.revokedAt) return { status: "not_found" as const };
    if (found.expiresAt !== undefined && found.expiresAt < Date.now()) return { status: "expired" as const };
    const doc = await ctx.db.get(found.documentId);
    if (!doc || doc.inTrash || !(await scopeIsOpen(ctx, doc))) return { status: "not_found" as const };
    if (found.passwordHash) {
      if (!args.password) return { status: "password_required" as const };
      await consume(ctx, "publicLinkPassword", `${client}:${found._id}`);
      // And per link, whoever asks: guesses spread over many addresses still share one budget. While it's
      // used up the link takes no password at all, right or wrong, as with the per-client budget above.
      await refuseLockedLink(ctx, found._id);
      const { hash } = await hashSharePassword(args.password, found.passwordSalt);
      if (!timingSafeEqualHex(hash, found.passwordHash)) {
        // Only wrong passwords count against the link (readers who know it never use the budget up).
        await consume(ctx, "publicLinkPasswordLink", found._id);
        return { status: "password_incorrect" as const };
      }
    }
    // End-to-end encrypted notes (docs/E2EE_DESIGN.md §9): an encrypted link gets the sealed rows and the
    // link's note key wrap (the page opens them with the key in the URL fragment); a published readable copy
    // is served as it was published. A plain link made before the note was encrypted shows nothing.
    if (isSealed(doc)) {
      if (found.plainCopy) {
        const copy = await servedCopy(ctx, found, doc);
        if (!copy) return { status: "not_found" as const };
        await ctx.db.patch(found._id, { viewCount: found.viewCount + 1 });
        return { ...copy, allowIndexing: found.allowIndexing, theme: found.theme ?? ("note" as const) };
      }
      if (!found.e2ee) return { status: "not_found" as const };
      await ctx.db.patch(found._id, { viewCount: found.viewCount + 1 });
      return { ...(await sealedShare(ctx, found, doc)), allowIndexing: false, theme: found.theme ?? ("note" as const), description: null };
    }
    await ctx.db.patch(found._id, { viewCount: found.viewCount + 1 });
    // Links show only titles every reader of this page may see (never a restricted page's, nor one from
    // another Personal or workspace).
    // Synced blocks show their content when it's from this note's own place; content from another place
    // (which the note's readers may not be allowed to see) is left out (lib/synced.ts).
    const synced = await withSyncedShared(ctx, doc, (await liveBlocks(ctx, doc._id)).map(toWireBlock));
    const blocks = await sharedLabels(ctx, doc, synced.blocks);
    const collections = await publicCollections(ctx, doc, blocks as { type: string; props: Record<string, unknown> }[]);
    // Attachments of this document only, via short-lived signed URLs.
    const site = process.env.CONVEX_SITE_URL ?? "";
    const exp = Date.now() + 60 * 60_000;
    const fileUrls: Record<string, string> = {};
    // Each block's own file, and the images in flowchart shapes.
    for (const fileId of blocksFileIds(blocks).slice(0, 2000)) {
      const file = await ctx.db
        .query("files")
        .withIndex("by_public_id", (q) => q.eq("publicId", fileId))
        .unique();
      if (!file || (file.documentId !== doc._id && !(file.documentId && synced.sources.includes(file.documentId))) || file.status !== "ready") continue;
      fileUrls[fileId] = `${site}/files/${fileId}?exp=${exp}&sig=${await signFileUrl(`${fileId}:${exp}`)}`;
    }
    // The note's own theme image, if it has one (only a file stored with this document).
    let coverUrl: string | null = null;
    let coverPalette: Doc<"files">["palette"] | null = null;
    if (doc.cover.kind === "image" && doc.cover.value) {
      const coverId = doc.cover.value;
      const file = await ctx.db
        .query("files")
        .withIndex("by_public_id", (q) => q.eq("publicId", coverId))
        .unique();
      if (file && file.documentId === doc._id && file.status === "ready") {
        coverUrl = `${site}/files/${coverId}?exp=${exp}&sig=${await signFileUrl(`${coverId}:${exp}`)}`;
        coverPalette = file.palette ?? null;
      }
    }
    return {
      status: "ok" as const,
      document: { title: doc.title, icon: doc.icon ?? null, style: doc.style, cover: doc.cover, coverUrl, coverPalette, updatedAt: doc.updatedAt },
      blocks,
      fileUrls,
      collections,
      allowIndexing: found.allowIndexing,
      theme: found.theme ?? ("note" as const),
      showDna: found.showDna === true,
      // For search engines and link previews, only when the owner let search engines find the page.
      description: found.allowIndexing ? doc.excerpt.slice(0, 200) : null,
    };
  },
});
