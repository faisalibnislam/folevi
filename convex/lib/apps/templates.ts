// Templates for the REST API (convex/restApi.ts): the ones a token can start a note from, and the note itself. The
// note is made by the sync engine, as New page from template makes it in the app. In an encrypted place templates are
// copied on the person's device, so there they're neither listed nor used.
import { ulid } from "@folevi/editor-schema";
import type { Doc } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { encryptedPlace, scopeArgOf, type Place, type Writer } from "../../mcp";
import { requireCreate } from "../ai/tools/propose";
import { accessAtLeast, assertWritable, documentAccess, getDocumentByPublicId, PageReader } from "../auth";
import { failE2ee, isSealed } from "../e2ee/state";
import { fail, type ErrorCode } from "../errors";
import { inScope } from "../scope";
import { builtInTemplateEnabled, SyncEngine } from "../syncEngine";
import { BUILT_IN_TEMPLATES } from "../templates";
import { folderHere } from "./types";

const BUILT_IN = "builtin:";
/** Templates listed per place. */
const MAX_PER_PLACE = 200;
const NOT_HERE = "There's no template with that id that this token can use. GET /api/v1/templates lists them.";

/** The person's own templates in `places` (ones they can read, by title), then Folevi's built-in ones. */
export async function listTemplates(ctx: QueryCtx, profile: Doc<"profiles">, places: Place[]) {
  const out: { id: string; title: string; place: { id: string; name: string } | null }[] = [];
  for (const p of places) {
    const s = p.scope;
    if (await encryptedPlace(ctx, s)) continue;
    const rows = await (
      s.kind === "personal"
        ? ctx.db.query("documents").withIndex("by_owner_kind", (q) => q.eq("ownerProfileId", s.profileId).eq("kind", "template"))
        : ctx.db.query("documents").withIndex("by_workspace_kind", (q) => q.eq("workspaceId", s.workspaceId).eq("kind", "template"))
    ).take(MAX_PER_PLACE);
    const reader = await PageReader.forScope(ctx, profile, s);
    const open = await reader.filter(rows.filter((d) => !d.inTrash && d.deletedAt === undefined && !isSealed(d)));
    out.push(...open.map((d) => ({ id: d.publicId, title: d.title || "Untitled", place: { id: p.id, name: p.name } })).sort((a, b) => a.title.localeCompare(b.title)));
  }
  const off = new Set((await ctx.db.query("builtInTemplates").take(100)).filter((r) => !r.enabled).map((r) => r.key));
  for (const t of BUILT_IN_TEMPLATES) if (!off.has(t.key)) out.push({ id: `${BUILT_IN}${t.key}`, title: t.name, place: null });
  return out;
}

/** Refuses a template that isn't one, or that this token or its person can't open. */
async function requireTemplate(ctx: QueryCtx, profile: Doc<"profiles">, places: Place[], templateId: string): Promise<void> {
  if (templateId.startsWith(BUILT_IN)) {
    const key = templateId.slice(BUILT_IN.length);
    if (!BUILT_IN_TEMPLATES.some((t) => t.key === key) || !(await builtInTemplateEnabled(ctx, key))) fail("not_found", NOT_HERE);
    return;
  }
  const doc = await getDocumentByPublicId(ctx, templateId);
  if (!doc || doc.kind !== "template" || doc.inTrash || doc.deletedAt !== undefined || isSealed(doc)) fail("not_found", NOT_HERE);
  const from = places.find((p) => inScope(doc, p.scope));
  if (!from || (await encryptedPlace(ctx, from.scope)) || !accessAtLeast(await documentAccess(ctx, profile, doc), "read")) fail("not_found", NOT_HERE);
}

/** Makes a note in `place` from a template. */
export async function noteFromTemplate(ctx: MutationCtx, profile: Doc<"profiles">, places: Place[], place: Place, input: { title: string; templateId: string; folderId?: string }, writer: Writer): Promise<{ id: string; title: string }> {
  await assertWritable(ctx, profile);
  await requireCreate(ctx, profile, place.scope);
  await requireTemplate(ctx, profile, places, input.templateId);
  if (input.folderId !== undefined && (await folderHere(ctx, places, input.folderId)).place.id !== place.id) fail("not_found", "That folder isn't in this place.");
  const sealed = (): never => failE2ee("e2ee_device_only", "This place is end-to-end encrypted, so notes from templates are made in Folevi.");
  if (await encryptedPlace(ctx, place.scope)) sealed();
  const id = ulid();
  const title = input.title.trim().slice(0, 200);
  const [made] = await new SyncEngine(ctx, profile, writer.device.slice(0, 64), "app").applyAll(scopeArgOf(place), [
    { opId: ulid(), kind: "document.create", document: { id, parentDocumentId: null, folderId: input.folderId ?? null, kind: "document", title, icon: null, templateId: input.templateId } },
  ]);
  if (made?.status !== "applied") {
    // A folder that's always encrypted, in a place that otherwise isn't.
    if (made?.error?.code.startsWith("e2ee")) sealed();
    fail((made?.error?.code ?? "conflict") as ErrorCode, made?.error?.message ?? "That note couldn't be made.");
  }
  return { id, title };
}
