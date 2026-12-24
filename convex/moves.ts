// Move to: a note or a folder moved into another place, your Personal or a workspace where you can add pages.
// The note itself goes (lib/moveScope.ts says what goes with it and what ends), unlike Copy to (copies.ts),
// which leaves the original and makes a new one.
//
// A folder's folders are made again in the new place (lib/folderTwins.ts) and its notes move there one by one,
// a batch at a time. A note the person may not take, or that can't go (encrypted, too long, no room), stays in
// its folder, which then stays too; folders left empty are deleted. Notes and sub-pages in Trash stay in the Trash they're in.
import { v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { folderSubtree } from "./folderSharing";
import { accessAtLeast, assertWritable, documentAccess, requireDocument, requireProfile, resolveScope } from "./lib/auth";
import { requirePlainWriteInScope } from "./lib/e2ee/state";
import { fail } from "./lib/errors";
import { folderIn, folderToTake, NO_LONGER_OPEN, requirePlainFolders, STEP_PAUSE_MS, stillOpen, twinFolders, twinProblem } from "./lib/folderTwins";
import { internalMutation, mutation } from "./lib/functions";
import { MAX_BYTES, MAX_CALLS, moveNote, planMove, type MoveCost } from "./lib/moveScope";
import { consume } from "./lib/rateLimit";
import { sameScope, scopeOfRow, vScopeArg } from "./lib/scope";
import { nextSeq } from "./lib/seq";
import { endFolderSharing } from "./organization";

export const moveTo = mutation({
  args: {
    documentId: v.string(),
    /** Personal (always your own) or a workspace where you can add pages. */
    destination: vScopeArg,
    /** A folder there for the note (default: Drafts). */
    folderId: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    const { doc } = await requireDocument(ctx, profile, args.documentId, "read");
    const { scope, workspace } = await resolveScope(ctx, profile, args.destination, "edit");
    await consume(ctx, "bulk", profile._id);
    await requirePlainWriteInScope(ctx, scope);
    const folderId = args.folderId ? (await folderIn(ctx, scope, args.folderId))._id : undefined;
    const planned = await planMove(ctx, profile, doc, scope);
    if ("problem" in planned) fail("invalid_argument", planned.problem);
    const moved = await moveNote(ctx, profile, planned.plan, folderId);
    return { id: moved.publicId, title: moved.title, pages: planned.plan.pages.filter((p) => p.doc.kind !== "synced").length, place: workspace ? workspace.name : "Personal" };
  },
});

/** Notes one step looks at, and what it may have cost before it leaves the next note to the next step. */
const STEP_NOTES = 20;
const STEP_COST: MoveCost = { rows: 2000, bytes: 1_500_000, calls: 1200 };

const vMoveJob = v.object({
  profileId: v.id("profiles"),
  destination: vScopeArg,
  /** The folders, parents before their subfolders, each with its twin in the new place. */
  folders: v.array(v.object({ from: v.id("folders"), to: v.id("folders") })),
  /** The folder being worked through, and the last of its notes looked at (by when it was made). */
  at: v.number(),
  after: v.number(),
  moved: v.number(),
  left: v.number(),
  problem: v.optional(v.string()),
});
type MoveJob = Infer<typeof vMoveJob>;

/** The notes not looked at yet: they stay where they are when a move stops early. */
async function notesAhead(ctx: MutationCtx, job: MoveJob): Promise<number> {
  let n = 0;
  for (let i = job.at; i < job.folders.length; i++) {
    const docs = await ctx.db
      .query("documents")
      .withIndex("by_folder", (q) => q.eq("folderId", job.folders[i]!.from).gt("_creationTime", i === job.at ? job.after : 0))
      .take(1000);
    for (const d of docs) if (!d.inTrash && !d.parentDocumentId && (await seen(ctx, job.profileId, d))) n++;
  }
  return n;
}

/** Whether the person knows of this note: one restricted to other people stays without a word, not even in a count. */
async function seen(ctx: MutationCtx, profileId: Id<"profiles">, doc: Doc<"documents">): Promise<boolean> {
  if (doc.accessMode !== "restricted") return true;
  const profile = await ctx.db.get(profileId);
  return profile !== null && accessAtLeast(await documentAccess(ctx, profile, doc), "read");
}

/** Moves the next notes. The job as it stands after; `at` past the last folder when it's done. `before`: database calls made already. */
async function moveStep(ctx: MutationCtx, start: MoveJob, before = 0): Promise<MoveJob> {
  const job = { ...start };
  const profile = await ctx.db.get(job.profileId);
  if (!profile) return { ...job, at: job.folders.length };
  const scope = await stillOpen(ctx, profile, job.destination);
  if (!scope) return { ...job, left: job.left + (await notesAhead(ctx, job)), problem: NO_LONGER_OPEN, at: job.folders.length };
  const spent: MoveCost = { rows: 0, bytes: 0, calls: before };
  for (let looked = 0; job.at < job.folders.length; looked++) {
    if (looked >= STEP_NOTES || spent.rows > STEP_COST.rows || spent.bytes > STEP_COST.bytes || spent.calls > STEP_COST.calls) return job;
    const { from, to } = job.folders[job.at]!;
    const doc = await ctx.db
      .query("documents")
      .withIndex("by_folder", (q) => q.eq("folderId", from).gt("_creationTime", job.after))
      .first();
    if (!doc) {
      job.at++;
      job.after = 0;
      continue;
    }
    const previous = job.after;
    job.after = doc._creationTime;
    // A sub-page goes where its parent goes, whatever folder its own row names.
    if (doc.inTrash || doc.parentDocumentId) continue;
    if (!(await seen(ctx, job.profileId, doc))) {
      spent.calls += 10;
      continue;
    }
    const closed = await twinProblem(ctx, to);
    if (closed) {
      job.left++;
      job.problem ??= closed;
      continue;
    }
    const planned = await planMove(ctx, profile, doc, scope);
    const cost = "plan" in planned ? planned.plan.cost : planned.cost;
    // Too much on top of what this step did: the next one starts with it.
    if ("plan" in planned && spent.calls > 0 && (spent.calls + cost.calls > MAX_CALLS || spent.bytes + cost.bytes > MAX_BYTES)) return { ...job, after: previous };
    spent.rows += cost.rows;
    spent.bytes += cost.bytes;
    spent.calls += cost.calls + 20;
    if ("problem" in planned) {
      job.left++;
      job.problem ??= planned.problem;
      continue;
    }
    await moveNote(ctx, profile, planned.plan, to);
    job.moved++;
  }
  return job;
}

/** Deletes the folders that are empty now, deepest first. Their notes in Trash would come back to Drafts. */
async function endEmptyFolders(ctx: MutationCtx, job: MoveJob): Promise<void> {
  for (const { from } of [...job.folders].reverse()) {
    const folder = await ctx.db.get(from);
    if (!folder || folder.deletedAt) continue;
    const kids = await ctx.db
      .query("folders")
      .withIndex("by_parent", (q) => q.eq("parentFolderId", from))
      .collect();
    if (kids.some((k) => !k.deletedAt)) continue;
    const docs = await ctx.db
      .query("documents")
      .withIndex("by_folder", (q) => q.eq("folderId", from))
      .take(1000);
    if (docs.some((d) => !d.inTrash && !d.parentDocumentId) || docs.length === 1000) continue;
    const seq = await nextSeq(ctx, scopeOfRow(folder));
    for (const d of docs) await ctx.db.patch(d._id, { folderId: undefined, seq, revision: d.revision + 1 });
    await ctx.db.patch(from, { deletedAt: Date.now(), seq });
    await endFolderSharing(ctx, from);
  }
}

async function goOn(ctx: MutationCtx, job: MoveJob): Promise<boolean> {
  if (job.at < job.folders.length) {
    await ctx.scheduler.runAfter(STEP_PAUSE_MS, internal.moves.continueFolderMove, { job });
    return true;
  }
  await endEmptyFolders(ctx, job);
  return false;
}

const notes = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "note" : "notes"}`;

export const continueFolderMove = internalMutation({
  args: { job: vMoveJob },
  handler: async (ctx, args) => {
    const job = await moveStep(ctx, args.job);
    if ((await goOn(ctx, job)) || job.left === 0) return null;
    // They've moved on by now: say what stayed.
    const folder: Doc<"folders"> | null = await ctx.db.get(job.folders[0]!.to);
    await ctx.db.insert("notifications", { profileId: job.profileId, kind: "system", title: `${notes(job.left)} stayed in “${folder?.name ?? "the folder"}”`, body: job.problem, createdAt: Date.now() });
    return null;
  },
});

export const moveFolder = mutation({
  args: {
    folderId: v.string(),
    destination: vScopeArg,
    /** A folder there to put it in (default: the top level). */
    parentFolderId: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    await assertWritable(ctx, profile);
    const { folder, from } = await folderToTake(ctx, profile, args.folderId, "edit");
    const { scope, workspace } = await resolveScope(ctx, profile, args.destination, "edit");
    if (sameScope(from, scope)) fail("invalid_argument", "This folder is already there.");
    await consume(ctx, "bulk", profile._id);
    await requirePlainWriteInScope(ctx, scope);
    const subtree = await folderSubtree(ctx, folder);
    await requirePlainFolders(ctx, subtree, "moved");
    const twins = await twinFolders(ctx, profile, subtree, scope, args.parentFolderId ?? null, folder.name);
    const job = await moveStep(ctx, {
      profileId: profile._id,
      destination: args.destination,
      folders: subtree.map((f) => ({ from: f._id, to: twins.get(f._id)! })),
      at: 0,
      after: 0,
      moved: 0,
      left: 0,
    }, subtree.length * 6);
    const more = await goOn(ctx, job);
    // None of its notes could go: nothing happened, and this is why (what was made above is undone with it).
    if (!more && job.moved === 0 && job.left > 0) fail("invalid_argument", job.problem!);
    const made: Id<"folders"> = twins.get(folder._id)!;
    return { id: (await ctx.db.get(made))!.publicId, name: folder.name, place: workspace ? workspace.name : "Personal", notes: job.moved, left: job.left, problem: job.problem ?? null, more };
  },
});
