// A folder going to another place, moved (convex/moves.ts) or copied (convex/copies.ts): its folders are made
// again there, with the same names, colours and order, and its notes follow a batch at a time.
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { folderDepth, folderHeight, MAX_FOLDER_DEPTH, rankBetween, ulid } from "@folevi/editor-schema";
import { folderLinks, scopeFolders, TOO_DEEP } from "../organization";
import { requireRowScope, resolveScope, type WorkspaceLevel } from "./auth";
import { failE2ee, requirePlainWriteInScope } from "./e2ee/state";
import { lockOfFolder } from "./e2ee/sealedRows";
import { fail, refusalMessage } from "./errors";
import { inScope, insertScoped, type Scope } from "./scope";
import { nextSeq } from "./seq";

const folderBy = async (ctx: MutationCtx, publicId: string) =>
  await ctx.db
    .query("folders")
    .withIndex("by_public_id", (q) => q.eq("publicId", publicId))
    .unique();

/** A folder of `scope` to put notes or folders in. Never an always encrypted one: what arrives isn't encrypted. */
export async function folderIn(ctx: MutationCtx, scope: Scope, publicId: string): Promise<Doc<"folders">> {
  const folder = await folderBy(ctx, publicId);
  if (!folder || !inScope(folder, scope) || folder.deletedAt) fail("not_found", "Folder not found.");
  if ((await lockOfFolder(ctx, folder._id)) !== undefined) failE2ee("e2ee_required", "That folder is always encrypted. Pick another one, then encrypt the notes on your device.");
  return folder;
}

/** The folder to move or copy, for someone with at least `level` where it is. */
export async function folderToTake(ctx: MutationCtx, profile: Doc<"profiles">, publicId: string, level: WorkspaceLevel): Promise<{ folder: Doc<"folders">; from: Scope }> {
  const folder = await folderBy(ctx, publicId);
  if (!folder || folder.deletedAt) fail("not_found", "Folder not found.");
  const { scope } = await requireRowScope(ctx, profile, folder, level, "Folder not found.");
  return { folder, from: scope };
}

/** Encrypted folders stay on the device's side: the server can't read their names or notes. */
export async function requirePlainFolders(ctx: MutationCtx, folders: Doc<"folders">[], done: "moved" | "copied"): Promise<void> {
  if (folders.some((f) => f.sealedName || f.locked) || (await lockOfFolder(ctx, folders[0]!._id)) !== undefined) {
    failE2ee("e2ee_device_only", `Encrypted folders can't be ${done} to another place. Copy their notes instead.`);
  }
}

/** The place a folder is on its way to, asked again at each background step: null once they can't add there. */
export async function stillOpen(ctx: MutationCtx, profile: Doc<"profiles">, destination: Parameters<typeof resolveScope>[2]): Promise<Scope | null> {
  try {
    const { scope } = await resolveScope(ctx, profile, destination, "edit");
    await requirePlainWriteInScope(ctx, scope);
    return scope;
  } catch (e) {
    if (refusalMessage(e) === null) throw e;
    return null;
  }
}

/** Between two steps, so a big folder stays under what a deployment may write in a second. */
export const STEP_PAUSE_MS = 1000;

/** What the person is told when `stillOpen` says no. */
export const NO_LONGER_OPEN = "You can't add notes there any more.";

/** Why a folder's twin can't take more notes: it was deleted, or made always encrypted, since the last step. */
export async function twinProblem(ctx: MutationCtx, id: Id<"folders">): Promise<string | null> {
  const twin = await ctx.db.get(id);
  if (!twin || twin.deletedAt) return "The new folder was deleted.";
  if ((await lockOfFolder(ctx, id)) !== undefined) return "The new folder is always encrypted now.";
  return null;
}

/**
 * Makes `subtree` (folderSubtree: the folder first, parents before their subfolders) again in `scope`, inside
 * `parentFolderId` or at the top level. Returns each folder's twin.
 */
export async function twinFolders(ctx: MutationCtx, profile: Doc<"profiles">, subtree: Doc<"folders">[], scope: Scope, parentFolderId: string | null, name: string): Promise<Map<Id<"folders">, Id<"folders">>> {
  const root = subtree[0]!;
  const parent = parentFolderId ? await folderIn(ctx, scope, parentFolderId) : null;
  const there = await scopeFolders(ctx, scope);
  const depth = parent ? folderDepth(folderLinks(there), parent._id) : 0;
  // The folder itself is the top of its own little tree here, wherever it sits now.
  const own = folderLinks(subtree).map((f) => (f.id === root._id ? { ...f, parentFolderId: null } : f));
  if (depth + folderHeight(own, root._id) > MAX_FOLDER_DEPTH) fail("invalid_argument", TOO_DEEP);
  const last =
    there
      .filter((f) => !f.deletedAt)
      .map((f) => f.rank)
      .sort()
      .pop() ?? null;
  const seq = await nextSeq(ctx, scope);
  const now = Date.now();
  const twins = new Map<Id<"folders">, Id<"folders">>();
  for (const f of subtree) {
    const isRoot = f._id === root._id;
    const id = await insertScoped(ctx, "folders", scope, {
      publicId: ulid(),
      parentFolderId: isRoot ? parent?._id : twins.get(f.parentFolderId!),
      name: isRoot ? name.slice(0, 80) : f.name,
      icon: f.icon,
      color: f.color,
      rank: isRoot ? rankBetween(last, null) : f.rank,
      createdBy: profile._id,
      createdAt: now,
      updatedAt: now,
      seq,
    });
    twins.set(f._id, id);
  }
  return twins;
}
