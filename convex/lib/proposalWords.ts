// The words a proposal holds (its new lines, and the ones it changes as they were), taken out once its note is
// encrypted (lib/e2ee/purge.ts). One can be large, and a function may only read so much: what doesn't fit in the
// step that encrypts the note is finished in runs of its own right after (proposals.forgetWords).
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

const MAX_CHARS = 3_000_000;

/** Clears a note's proposals, waiting or decided; the waiting ones expire. Returns whether there are more to clear. */
export async function clearProposalWords(ctx: MutationCtx, documentId: Id<"documents">): Promise<boolean> {
  let chars = 0;
  for await (const p of ctx.db.query("proposals").withIndex("by_document", (q) => q.eq("documentId", documentId))) {
    // What an app proposes once the note is encrypted holds no words: they're sealed in its inbox.
    if ((p.change as { inboxId?: string } | undefined)?.inboxId !== undefined) continue;
    const waiting = p.status === "pending";
    if (!waiting && !p.summary && p.change === undefined && !(p.blocks as unknown[]).length) continue;
    if (chars > MAX_CHARS) return true;
    chars += JSON.stringify([p.blocks, p.change]).length;
    await ctx.db.patch(p._id, { blocks: [], change: undefined, summary: "", ...(waiting ? { status: "expired" as const, decidedAt: Date.now() } : {}) });
  }
  return false;
}
