// Files a native app picks: one attached to the next Foli AI message (components/ai/chat/Attachments.tsx) and a
// note's own theme image (components/doc/Inspector.tsx). The same checks and upload as the web's.
import type { DocumentStyle } from "@folevi/editor-schema";
import type { ConvexReactClient } from "convex/react";
import { coverImageProblem, uploadCoverImage } from "@/lib/app/coverImage";
import { api } from "@/lib/convex/api";
import { uploadFileNow } from "@/lib/sync/uploads";
import { checkAttachment, checkInlineBudget, MAX_ATTACHMENTS, type AttachmentKind } from "../../../../../convex/lib/ai/attachments";
import { bytesOf } from "./commandsMac";
import { spaceArg, type CommandDef } from "./commands";
import { documentOf } from "./noteStyle";
import { BridgeError, id, invalid, num, only, text } from "./validate";
import type { AiAttachResult, CommandName } from "./protocol";

const KINDS: readonly string[] = ["image", "pdf", "audio", "text", "markdown", "csv", "html", "json", "docx"];

/** What's attached already, for the count and the size together. */
function attachedOf(v: unknown): { kind: string; size: number }[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || !v.every((f) => f && typeof f.kind === "string" && typeof f.size === "number")) throw invalid("attached must be a list of { kind, size }.");
  return v as { kind: string; size: number }[];
}

export const FILE_COMMANDS = {
  // Without `data` it only checks (the app asks before it reads the file); with it, the file is uploaded.
  "ai.attach": {
    async run(deps, args): Promise<AiAttachResult> {
      only(args, ["name", "mimeType", "size", "attached", "data", "space"]);
      const name = text(args, "name", { max: 500 }) as string;
      const mimeType = text(args, "mimeType", { max: 200, allowEmpty: true }) as string;
      const attached = attachedOf(args.attached);
      if (deps.app.mode !== "account" || !deps.app.capabilities.ai) throw new BridgeError("ai_unavailable", "Files can't be attached here.");
      const bytes = args.data === undefined ? null : bytesOf(text(args, "data", { max: 20_000_000 }) as string);
      const size = bytes?.byteLength ?? (num(args, "size", { min: 0 }) as number);
      const refuse = (problem: string): AiAttachResult => ({ fileId: null, kind: null, problem });
      if (attached.length >= MAX_ATTACHMENTS) return refuse(`Attach up to ${MAX_ATTACHMENTS} files to one message.`);
      const caps = (await deps.client.query(api.aiChat.capabilities, {})) as { vision: boolean; audioIn: boolean };
      const check = checkAttachment({ filename: name, mimeType, size }, caps);
      if (!check.ok) return refuse(check.reason);
      const kept = attached.filter((f): f is { kind: AttachmentKind; size: number } => KINDS.includes(f.kind));
      const tooBig = checkInlineBudget([...kept, { kind: check.kind, size }]);
      if (tooBig) return refuse(tooBig);
      if (!bytes) return { fileId: null, kind: check.kind, problem: null };
      const type = mimeType || "application/octet-stream";
      const blob = new File([bytes as Uint8Array<ArrayBuffer>], name, { type });
      const fileId = await uploadFileNow(deps.client as unknown as ConvexReactClient, { scope: spaceArg(deps, args).scope, blob, filename: name, mimeType: type, kind: "attachment" });
      return { fileId, kind: check.kind, problem: null };
    },
  },

  "note.theme.image": {
    async run(deps, args) {
      only(args, ["id", "data", "mimeType", "name"]);
      const noteId = id(args, "id");
      const file = new File([bytesOf(text(args, "data", { max: 28_000_000 }) as string) as Uint8Array<ArrayBuffer>], (args.name as string | undefined) ?? "note-style", { type: text(args, "mimeType", { max: 200 }) as string });
      const problem = coverImageProblem(file);
      if (problem) throw new BridgeError("invalid_args", problem);
      await documentOf(deps, noteId);
      const fileId = await uploadCoverImage(deps.client as unknown as ConvexReactClient, { documentId: noteId, file });
      // (Read again: the note may have changed while the picture went up.)
      const { doc, engine } = await documentOf(deps, noteId);
      const style = Object.fromEntries(Object.entries(doc.style).filter(([k, v]) => k !== "backdrop" && v !== undefined)) as DocumentStyle;
      engine.updateDocument(noteId, { cover: { kind: "image", value: fileId }, style }, doc.revision);
      return { ok: true };
    },
  },
} satisfies Partial<Record<CommandName, CommandDef>>;
