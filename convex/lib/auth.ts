// Centralized authentication and authorization. Every public query/mutation/action goes through these
// helpers; client-supplied user ids, roles or workspace ownership are never trusted.
import type { UserIdentity } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { fail } from "./errors";
import { isServerEdition } from "./edition";
import { assertNotGuest, isServerGuest } from "./serverGuest";
import { CLAIM_EMAIL_VERIFIED, CLAIM_MFA } from "./claims";
import { findActiveSession } from "./authStore";
import { deviceStatus } from "./devices";
import { hasValidScope, personalScope, sameScope, sameScopeRows, scopeOfRow, workspaceScope, type Scope, type ScopeArg, type ScopedRow } from "./scope";
import { syncedReferences } from "./syncedRefs";

type Ctx = QueryCtx | MutationCtx;
/** A membership role as stored (owner | admin | member). */
export type WorkspaceRole = Doc<"workspaceMembers">["role"];
/** Membership roles: every one of them takes a seat (lib/seats.ts). Guests have no membership. */
export type MemberRole = "owner" | "admin" | "member";
/** What a member may do with the workspace's content: full (edit), comment only, or view only. */
export type MemberAccess = "edit" | "comment" | "view";
/**
 * A membership's standing in one word, for "at least" checks: a member's access, then admin, then owner.
 * `requireWorkspace(…, "edit")` means "a member who can edit, an admin or the owner".
 */
export type WorkspaceLevel = MemberAccess | "admin" | "owner";
export type ShareRole = Doc<"documentPermissions">["role"];
export type Access = "none" | "read" | "comment" | "write" | "manage";
export type PlatformRole = NonNullable<Doc<"profiles">["platformRole"]>;

const LEVEL_RANK: Record<WorkspaceLevel, number> = { view: 0, comment: 1, edit: 2, admin: 3, owner: 4 };
const ACCESS_RANK: Record<Access, number> = { none: -1, read: 0, comment: 1, write: 2, manage: 3 };

export { CLAIM_EMAIL_VERIFIED, CLAIM_MFA };

/**
 * The old member role names, still accepted as input from older clients (the paused Mac app) when inviting
 * or changing a role, and stored as Member with the matching access. Stored rows never hold them.
 * Remove after the Mac catch-up (docs/ACCOUNT_MODEL_PLAN.md §3b).
 */
const OLD_ROLE_INPUT_ACCESS: Record<"editor" | "commenter" | "viewer", MemberAccess> = { editor: "edit", commenter: "comment", viewer: "view" };

/** A membership as the product sees it: owner | admin | member, and for members their access. */
export function normalizeMembership(m: { role: WorkspaceRole; memberAccess?: MemberAccess }): { role: MemberRole; memberAccess: MemberAccess } {
  if (m.role === "owner" || m.role === "admin") return { role: m.role, memberAccess: "edit" };
  return { role: "member", memberAccess: m.memberAccess ?? "edit" };
}

/** The role and access an invitation or role change asks for (old role names from older clients map to Member + access). */
export function requestedRole(role: "admin" | "member" | "editor" | "commenter" | "viewer", memberAccess?: MemberAccess): { role: "admin" | "member"; memberAccess?: MemberAccess } {
  if (role === "admin") return { role: "admin" };
  return { role: "member", memberAccess: role === "member" ? (memberAccess ?? "edit") : OLD_ROLE_INPUT_ACCESS[role] };
}

export function memberLevel(m: { role: WorkspaceRole; memberAccess?: MemberAccess }): WorkspaceLevel {
  const n = normalizeMembership(m);
  return n.role === "member" ? n.memberAccess : n.role;
}

export function levelAtLeast(level: WorkspaceLevel, min: WorkspaceLevel): boolean {
  return LEVEL_RANK[level] >= LEVEL_RANK[min];
}

/** Whether a membership is at least `min` (e.g. "edit": a member who can edit, an admin or the owner). */
export function memberAtLeast(m: { role: WorkspaceRole; memberAccess?: MemberAccess } | null | undefined, min: WorkspaceLevel): boolean {
  return Boolean(m && levelAtLeast(memberLevel(m), min));
}

export function accessAtLeast(access: Access, min: Access): boolean {
  return ACCESS_RANK[access] >= ACCESS_RANK[min];
}

function maxAccess(a: Access, b: Access): Access {
  return ACCESS_RANK[a] >= ACCESS_RANK[b] ? a : b;
}

/** Access a page grant gives. */
export function roleToAccess(role: ShareRole): Access {
  switch (role) {
    case "editor":
      return "write";
    case "commenter":
      return "comment";
    case "viewer":
      return "read";
  }
}

/** Access a membership gives to the workspace's (non-restricted) content: owners and admins manage it. */
export function memberToAccess(m: { role: WorkspaceRole; memberAccess?: MemberAccess }): Access {
  const level = memberLevel(m);
  return level === "owner" || level === "admin" ? "manage" : level === "edit" ? "write" : level === "comment" ? "comment" : "read";
}

/** The highest page-grant role someone with `access` may give (never more than their own access). */
export function maxShareRoleFor(access: Access): ShareRole | null {
  return access === "manage" || access === "write" ? "editor" : access === "comment" ? "commenter" : access === "read" ? "viewer" : null;
}

export function shareRoleAtMost(role: ShareRole, max: ShareRole): boolean {
  return ACCESS_RANK[roleToAccess(role)] <= ACCESS_RANK[roleToAccess(max)];
}

/** Whether the owner asked to delete this workspace (it's read-only for them and hidden from others until purged). */
export function isScheduledForDeletion(workspace: Doc<"workspaces">): boolean {
  return workspace.deletionScheduledFor !== undefined;
}

export interface VerifiedClaims {
  emailVerified: boolean;
  mfa: boolean;
}

export function claimsOf(identity: UserIdentity): VerifiedClaims {
  const raw = identity as unknown as Record<string, unknown>;
  const emailVerified = identity.emailVerified === true || raw[CLAIM_EMAIL_VERIFIED] === true;
  const mfa = raw[CLAIM_MFA] === true;
  return { emailVerified, mfa };
}

export function enforcementFlags() {
  return {
    requireVerifiedEmail: process.env.FOLEVI_REQUIRE_VERIFIED_EMAIL !== "false",
  };
}

export async function requireIdentity(ctx: { auth: Ctx["auth"] }): Promise<UserIdentity> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) fail("unauthenticated", "Sign in to continue.");
  return identity;
}

/**
 * Enforces the verified-email requirement carried as a signed claim in the identity token. Two-step
 * verification is optional for everyone except platform admins (see requirePlatformRole).
 */
export function assertIdentityClaims(identity: UserIdentity): VerifiedClaims {
  const claims = claimsOf(identity);
  const flags = enforcementFlags();
  if (flags.requireVerifiedEmail && !claims.emailVerified) fail("email_unverified", "Verify your email address to continue.");
  return claims;
}

/** The Better Auth session id carried by the token (added by the Convex plugin). */
export function sessionIdOf(identity: UserIdentity): string | null {
  const raw = identity as unknown as Record<string, unknown>;
  return typeof raw.sessionId === "string" ? raw.sessionId : null;
}

/**
 * The session behind the token must still exist: signing out, revoking a session (Settings or admin),
 * resetting the password and account suspension all delete sessions, and that takes effect on the very
 * next backend call even though the short-lived token itself hasn't expired yet. Because live queries
 * read the session row, open subscriptions re-run (and fail) as soon as it's deleted.
 */
export async function requireActiveSession(ctx: Ctx, identity: UserIdentity): Promise<string> {
  const sessionId = sessionIdOf(identity);
  if (!sessionId || !(await findActiveSession(ctx, sessionId))) fail("unauthenticated", "This session has ended. Sign in again.");
  return sessionId;
}

export async function findProfile(ctx: Ctx, identity: UserIdentity): Promise<Doc<"profiles"> | null> {
  const profile = await ctx.db
    .query("profiles")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
  if (profile || !isServerEdition()) return profile;
  return await findMovedServerProfile(ctx, identity);
}

/**
 * Folevi Server: the token's issuer is the server's public address (the Better Auth Convex plugin signs with
 * CONVEX_SITE_URL), and that address changes when the owner turns Folevi Connect on or adds a domain. The account
 * itself doesn't change: the subject is this server's own Better Auth user id, and only this server's keys sign
 * tokens, so a profile with the same subject under an earlier issuer is the same person. It's found by subject,
 * and a mutation moves it to the new issuer so later lookups use the token index again. Never in Folevi Cloud,
 * whose issuer is fixed.
 */
async function findMovedServerProfile(ctx: Ctx, identity: UserIdentity): Promise<Doc<"profiles"> | null> {
  if (!identity.subject) return null;
  const rows = await ctx.db
    .query("profiles")
    .withIndex("by_auth_subject", (q) => q.eq("authSubject", identity.subject))
    .take(5);
  const moved = rows.find((p) => p.status !== "deleted" && p.authIssuer !== identity.issuer);
  if (!moved) return null;
  if ("patch" in ctx.db) {
    await (ctx as MutationCtx).db.patch(moved._id, { tokenIdentifier: identity.tokenIdentifier, authIssuer: identity.issuer });
    console.log(JSON.stringify({ event: "auth.server_issuer_moved", profileId: moved._id }));
    return { ...moved, tokenIdentifier: identity.tokenIdentifier, authIssuer: identity.issuer };
  }
  return moved;
}

/**
 * The signed-in person. Also enforces their plan's device limit: a device held at the limit (see
 * lib/devices.ts) is refused, except by the few functions that let it get unstuck (listing and signing out
 * devices, upgrading), which pass `allowOverDeviceLimit`.
 */
export async function requireProfile(ctx: Ctx, opts: { allowOverDeviceLimit?: boolean } = {}): Promise<Doc<"profiles">> {
  const identity = await requireIdentity(ctx);
  assertIdentityClaims(identity);
  const sessionId = await requireActiveSession(ctx, identity);
  const profile = await findProfile(ctx, identity);
  if (!profile) fail("profile_missing", "Finish setting up your account.");
  if (profile.status === "suspended") fail("suspended", "This account is suspended.");
  if (profile.status === "deleted") fail("account_deleted", "This account has been deleted.");
  if (!opts.allowOverDeviceLimit && !(await deviceStatus(ctx, profile, sessionId)).allowed) {
    fail("device_limit", "Your plan's device limit is reached. Sign out on another device or upgrade to use Folevi here.");
  }
  return profile;
}

/**
 * requireProfile for the queries the apps watch from the first page load: null in the moment after a new account
 * signs in and before its profile exists, instead of a "profile_missing" error (FOLEVI-CONVEX-5 in Sentry). The
 * query runs again by itself once the profile is created. Everything else requireProfile refuses still throws.
 */
export async function profileOnceCreated(ctx: Ctx): Promise<Doc<"profiles"> | null> {
  const identity = await requireIdentity(ctx);
  assertIdentityClaims(identity);
  await requireActiveSession(ctx, identity);
  return (await findProfile(ctx, identity)) ? await requireProfile(ctx) : null;
}

/** Like requireProfile, but returns null instead of throwing when signed out (for optional UI). */
export async function optionalProfile(ctx: Ctx): Promise<Doc<"profiles"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  const sessionId = sessionIdOf(identity);
  if (!sessionId || !(await findActiveSession(ctx, sessionId))) return null;
  const profile = await findProfile(ctx, identity);
  if (!profile || profile.status === "suspended" || profile.status === "deleted") return null;
  return profile;
}

export async function assertWritable(ctx: Ctx, profile: Doc<"profiles">): Promise<void> {
  const setting = await ctx.db
    .query("systemSettings")
    .withIndex("by_key", (q) => q.eq("key", "maintenance"))
    .unique();
  const value = setting?.value as { readOnly?: boolean } | undefined;
  if (value?.readOnly && !profile.platformRole) fail("maintenance", "Folevi is in read-only maintenance. Your changes are kept on this device.");
  if (profile.status === "pending_deletion") fail("forbidden", "This account is scheduled for deletion.");
}

export async function membership(
  ctx: Ctx,
  profileId: Id<"profiles">,
  workspaceId: Id<"workspaces">,
): Promise<Doc<"workspaceMembers"> | null> {
  return await ctx.db
    .query("workspaceMembers")
    .withIndex("by_workspace_profile", (q) => q.eq("workspaceId", workspaceId).eq("profileId", profileId))
    .unique();
}

export const DELETION_SCHEDULED_MESSAGE = "This workspace is scheduled for deletion. Cancel the deletion to make changes.";

/**
 * A team workspace the caller is a member of (at least `minLevel`). A workspace scheduled for deletion is
 * hidden from everyone but its owner, who may only read it (and cancel the deletion, which passes
 * `allowScheduledDeletion`).
 */
export async function requireWorkspace(
  ctx: Ctx,
  profile: Doc<"profiles">,
  workspacePublicId: string,
  minLevel: WorkspaceLevel = "view",
  opts: { allowScheduledDeletion?: boolean } = {},
): Promise<{ workspace: Doc<"workspaces">; member: Doc<"workspaceMembers"> }> {
  const workspace = await ctx.db
    .query("workspaces")
    .withIndex("by_public_id", (q) => q.eq("publicId", workspacePublicId))
    .unique();
  if (!workspace || workspace.status === "deleting") fail("not_found", "Workspace not found.");
  const member = await membership(ctx, profile._id, workspace._id);
  // Same error for "does not exist" and "not a member" to avoid leaking workspace existence.
  if (!member) fail("not_found", "Workspace not found.");
  const level = memberLevel(member);
  if (isScheduledForDeletion(workspace)) {
    if (level !== "owner") fail("not_found", "Workspace not found.");
    if (minLevel !== "view" && !opts.allowScheduledDeletion) fail("forbidden", DELETION_SCHEDULED_MESSAGE);
  }
  if (workspace.status === "suspended" && level !== "owner") fail("suspended", "This workspace is suspended.");
  if (!levelAtLeast(level, minLevel)) fail("forbidden", "You don't have permission to do that.");
  return { workspace, member };
}

/** A scope the caller may act in, and their standing there (they own their Personal). */
export interface ScopeAccess {
  scope: Scope;
  /** The team workspace; null in Personal. */
  workspace: Doc<"workspaces"> | null;
  member: Doc<"workspaceMembers"> | null;
  /** owner | admin | member ("owner" in your own Personal). */
  role: MemberRole;
  /** For "at least" checks (see WorkspaceLevel). */
  level: WorkspaceLevel;
}

/**
 * Resolves a client-named scope. Personal is always the caller's own (no profile id is accepted from the
 * client), where they are the owner; a workspace needs membership of at least `minLevel`.
 */
export async function resolveScope(ctx: Ctx, profile: Doc<"profiles">, arg: ScopeArg, minLevel: WorkspaceLevel = "view"): Promise<ScopeAccess> {
  if (arg.kind === "personal") {
    // Folevi Server: a guest's Personal is read-only (they have no library of their own).
    if (minLevel !== "view") assertNotGuest(profile);
    return { scope: personalScope(profile._id), workspace: null, member: null, role: "owner", level: "owner" };
  }
  const { workspace, member } = await requireWorkspace(ctx, profile, arg.workspaceId, minLevel);
  return { scope: workspaceScope(workspace._id), workspace, member, role: normalizeMembership(member).role, level: memberLevel(member) };
}

/**
 * The scope of an existing row (a folder, a tag, a collection…) when the caller may act in it: their own
 * Personal, or a workspace they're a member of (at least `minLevel`). Anything else reads as not found.
 */
export async function requireRowScope(ctx: Ctx, profile: Doc<"profiles">, row: ScopedRow, minLevel: WorkspaceLevel = "view", notFound = "Not found."): Promise<ScopeAccess> {
  if (!hasValidScope(row)) fail("not_found", notFound);
  const scope = scopeOfRow(row);
  if (scope.kind === "personal") {
    if (scope.profileId !== profile._id) fail("not_found", notFound);
    if (minLevel !== "view") assertNotGuest(profile);
    return { scope, workspace: null, member: null, role: "owner", level: "owner" };
  }
  const workspace = await ctx.db.get(scope.workspaceId);
  if (!workspace) fail("not_found", notFound);
  return await resolveScope(ctx, profile, { kind: "workspace", workspaceId: workspace.publicId }, minLevel);
}

/**
 * Pages nest at most this deep: a page, its parent and so on up to a top-level page. Creating or moving a
 * page deeper is refused (lib/create.ts, lib/syncEngine.ts), and every walk up a page's ancestors reads at
 * most this many pages.
 */
export const MAX_PAGE_DEPTH = 32;

/** A page and the pages above it, as access decisions read them. */
export interface PageChain {
  /** The page first, then its parent, up to the top-level page. */
  pages: Doc<"documents">[];
  /**
   * The walk reached a top-level page. False for a page nested deeper than MAX_PAGE_DEPTH (older data, or a
   * loop): what's above it is unknown, so callers treat it as restricted with no grant.
   */
  complete: boolean;
  /** Where in `pages` the restricted page nearest the top is (-1: none of them is restricted). */
  restrictedAt: number;
  /** The page's home folder (its own, or its top-level page's: nested pages live where their top-level note does). */
  homeFolderId: Id<"folders"> | undefined;
}

/** Reads a page's ancestors once (every access walk goes through here, so they all agree). */
export async function pageChain(ctx: Ctx, doc: Doc<"documents">): Promise<PageChain> {
  const pages: Doc<"documents">[] = [];
  let restrictedAt = -1;
  let homeFolderId: Id<"folders"> | undefined;
  let cursor: Doc<"documents"> | null = doc;
  for (let depth = 0; cursor && depth < MAX_PAGE_DEPTH; depth++) {
    const current: Doc<"documents"> = cursor;
    if (current.accessMode === "restricted") restrictedAt = pages.length;
    if (homeFolderId === undefined && current.folderId !== undefined) homeFolderId = current.folderId;
    pages.push(current);
    cursor = current.parentDocumentId ? await ctx.db.get(current.parentDocumentId) : null;
  }
  return { pages, complete: cursor === null, restrictedAt, homeFolderId };
}

/**
 * The pages of a chain whose grants reach the page at its start. With no restricted page: all of them (grants
 * are inherited). With one: the page, the pages between, and the restricted page nearest the top, never a page
 * above that one. A grant on an open page says nothing about a page someone restricted inside it: only the
 * people invited to the restriction (on it, or on a page inside it) get in. None when the walk didn't finish.
 */
export function pagesGranting(chain: PageChain): Doc<"documents">[] {
  if (!chain.complete) return [];
  return chain.restrictedAt >= 0 ? chain.pages.slice(0, chain.restrictedAt + 1) : chain.pages;
}

/** Who made the restricted page nearest the top of a chain (they manage it and what's under it). */
function restrictionMaker(chain: PageChain): Id<"profiles"> | undefined {
  return chain.complete && chain.restrictedAt >= 0 ? chain.pages[chain.restrictedAt]!.createdBy : undefined;
}

/**
 * The highest page grant `profile` holds on `doc` or a page above it that reaches it (pagesGranting), whether
 * a page on the way is restricted, who made that restriction, and the page's home folder.
 */
async function inheritedGrant(
  ctx: Ctx,
  profile: Doc<"profiles">,
  doc: Doc<"documents">,
): Promise<{ grant: Access; restricted: boolean; restrictedBy: Id<"profiles"> | undefined; homeFolderId: Id<"folders"> | undefined }> {
  const chain = await pageChain(ctx, doc);
  // Nested deeper than pages go: fail closed (restricted, no grant, no folder).
  if (!chain.complete) return { grant: "none", restricted: true, restrictedBy: undefined, homeFolderId: undefined };
  let grant: Access = "none";
  for (const page of pagesGranting(chain)) {
    const permission = await ctx.db
      .query("documentPermissions")
      .withIndex("by_document_profile", (q) => q.eq("documentId", page._id).eq("profileId", profile._id))
      .unique();
    if (permission) grant = maxAccess(grant, roleToAccess(permission.role));
  }
  return { grant, restricted: chain.restrictedAt >= 0, restrictedBy: restrictionMaker(chain), homeFolderId: chain.homeFolderId };
}

// ---------------------------------------------------------------- folder grants (docs/SHARING.md)

/** Folders nest at most MAX_FOLDER_DEPTH levels; the walk up is bounded a little above that. */
const FOLDER_WALK = 16;

/** Whether `profileId` holds any folder grant in `scope` (one indexed read; most people hold none). */
export async function hasFolderGrantsIn(ctx: Ctx, profileId: Id<"profiles">, scope: Scope): Promise<boolean> {
  const base = ctx.db.query("folderPermissions");
  const first = await (
    scope.kind === "personal"
      ? base.withIndex("by_profile_owner", (q) => q.eq("profileId", profileId).eq("ownerProfileId", scope.profileId))
      : base.withIndex("by_profile_workspace", (q) => q.eq("profileId", profileId).eq("workspaceId", scope.workspaceId))
  ).first();
  return first !== null;
}

/**
 * The folder and the folders above it, nearest first, that are live and in the same scope as `start` (a
 * deleted folder grants nothing: its notes moved to Drafts when it went).
 */
export async function folderChain(ctx: Ctx, folderId: Id<"folders"> | undefined, scope?: Scope): Promise<Doc<"folders">[]> {
  const out: Doc<"folders">[] = [];
  let id = folderId;
  for (let depth = 0; id && depth < FOLDER_WALK; depth++) {
    const f: Doc<"folders"> | null = await ctx.db.get(id);
    if (!f || f.deletedAt !== undefined || !hasValidScope(f)) break;
    if (scope && !sameScope(scopeOfRow(f), scope)) break;
    if (out.some((o) => o._id === f._id)) break;
    out.push(f);
    id = f.parentFolderId;
  }
  return out;
}

/** The highest folder grant `profileId` holds on `folderId` or a folder above it, and the folder that gives it. */
export async function folderChainGrant(ctx: Ctx, profileId: Id<"profiles">, folderId: Id<"folders"> | undefined, scope: Scope): Promise<{ grant: Access; via: Doc<"folders"> | null }> {
  let grant: Access = "none";
  let via: Doc<"folders"> | null = null;
  if (!folderId || !(await hasFolderGrantsIn(ctx, profileId, scope))) return { grant, via };
  for (const f of await folderChain(ctx, folderId, scope)) {
    const row = await ctx.db
      .query("folderPermissions")
      .withIndex("by_folder_profile", (q) => q.eq("folderId", f._id).eq("profileId", profileId))
      .unique();
    if (row && ACCESS_RANK[roleToAccess(row.role)] > ACCESS_RANK[grant]) {
      grant = roleToAccess(row.role);
      via = f;
    }
  }
  return { grant, via };
}

/**
 * Whether folder grants can reach this note at all: never an end-to-end encrypted or locked note (its key
 * is shared note by note, docs/E2EE_DESIGN.md §8.4), never synced content (it has no folder).
 */
export function folderGrantsReach(doc: Doc<"documents">): boolean {
  return doc.sealedAt === undefined && doc.locked !== true && doc.lockedVia === undefined && doc.kind !== "synced";
}

/** The access a folder grant gives `profileId` on `doc` (through its home folder or a folder above it). */
async function folderGrantOf(ctx: Ctx, profileId: Id<"profiles">, doc: Doc<"documents">, homeFolderId: Id<"folders"> | undefined): Promise<Access> {
  if (!homeFolderId || !folderGrantsReach(doc) || !hasValidScope(doc)) return "none";
  return (await folderChainGrant(ctx, profileId, homeFolderId, scopeOfRow(doc))).grant;
}

/** How someone stands on a folder (for sharing it and for opening it as a shared folder). */
export interface FolderAccessInfo {
  access: Access;
  /** Its Personal's owner, or a member of its workspace. */
  inScope: boolean;
  member: Doc<"workspaceMembers"> | null;
  /** Their folder grant on it or a folder above it (none for most people in its scope). */
  grant: Access;
  /** The folder that grant is on. */
  via: Doc<"folders"> | null;
}

/**
 * Access to a folder. In its scope: the Personal's owner and a workspace's owners and admins manage it,
 * members have their membership's access (raised by a folder grant). Anyone else only through a folder grant
 * on it or a folder above it (a guest). Same rules as documentAccess for suspended and departing places.
 */
export async function folderAccessInfo(ctx: Ctx, profile: Doc<"profiles">, folder: Doc<"folders">): Promise<FolderAccessInfo> {
  const none: FolderAccessInfo = { access: "none", inScope: false, member: null, grant: "none", via: null };
  if (folder.deletedAt !== undefined || !hasValidScope(folder)) return none;
  const scope = scopeOfRow(folder);
  if (scope.kind === "personal") {
    if (scope.profileId === profile._id) return { access: "manage", inScope: true, member: null, grant: "none", via: null };
    const owner = await ctx.db.get(scope.profileId);
    if (!owner || owner.status === "deleted") return none;
    const { grant, via } = await folderChainGrant(ctx, profile._id, folder._id, scope);
    return { ...none, access: personalGuestVerdict(owner, grant).access, grant, via };
  }
  const workspace = await ctx.db.get(scope.workspaceId);
  if (!workspace || workspace.status === "deleting") return none;
  const member = await membership(ctx, profile._id, workspace._id);
  if (isScheduledForDeletion(workspace)) {
    const v = scheduledVerdict(member);
    return { ...none, access: v.access, inScope: v.inScope, member: v.member };
  }
  const level = member ? memberLevel(member) : null;
  if (level === "owner" || level === "admin") return { access: workspace.status === "suspended" && level !== "owner" ? "read" : "manage", inScope: true, member, grant: "none", via: null };
  const { grant, via } = await folderChainGrant(ctx, profile._id, folder._id, scope);
  if (workspace.status === "suspended") return { access: member || grant !== "none" ? "read" : "none", inScope: member !== null, member, grant, via };
  const base: Access = member ? memberToAccess(member) : "none";
  return { access: maxAccess(base, grant), inScope: member !== null, member, grant, via };
}

/**
 * Effective access of `profile` to `doc`:
 * - Personal: the owner manages everything in it; anyone else only through a page grant on the page or
 *   an ancestor (a guest). Personal has no members.
 * - workspace-mode documents: the member's workspace role, raised by any explicit grant;
 * - restricted documents (or descendants of one): owners/admins and whoever made the restricted page
 *   manage; everyone else needs an explicit grant on the restricted page or a page inside it (a grant on
 *   an open page above the restriction doesn't reach in, see pagesGranting).
 */
export async function documentAccess(ctx: Ctx, profile: Doc<"profiles">, doc: Doc<"documents">): Promise<Access> {
  return (await documentAccessInfo(ctx, profile, doc)).access;
}

/** documentAccess, with how the caller stands in the page's scope (what sharing decisions need). */
export interface DocumentAccessInfo {
  access: Access;
  /** In the page's scope: its Personal's owner, or a member of its workspace. False for a guest. */
  inScope: boolean;
  /** Their membership of the page's workspace (null in Personal, or for a guest). */
  member: Doc<"workspaceMembers"> | null;
  /** The page or an ancestor is restricted to invited people. */
  restricted: boolean;
}

export async function documentAccessInfo(ctx: Ctx, profile: Doc<"profiles">, doc: Doc<"documents">): Promise<DocumentAccessInfo> {
  const info = await directAccessInfo(ctx, profile, doc);
  if (doc.kind !== "synced" || accessAtLeast(info.access, "write")) return info;
  // A synced block's content (lib/synced.ts) is part of every note that shows it: anyone who can read or edit
  // a note in the same place showing it can read or edit it there. Never through a note in another place, and
  // never more than editing (managing it is for whoever manages its place).
  return { ...info, access: maxAccess(info.access, await syncedAccessThroughNotes(ctx, profile, doc)) };
}

async function syncedAccessThroughNotes(ctx: Ctx, profile: Doc<"profiles">, source: Doc<"documents">): Promise<Access> {
  let best: Access = "none";
  for (const { note } of await syncedReferences(ctx, source)) {
    if (note.inTrash || note.kind === "synced" || !sameScopeRows(note, source)) continue;
    const access = (await directAccessInfo(ctx, profile, note)).access;
    best = maxAccess(best, access === "manage" ? "write" : access);
    if (best === "write") break;
  }
  return best;
}

async function directAccessInfo(ctx: Ctx, profile: Doc<"profiles">, doc: Doc<"documents">): Promise<DocumentAccessInfo> {
  if (!hasValidScope(doc)) return noAccess();
  const scope = scopeOfRow(doc);
  if (scope.kind === "personal") {
    // Folevi Server: notes a guest kept from before they were made one stay readable, not changeable.
    if (scope.profileId === profile._id) return { access: isServerGuest(profile) ? "read" : "manage", inScope: true, member: null, restricted: false };
    const owner = await ctx.db.get(scope.profileId);
    if (!owner || owner.status === "deleted") return noAccess();
    const { grant, homeFolderId } = await inheritedGrant(ctx, profile, doc);
    // A folder shared with them reaches the notes in it (docs/SHARING.md); the highest grant wins.
    const viaFolder = accessAtLeast(grant, "write") ? "none" : await folderGrantOf(ctx, profile._id, doc, homeFolderId);
    return personalGuestVerdict(owner, maxAccess(grant, viaFolder));
  }
  const workspace = await ctx.db.get(scope.workspaceId);
  if (!workspace || workspace.status === "deleting") return noAccess();
  const member = await membership(ctx, profile._id, workspace._id);
  if (isScheduledForDeletion(workspace)) return scheduledVerdict(member);
  const { grant, restricted, restrictedBy, homeFolderId } = await inheritedGrant(ctx, profile, doc);
  // A synced block's content isn't open to every member: they see it through the notes showing it (above).
  const closed = restricted || doc.kind === "synced";
  // Who manages what's closed besides owners and admins: whoever made the restriction, or the synced content.
  const closedBy = restricted ? restrictedBy : doc.kind === "synced" ? doc.createdBy : undefined;
  // A folder grant reaches the notes in the folder, never a restricted page (only its own invitations open
  // that), and is read only when it could raise what they have.
  const viaFolder = !closed && folderGrantCouldRaise(member, grant) ? await folderGrantOf(ctx, profile._id, doc, homeFolderId) : "none";
  return workspaceVerdict(profile._id, workspace, member, maxAccess(grant, viaFolder), closed, closedBy);
}

/** Whether a folder grant (at most "write") could raise a workspace member's or guest's access. */
function folderGrantCouldRaise(member: Doc<"workspaceMembers"> | null, grant: Access): boolean {
  const level = member ? memberLevel(member) : null;
  if (level === "owner" || level === "admin") return false;
  const base: Access = member ? memberToAccess(member) : "none";
  return !accessAtLeast(maxAccess(base, grant), "write");
}

function noAccess(): DocumentAccessInfo {
  return { access: "none", inScope: false, member: null, restricted: false };
}

/** Someone else's Personal page, for a person holding `grant` on it (or a page above it). */
function personalGuestVerdict(owner: Doc<"profiles">, grant: Access): DocumentAccessInfo {
  // A suspended account's Personal stays readable to the people it was shared with, nothing more.
  if (owner.status === "suspended") return { ...noAccess(), access: grant !== "none" ? "read" : "none" };
  return { ...noAccess(), access: grant };
}

/**
 * A workspace scheduled for deletion: its owner can still read it (to export or cancel); everyone else,
 * guests included, has lost it.
 */
function scheduledVerdict(member: Doc<"workspaceMembers"> | null): DocumentAccessInfo {
  return member && memberLevel(member) === "owner" ? { access: "read", inScope: true, member, restricted: false } : noAccess();
}

/**
 * A page of a live workspace, from the person's membership (if any) and their inherited grant. `closedBy` is
 * who made the restriction the page is under (the restricted page nearest the top), or synced content: while
 * they're a member they manage it and what's under it. Having made a page under someone else's restriction
 * gives nothing: there the grant decides, so a person taken off a restricted page loses its sub-pages too.
 */
function workspaceVerdict(
  profileId: Id<"profiles">,
  workspace: Doc<"workspaces">,
  member: Doc<"workspaceMembers"> | null,
  grant: Access,
  restricted: boolean,
  closedBy: Id<"profiles"> | undefined,
): DocumentAccessInfo {
  const level = member ? memberLevel(member) : null;
  const info = { inScope: member !== null, member, restricted };
  if (workspace.status === "suspended" && level !== "owner") {
    return { ...info, access: member || grant !== "none" ? "read" : "none" };
  }
  if (level === "owner" || level === "admin") return { ...info, access: "manage" };
  if (restricted) {
    if (closedBy === profileId && member) return { ...info, access: "manage" };
    return { ...info, access: grant };
  }
  const base: Access = member ? memberToAccess(member) : "none";
  return { ...info, access: maxAccess(base, grant) };
}

/**
 * documentAccess of many people on one page (who can be mentioned, notified…): the page's ancestors,
 * every grant on them and its Personal's owner or workspace are read once; then each person costs at
 * most a membership lookup (none for members passed to `knownMembers`). Same verdicts as documentAccess.
 */
export class PageAudience {
  private members = new Map<string, Doc<"workspaceMembers"> | null>();
  private constructor(
    private ctx: Ctx,
    private doc: Doc<"documents">,
    private grants: Map<string, Access>,
    private restricted: boolean,
    private restrictedBy: Id<"profiles"> | undefined,
    private owner: Doc<"profiles"> | null,
    private workspace: Doc<"workspaces"> | null,
  ) {}

  static async load(ctx: Ctx, doc: Doc<"documents">): Promise<PageAudience> {
    // The same walk as inheritedGrant, with every grant on each page that reaches this one instead of one person's.
    const grants = new Map<string, Access>();
    const chain = await pageChain(ctx, doc);
    // (A walk that didn't finish reads as restricted with no grants, as in inheritedGrant.)
    const restricted = !chain.complete || chain.restrictedAt >= 0;
    const homeFolderId = chain.complete ? chain.homeFolderId : undefined;
    for (const page of pagesGranting(chain)) {
      for (const g of await ctx.db
        .query("documentPermissions")
        .withIndex("by_document", (q) => q.eq("documentId", page._id))
        .collect()) {
        grants.set(g.profileId, maxAccess(grants.get(g.profileId) ?? "none", roleToAccess(g.role)));
      }
    }
    const scope = hasValidScope(doc) ? scopeOfRow(doc) : null;
    // Folder grants on its home folder and the folders above it (never on a restricted or encrypted note).
    if (scope && homeFolderId && !restricted && folderGrantsReach(doc)) {
      for (const f of await folderChain(ctx, homeFolderId, scope)) {
        for (const g of await ctx.db
          .query("folderPermissions")
          .withIndex("by_folder", (q) => q.eq("folderId", f._id))
          .collect()) {
          grants.set(g.profileId, maxAccess(grants.get(g.profileId) ?? "none", roleToAccess(g.role)));
        }
      }
    }
    const owner = scope?.kind === "personal" ? await ctx.db.get(scope.profileId) : null;
    const workspace = scope?.kind === "workspace" ? await ctx.db.get(scope.workspaceId) : null;
    return new PageAudience(ctx, doc, grants, restricted, restrictionMaker(chain), owner, workspace);
  }

  /** Everyone holding a grant that reaches the page: on it, or on a page above it (see pagesGranting). */
  get grantHolders(): Id<"profiles">[] {
    return [...this.grants.keys()] as Id<"profiles">[];
  }

  /** Memberships already in hand (e.g. the workspace's member list), so they aren't looked up again. */
  knownMembers(rows: Doc<"workspaceMembers">[]): void {
    for (const m of rows) if (this.workspace && m.workspaceId === this.workspace._id) this.members.set(m.profileId, m);
  }

  async access(profileId: Id<"profiles">): Promise<Access> {
    const doc = this.doc;
    if (!hasValidScope(doc)) return "none";
    const scope = scopeOfRow(doc);
    const grant = this.grants.get(profileId) ?? "none";
    if (scope.kind === "personal") {
      if (scope.profileId === profileId) return "manage";
      if (!this.owner || this.owner.status === "deleted") return "none";
      return personalGuestVerdict(this.owner, grant).access;
    }
    const workspace = this.workspace;
    if (!workspace || workspace.status === "deleting") return "none";
    let member = this.members.get(profileId);
    if (member === undefined) {
      member = await membership(this.ctx, profileId, workspace._id);
      this.members.set(profileId, member);
    }
    if (isScheduledForDeletion(workspace)) return scheduledVerdict(member).access;
    return workspaceVerdict(profileId, workspace, member, grant, this.restricted, this.restrictedBy).access;
  }
}

/**
 * Which pages of one scope the caller can open, for lists and counts: a number or list shown to a member
 * never includes a restricted page they can't open. Their standing in the scope is resolved once (by
 * resolveScope): in their own Personal, or as the workspace's owner or an admin, they can open everything
 * in it; for a member, a page with no restricted page above it (or itself restricted) is always open, and
 * only restricted ones need documentAccess. Verdicts and restriction walks are cached per call, so a list
 * of top-level pages costs no extra reads. Pages outside the scope always go through documentAccess.
 */
export class PageReader {
  private restricted = new Map<string, boolean>();
  private verdicts = new Map<string, boolean>();
  private docs = new Map<string, Doc<"documents"> | null>();
  private allInScope: boolean | undefined;
  /** `standing` null: the caller has no standing in the pages' scope (a guest), so every page goes through documentAccess. */
  constructor(
    private ctx: Ctx,
    private profile: Doc<"profiles">,
    private standing: Pick<ScopeAccess, "scope" | "level"> | null,
  ) {}

  /**
   * A reader for the pages of `scope` that never fails: their own Personal, or a workspace where
   * resolveScope would let them read; anyone else (a guest, or a member who has lost the workspace to a
   * suspension or a scheduled deletion) gets one that decides every page through documentAccess.
   */
  static async forScope(ctx: Ctx, profile: Doc<"profiles">, scope: Scope): Promise<PageReader> {
    if (scope.kind === "personal") return new PageReader(ctx, profile, scope.profileId === profile._id ? { scope, level: "owner" } : null);
    const workspace = await ctx.db.get(scope.workspaceId);
    const member = workspace && workspace.status !== "deleting" ? await membership(ctx, profile._id, workspace._id) : null;
    if (!workspace || !member) return new PageReader(ctx, profile, null);
    const level = memberLevel(member);
    if ((isScheduledForDeletion(workspace) || workspace.status === "suspended") && level !== "owner") return new PageReader(ctx, profile, null);
    return new PageReader(ctx, profile, { scope, level });
  }

  /** Has standing in the scope (not a guest): pages outside a restriction are open to them. */
  get hasStanding(): boolean {
    return this.standing !== null;
  }

  /** Opens everything in the scope (their own Personal, or its owner / an admin). */
  get opensEverything(): boolean {
    if (!this.standing) return false;
    return this.standing.scope.kind === "personal" || this.standing.level === "owner" || this.standing.level === "admin";
  }

  /**
   * Opens every page of the scope: opensEverything, or a member of a workspace without a single restricted
   * page (one indexed read, cached). Counts use it to skip reading each page.
   */
  async opensAllInScope(): Promise<boolean> {
    if (this.allInScope === undefined) {
      const standing = this.standing;
      if (!standing) this.allInScope = false;
      else if (this.opensEverything) this.allInScope = true;
      else {
        const scope = standing.scope;
        this.allInScope =
          scope.kind === "workspace" &&
          (await this.ctx.db
            .query("documents")
            .withIndex("by_workspace_access", (q) => q.eq("workspaceId", scope.workspaceId).eq("accessMode", "restricted"))
            .first()) === null;
      }
    }
    return this.allInScope;
  }

  private async get(id: Id<"documents">): Promise<Doc<"documents"> | null> {
    if (!this.docs.has(id)) this.docs.set(id, await this.ctx.db.get(id));
    return this.docs.get(id) ?? null;
  }

  /**
   * The page or a page above it is restricted to invited people. A page nested deeper than pages go
   * (MAX_PAGE_DEPTH) counts as restricted: documentAccess decides it, and refuses.
   */
  private async underRestriction(doc: Doc<"documents">): Promise<boolean> {
    const chain: string[] = [];
    let found = false;
    let settled = false;
    let cursor: Doc<"documents"> | null = doc;
    for (let depth = 0; cursor && depth < MAX_PAGE_DEPTH; depth++) {
      const known = this.restricted.get(cursor._id);
      if (known !== undefined) {
        found = known;
        settled = true;
        break;
      }
      chain.push(cursor._id);
      // A synced block's content counts as restricted: documentAccess decides it (through its notes).
      if (cursor.accessMode === "restricted" || cursor.kind === "synced") {
        found = true;
        settled = true;
        break;
      }
      cursor = cursor.parentDocumentId ? await this.get(cursor.parentDocumentId) : null;
    }
    if (!settled && cursor !== null) found = true;
    // Everything walked sits under the same verdict (a restricted page marks itself and those below it).
    for (const id of chain) this.restricted.set(id, found);
    return found;
  }

  /** Whether the caller can open (at least read) `doc`. */
  async canOpen(doc: Doc<"documents">): Promise<boolean> {
    const known = this.verdicts.get(doc._id);
    if (known !== undefined) return known;
    let ok: boolean;
    if (!this.standing || !hasValidScope(doc) || !sameScope(scopeOfRow(doc), this.standing.scope)) ok = accessAtLeast(await documentAccess(this.ctx, this.profile, doc), "read");
    else if (this.opensEverything) ok = true;
    // A member: every page outside a restriction is open to them (at least view); a restricted one needs a
    // grant (or being its creator), which documentAccess decides.
    else if (!(await this.underRestriction(doc))) ok = true;
    else ok = accessAtLeast(await documentAccess(this.ctx, this.profile, doc), "read");
    this.verdicts.set(doc._id, ok);
    return ok;
  }

  /** canOpen by id (a missing page can't be opened). */
  async canOpenId(id: Id<"documents">): Promise<boolean> {
    const doc = await this.get(id);
    return doc !== null && (await this.canOpen(doc));
  }

  /** The pages of `docs` the caller can open, in order. */
  async filter(docs: Doc<"documents">[]): Promise<Doc<"documents">[]> {
    const out: Doc<"documents">[] = [];
    for (const d of docs) if (await this.canOpen(d)) out.push(d);
    return out;
  }
}

export async function getDocumentByPublicId(ctx: Ctx, publicId: string): Promise<Doc<"documents"> | null> {
  return await ctx.db
    .query("documents")
    .withIndex("by_public_id", (q) => q.eq("publicId", publicId))
    .unique();
}

export async function requireDocument(
  ctx: Ctx,
  profile: Doc<"profiles">,
  publicId: string,
  need: Access,
): Promise<{ doc: Doc<"documents">; access: Access }> {
  const doc = await getDocumentByPublicId(ctx, publicId);
  if (!doc) fail("not_found", "Document not found.");
  const access = await documentAccess(ctx, profile, doc);
  if (access === "none") fail("not_found", "Document not found.");
  if (!accessAtLeast(access, need)) fail("forbidden", "You don't have permission to do that.");
  return { doc, access };
}

export async function requirePlatformRole(ctx: Ctx, roles: PlatformRole[]): Promise<Doc<"profiles">> {
  const profile = await requireProfile(ctx);
  if (!profile.platformRole || !roles.includes(profile.platformRole)) {
    // Admin endpoints look like they don't exist to everyone else.
    fail("not_found", "Not found.");
  }
  // Two-step verification is optional for accounts, but the admin console always requires it. Checked
  // after the role so nobody else learns that an admin area exists. A Folevi Server's owner and admins are the
  // exception (docs/self-hosting/CONTRACT.md 7.1): the server's own admin panel doesn't require it.
  const identity = await requireIdentity(ctx);
  if (!isServerEdition() && !claimsOf(identity).mfa) fail("mfa_required", "Turn on two-step verification to use the admin console.");
  return profile;
}

export const ALL_ADMIN_ROLES: PlatformRole[] = ["super_admin", "support_admin", "ops_admin"];
