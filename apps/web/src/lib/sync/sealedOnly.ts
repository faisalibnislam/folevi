import type { SyncOp } from "@folevi/editor-schema";

const LOOK = ["title", "icon", "cover", "style"] as const;

/** Whether an op has a note's words (or its look) in it. A delete hasn't, nor has putting a note in another folder. */
export function carriesWords(op: SyncOp): boolean {
  if (op.kind === "document.update") return LOOK.some((field) => op.patch[field] !== undefined);
  return op.kind === "block.upsert" || op.kind === "document.create";
}

/**
 * The one rule for a note that was encrypted when a change to it was written: the change leaves this device sealed, or not
 * at all. Checked on what is about to be sent, right before it is, whatever was decided earlier. (For the outbox's
 * changes: E2eeRouterClient.mutationSealed.)
 */
export function assertSealed(wire: readonly SyncOp[], isSealedNote: (documentId: string) => boolean): void {
  for (const op of wire) {
    if (!isSealedNote(op.kind === "document.create" ? op.document.id : op.documentId) || !carriesWords(op)) continue;
    const sealed = op.kind === "block.upsert" ? "sealed" in op.block : op.kind === "document.create" && "sealed" in op.document;
    if (!sealed) throw new Error("An encrypted note's change can't be sent as it is.");
  }
}

/**
 * What becomes of a change with words that were written in an encrypted note or place, from what this device has synced.
 * "seal": it can go, sealed. "wait": the place is locked, or it isn't certain yet. The others are certain, and the change
 * is refused here: the note or its place isn't encrypted any more ("never"), it isn't in its place any more ("gone"), or
 * this person was taken out of it ("access").
 */
export type Sealing = "seal" | "wait" | "never" | "gone" | "access";

/** Why such a change is refused, and what to do with its words. */
export const UNSEALABLE: Record<"never" | "gone" | "access", string> = {
  never: "This note isn't encrypted anymore, so this change wasn't sent. Copy the text to add it again.",
  gone: "This note isn't in its encrypted place anymore, so this change wasn't sent. Copy the text to keep it.",
  access: "You don't have access to this note anymore, so this change wasn't sent. Copy the text to keep it.",
};

export const refusedFor = (what: Sealing): what is keyof typeof UNSEALABLE => what in UNSEALABLE;

/**
 * A place that isn't among the encrypted ones any more may be a workspace this person isn't in any more (`workspaces`:
 * the ones they are in, null while that isn't known).
 */
export function placeGone(what: Sealing, scopeKey: string | null, workspaces: ReadonlySet<string> | null): Sealing {
  if (what !== "never" || !scopeKey?.startsWith("workspace:")) return what;
  if (!workspaces) return "wait";
  return workspaces.has(scopeKey.slice("workspace:".length)) ? "never" : "access";
}
