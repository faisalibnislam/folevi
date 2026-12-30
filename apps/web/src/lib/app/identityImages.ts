"use client";

import type { ConvexReactClient } from "convex/react";
import { api } from "@/lib/convex/api";
import { localApiOf } from "@/lib/convex/client";
import { sha256Hex } from "@/lib/sync/uploads";
import { compressForUpload } from "@/lib/images/compress";
import { answered, NoAnswerError } from "@/lib/app/answered";

/** Image types the server accepts for profile pictures and workspace logos (it re-checks the bytes). */
export const IDENTITY_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export const IDENTITY_IMAGE_ACCEPT = IDENTITY_IMAGE_TYPES.join(",");
export const MAX_IDENTITY_IMAGE_BYTES = 2 * 1024 * 1024;
/** How long the picture itself (2 MB at most) may take to go up, and how long the server may take to check it. */
const SEND_LIMIT_MS = 60_000;
const CHECK_LIMIT_MS = 45_000;

/** A friendly reason the file can't be used, checked before uploading (the server enforces the same rules). */
export function identityImageProblem(file: File): string | null {
  if (!(IDENTITY_IMAGE_TYPES as readonly string[]).includes(file.type)) return "Choose a PNG, JPEG, WebP or GIF image.";
  if (file.size > MAX_IDENTITY_IMAGE_BYTES) return "Images can be up to 2 MB.";
  if (file.size === 0) return "That file is empty.";
  return null;
}

/**
 * Uploads a profile picture ("avatar") or team logo ("logo") and returns the verified file id, ready for
 * `users.setAvatar` / `workspaces.setLogo`. The server decides where the file lives and who may upload it.
 * Every step has a time limit, so it always ends (lib/app/answered.ts).
 */
async function uploadIdentityImage(client: ConvexReactClient, input: { kind: "avatar"; file: File } | { kind: "logo"; workspaceId: string; file: File }): Promise<string> {
  // Made smaller first (lib/images/compressionPolicy.ts), like every picture Folevi uploads.
  const small = await compressForUpload({ blob: input.file, filename: input.file.name || "image", mimeType: input.file.type });
  if (small.compressed) input = { ...input, file: new File([small.blob], small.filename, { type: small.mimeType }) };
  // Local mode: the picture goes straight into the library (no upload address, no server).
  const local = localApiOf(client);
  if (local) return (await local.putFile(input.file, { name: input.file.name || "image", mimeType: input.file.type, kind: input.kind })).fileId;
  const { uploadUrl, intentId } = await answered(client.mutation(api.files.generateUploadUrl, {
    // A profile picture always goes to your Personal; a logo to its team workspace.
    scope: input.kind === "logo" ? { kind: "workspace", workspaceId: input.workspaceId } : undefined,
    filename: input.file.name || "image",
    size: input.file.size,
    mimeType: input.file.type,
    kind: input.kind,
  }));
  const storageId = await send(uploadUrl, input.file);
  const sha256 = await sha256Hex(input.file);
  const result = await answered(client.action(api.files.finalize, { intentId, storageId: storageId as never, sha256 }), CHECK_LIMIT_MS);
  return result.fileId;
}

/** Sends the picture's bytes to the upload address, giving up on a transfer that stalls. */
async function send(uploadUrl: string, file: File): Promise<string> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), SEND_LIMIT_MS);
  try {
    const res = await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": file.type }, body: file, signal: stop.signal });
    if (!res.ok) throw new Error(`The upload failed (${res.status}).`);
    return ((await res.json()) as { storageId: string }).storageId;
  } catch (e) {
    if (stop.signal.aborted) throw new NoAnswerError("The upload took too long. Check your connection and try again.");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Uploads a team workspace's logo and shows it (Settings, and the Mac app's `workspace.setLogo`). */
export async function setWorkspaceLogo(client: ConvexReactClient, workspaceId: string, file: File): Promise<void> {
  const fileId = await uploadIdentityImage(client, { kind: "logo", workspaceId, file });
  await answered(client.mutation(api.workspaces.setLogo, { workspaceId, fileId }));
}

/** Uploads your profile picture and shows it. It's a Personal file, whichever place is open. */
export async function setProfilePicture(client: ConvexReactClient, file: File): Promise<void> {
  const fileId = await uploadIdentityImage(client, { kind: "avatar", file });
  await answered(client.mutation(api.users.setAvatar, { fileId }));
}
