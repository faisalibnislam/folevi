// A connected app or API token asking to share (get_sharing, publish_note, invite_to_note, stop_sharing). Publishing
// and inviting never happen here: they wait in Changes for the person, whatever their review setting, because what
// someone has seen can't be taken back, and a note an app reads can hold words meant to steer it. Turning a link off
// or taking someone off does happen at once.
import type { Doc } from "../../_generated/dataModel";
import type { QueryCtx } from "../../_generated/server";
import { link, type Place, type Reach } from "../../mcp";
import { proposeInvite, proposePublish } from "../../proposals";
import { inviteCheck, preparePublicLink, revokeGrantAs, revokePageInviteAs, revokePublicLinkAs, sharingOf } from "../../sharing";
import { failE2ee, isSealed } from "../e2ee/state";
import { fail } from "../errors";
import { publicLinkUrl } from "../notify";
import { editable, str, type AppHandler, type AppWrite } from "./types";

const NOT_YOURS = "That page was shared with you, so only its people can share it.";
/** The roles by the names apps use. */
const ROLES = { view: "viewer", comment: "commenter", edit: "editor" } as const;
const roleName = (role: string) => (Object.entries(ROLES).find(([, r]) => r === role)?.[0] ?? role);

async function shareable(ctx: QueryCtx, w: Pick<AppWrite, "reach" | "profile" | "places">, noteId: string): Promise<Doc<"documents">> {
  const doc = await editable(ctx, w, noteId, { own: NOT_YOURS });
  if (isSealed(doc)) failE2ee("e2ee_unavailable", "Encrypted notes can only be shared in Folevi.");
  return doc;
}

export async function getSharing(ctx: QueryCtx, w: { reach: Reach; profile: Doc<"profiles">; places: Place[] }, a: Record<string, unknown>): Promise<Record<string, unknown>> {
  const doc = await shareable(ctx, w, str(a.noteId));
  const s = await sharingOf(ctx, w.profile, { documentId: doc.publicId });
  const iso = (at: number | null) => (at === null ? null : new Date(at).toISOString());
  return {
    noteId: doc.publicId,
    restricted: s.accessMode === "restricted",
    canPublish: s.canManage && s.publicLinksAvailable,
    canInvite: s.canShare,
    links: s.links.map((l) => ({ linkId: l.id, startsWith: l.tokenHint, expiresAt: iso(l.expiresAt), expired: l.expired, password: l.hasPassword, views: l.viewCount, createdAt: iso(l.createdAt) })),
    people: s.people.map((p) => ({ personId: p.profileId, name: p.displayName, ...(p.email ? { email: p.email } : {}), role: roleName(p.role) })),
    invitations: s.pendingInvites.map((i) => ({ invitationId: i.id, email: i.email, role: roleName(i.role), expired: i.expired })),
  };
}

export const publish: AppHandler = async (w) => {
  const { ctx, profile, a, writer, requestKey } = w;
  const doc = await shareable(ctx, w, str(a.noteId));
  const expiresAt = a.expiresAt === undefined ? undefined : Date.parse(str(a.expiresAt));
  if (expiresAt !== undefined && !Number.isFinite(expiresAt)) fail("invalid_argument", "expiresAt must be a time as ISO 8601, like 2027-01-31T00:00:00Z.");
  const { token, prepared } = await preparePublicLink(ctx, profile, { documentId: doc.publicId, expiresAt, ...(typeof a.password === "string" ? { password: a.password } : {}) });
  const waiting = await proposePublish(ctx, profile, doc, prepared, writer, requestKey);
  return {
    result: { noteId: doc.publicId, title: doc.title || "Untitled", ...waiting, publicUrl: publicLinkUrl(token), note: "The link opens nothing until the person accepts it in Folevi. It's shown only this once." },
    targets: [doc.publicId],
  };
};

export const invite: AppHandler = async (w) => {
  const { ctx, profile, a, writer, requestKey } = w;
  const doc = await shareable(ctx, w, str(a.noteId));
  const role = ROLES[str(a.role) as keyof typeof ROLES];
  const email = await inviteCheck(ctx, profile, { documentId: doc.publicId, email: str(a.email), role });
  return { result: { noteId: doc.publicId, title: doc.title || "Untitled", ...(await proposeInvite(ctx, profile, doc, { email, role }, writer, requestKey)), url: link(doc.publicId) }, targets: [doc.publicId] };
};

export const stopSharing: AppHandler = async (w) => {
  const { ctx, profile, a } = w;
  const doc = await shareable(ctx, w, str(a.noteId));
  const given = ["linkId", "personId", "invitationId"].filter((k) => a[k] !== undefined);
  if (given.length !== 1) fail("invalid_argument", "Say one thing to stop: linkId, personId or invitationId (see get_sharing).");
  const now = await sharingOf(ctx, profile, { documentId: doc.publicId });
  const missing = () => fail("not_found", "This note isn't shared that way. See get_sharing.");
  if (a.linkId !== undefined) {
    if (!now.links.some((l) => l.id === a.linkId)) missing();
    await revokePublicLinkAs(ctx, profile, { linkId: str(a.linkId) });
  } else if (a.personId !== undefined) {
    if (!now.people.some((p) => p.profileId === a.personId)) missing();
    await revokeGrantAs(ctx, profile, { documentId: doc.publicId, profileId: str(a.personId) });
  } else {
    if (!now.pendingInvites.some((i) => i.id === a.invitationId)) missing();
    await revokePageInviteAs(ctx, profile, { inviteId: str(a.invitationId) });
  }
  return { result: { noteId: doc.publicId, stopped: true }, targets: [doc.publicId] };
};
