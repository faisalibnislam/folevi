// Folevi Server guests (docs/self-hosting/CONTRACT.md §7): a guest uses only what was shared with them. They
// have no library of their own: nothing is created in their Personal (notes, folders, tags, tasks,
// collections, imports, mail-in, Foli AI notes), notes left there from before are read-only, and they can't
// make workspaces. What they can do in a shared page or a workspace they belong to follows the access they
// were given there (open, comment, and edit when granted). On Folevi Cloud nobody is a guest.
import type { Doc, TableNames } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { isServerEdition } from "./edition";
import { fail } from "./errors";
import type { Scope } from "./scope";

/** What a guest is told when they try to make something of their own. */
export const GUEST_READ_ONLY_MESSAGE = "Guests can only use what's shared with them.";

/** Whether `profile` is a guest on this server (never on Folevi Cloud). */
export function isServerGuest(profile: Pick<Doc<"profiles">, "serverGuest"> | null | undefined): boolean {
  return profile?.serverGuest === true && isServerEdition();
}

/** Refuses a guest (`guest_read_only`). */
export function assertNotGuest(profile: Pick<Doc<"profiles">, "serverGuest">): void {
  if (isServerGuest(profile)) fail("guest_read_only", GUEST_READ_ONLY_MESSAGE);
}

/**
 * The tables that make up a person's own library: a new row in a guest's Personal is refused, whichever
 * function writes it (lib/scope.ts insertScoped). Rows that follow a person around (recents, stars, sync
 * records, their avatar file) aren't library and stay allowed.
 */
export const GUEST_LIBRARY_TABLES: ReadonlySet<TableNames> = new Set<TableNames>(["documents", "folders", "tags", "tasks", "collections", "studyCards"]);

/**
 * Refuses a new library row in a guest's own Personal. Server edition only, so Folevi Cloud never reads
 * anything here. The backstop under the friendlier checks in the create functions.
 */
export async function assertGuestMayInsert(ctx: QueryCtx | MutationCtx, table: TableNames, scope: Scope): Promise<void> {
  if (scope.kind !== "personal" || !GUEST_LIBRARY_TABLES.has(table) || !isServerEdition()) return;
  const owner = await ctx.db.get(scope.profileId);
  if (owner) assertNotGuest(owner);
}
