import type { SyncOp } from "@folevi/editor-schema";

/**
 * The one rule for a note that was encrypted when a change to it was written: the change leaves this device sealed, or not
 * at all. Checked on what is about to be sent, right before it is, whatever was decided earlier. (A delete, or a move,
 * has no words in it.)
 */
export function assertSealed(wire: readonly SyncOp[], isSealedNote: (documentId: string) => boolean): void {
  for (const op of wire) {
    if (!isSealedNote(op.kind === "document.create" ? op.document.id : op.documentId)) continue;
    const plain =
      op.kind === "block.upsert"
        ? !("sealed" in op.block)
        : op.kind === "document.create"
          ? !("sealed" in op.document)
          : op.kind === "document.update" && (["title", "icon", "cover", "style"] as const).some((field) => op.patch[field] !== undefined);
    if (plain) throw new Error("An encrypted note's change can't be sent as it is.");
  }
}
