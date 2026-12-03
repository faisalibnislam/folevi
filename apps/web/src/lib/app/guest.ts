"use client";

import { useAppState } from "./state";

/**
 * Folevi Server: a guest in their own Personal, where they can't make notes, folders or tasks (the server
 * refuses with `guest_read_only`, convex/lib/serverGuest.ts), so New note and the like are hidden. Never true
 * on Folevi Cloud (the profile never says `serverGuest` there).
 */
export function useGuestReadOnly(): boolean {
  const state = useAppState() as Partial<ReturnType<typeof useAppState>>;
  return state.profile?.serverGuest === true && state.context?.kind === "personal";
}
