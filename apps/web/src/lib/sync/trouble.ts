import type { SyncEngine } from "./engine";
import type { Outbox } from "./outbox";

// Why changes aren't getting through, or aren't kept on this device: the same words in the web's sync status and, through
// the engine contract (`sync.status`), in the native apps'.

/** What waits is only in this tab's memory. */
export const NOT_KEPT = "Your latest changes couldn't be stored on this device. Keep Folevi open until they sync.";

/** Some changes were refused, and wait in the sync details. */
export const REFUSED = "Some changes were rejected by the server and were not saved.";

/** Files wait here for room in the person's storage. */
export const storageFullText = (count: number) => `Your storage is full. ${count === 1 ? "1 file is kept on this device and uploads" : `${count} files are kept on this device and upload`} once there's room.`;

/** Why nothing goes for now (the server's words, or the wait for an unlock), and that nothing is lost by it. */
export const heldText = (reason: string) => (reason.includes("kept on this device") ? reason : `${reason} Your changes are kept on this device.`);

type Engine = Pick<SyncEngine, "state" | "notKept" | "storageFull" | "refusedBecause">;

export function syncTrouble(engine: Engine | null, outbox: Pick<Outbox, "entries" | "notKept"> | null): string | null {
  if (engine?.notKept() || outbox?.notKept()) return NOT_KEPT;
  if (engine?.state.errors.length || outbox?.entries.some((e) => e.failed)) return REFUSED;
  const full = engine?.storageFull() ?? 0;
  if (full) return storageFullText(full);
  const held = engine?.refusedBecause();
  return held ? heldText(held) : null;
}

/** Everything a sign-out would lose here, as it's counted before one (components/auth/SignOut.tsx), from memory. */
export function unsentCount(engine: Pick<SyncEngine, "state"> | null, outbox: Pick<Outbox, "entries"> | null): number {
  const s = engine?.state;
  return (s ? s.pending.length + s.inflight.length + s.conflicts.length + s.errors.length + s.uploads.length : 0) + (outbox?.entries.length ?? 0);
}
