"use client";

import type { FoleviClient } from "@/lib/convex/client";
import { accountUnencrypted, activeRouter } from "@/lib/e2ee/router/active";
import { OUTBOX_MUTATIONS, type OutboxEntry, type OutboxSealing } from "./outbox";
import { placeGone } from "./sealedOnly";

/**
 * How the outbox keeps the rule for words written in encrypted notes and places (sealedOnly.ts): what an entry was about is
 * marked when it's queued, and it's sent through the encryption router, sealed, or not at all.
 */
export function outboxSealing(client: FoleviClient, workspaces: () => ReadonlySet<string> | null): OutboxSealing {
  const router = () => {
    const active = activeRouter();
    return active && (active as unknown) === client ? active : null;
  };
  return {
    mark: (args, about) => {
      const r = router();
      if (!r) return accountUnencrypted() ? null : undefined;
      const mark = r.markCall(args, about);
      // A note that's open to be commented on, and that nothing here says is encrypted: a locked one can't be read.
      return mark === undefined && (about ?? args.documentId) && r.placesKnown(about ?? args.documentId) ? null : mark;
    },
    verdict: (entry: OutboxEntry) => {
      const r = router();
      // Known to be plain when it was queued.
      if (entry.sealed === null && !r) return "plain";
      if (r) {
        const what = r.callSealing(entry.args as Record<string, unknown>, entry.sealed);
        return what === "plain" ? what : placeGone(what, entry.sealed?.scope ?? null, workspaces());
      }
      if (activeRouter() || !accountUnencrypted()) return "wait";
      return entry.sealed ? "never" : "plain";
    },
    send: (entry: OutboxEntry) => {
      const r = router();
      if (!r) throw new Error("Nothing here can seal this change.");
      return r.mutationSealed(OUTBOX_MUTATIONS[entry.name].ref as never, entry.args as Record<string, unknown>, entry.sealed ?? null);
    },
  };
}
