"use client";

import { ConvexError } from "convex/values";
import type { SyncOp, WireScope } from "@folevi/editor-schema";
import type { FoleviClient } from "@/lib/convex/client";
import { api } from "@/lib/convex/api";

/**
 * What the server says of a note known to be encrypted, when nothing on this device can seal its changes (encryption may
 * have been turned off elsewhere). "open": surely not encrypted, so they may go as they are. "sealed": they wait. "gone":
 * the note, or the place it was made for, isn't there. "unknown": no clear answer, so they wait.
 */
export type SealVerdict = "open" | "sealed" | "gone" | "unknown";

type Create = Extract<SyncOp, { kind: "document.create" }>["document"];

/** `create`: the note isn't on the server yet, so its place decides. */
export async function stillSealed(client: Pick<FoleviClient, "query">, documentId: string, create: Create | null, routing: WireScope): Promise<SealVerdict> {
  try {
    if (!create) return await noteVerdict(client, documentId);
    if (create.parentDocumentId) return await noteVerdict(client, create.parentDocumentId);
    const scope = create.scope ?? routing;
    // (Refused when this person isn't in that place any more.)
    const space = await client.query(api.e2ee.spaces.get, { scope });
    if (typeof space?.active !== "boolean") return "unknown";
    if (space.active && (space.level !== "standard" || space.state === "disabling")) return "sealed";
    if (!create.folderId) return "open";
    // Its folder may be what made it encrypted: it has to be there, and open, as every folder above it.
    const folders = new Map(((await client.query(api.organization.index, { scope, only: "folders" })).folders as Folder[]).map((f) => [f.id, f]));
    let id: string | null = create.folderId;
    for (let depth = 0; id; depth++) {
      const folder: Folder | undefined = folders.get(id);
      if (!folder) return "gone";
      if (folder.locked || folder.sealedName || depth > 50) return "sealed";
      id = folder.parentFolderId;
    }
    return "open";
  } catch (e) {
    const code = e instanceof ConvexError ? (e.data as { code?: string } | undefined)?.code : undefined;
    return code === "not_found" || code === "forbidden" ? "gone" : "unknown";
  }
}

type Folder = { id: string; parentFolderId: string | null; locked?: true; sealedName?: unknown };

/** e2ee.pull.document answers null for a note that isn't encrypted, and only for that. */
async function noteVerdict(client: Pick<FoleviClient, "query">, documentId: string): Promise<SealVerdict> {
  const answer: unknown = await client.query(api.e2ee.pull.document, { documentId });
  return answer === null ? "open" : answer ? "sealed" : "unknown";
}
