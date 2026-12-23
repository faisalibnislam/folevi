// More of the Vault for the native apps: import and export, the log's tools, moving a note out, and what others share
// from their Vaults. The files' formats are the web's own (lib/vault/importExport.ts, transfer.ts). Nothing opened here
// is logged or kept: a file's text goes back to the app, which writes it where the person chose.
import { api } from "@/lib/convex/api";
import { getKeySession, sessionImpl } from "@/lib/e2ee/keys/session";
import { vaultSessions } from "@/lib/vault/keys";
import { openNote, openNoteSummary } from "@/lib/vault/files";
import { itemsFromCsv, openEncryptedExport } from "@/lib/vault/importExport";
import { ITEM_KINDS, type ItemKind, type ItemSecrets, type ItemSummary } from "@/lib/vault/items";
import { readVaultNoteDoc, vaultNoteDoc, vaultNoteText } from "@/lib/vault/noteText";
import { openShared, sealShared } from "@/lib/vault/shares";
import { exportFile, importItems, logFile, logVerdict, type ExportPage, type ImportBatch, type LogExportPage } from "@/lib/vault/transfer";
import type { CommandDef } from "./commands";
import { fieldsOf, held, needOpen, openItem, vaultIdOf } from "./commandsVault";
import type { CommandName, VaultExportedFile, VaultImportResult, VaultLogCheckResult, VaultSharedItem, VaultSharedListResult } from "./protocol";
import { BridgeError, id, invalid, num, oneOf, only, text } from "./validate";
import { isLocal } from "./vault";

type Deps = Parameters<CommandDef["run"]>[0];
type SharedSummary = (ItemSummary & { kind: ItemKind }) | { kind: "note"; title: string; excerpt: string };
type SharedRow = { shareId: string; vaultId: string; itemId: string; kind: string; sealedSummary: ArrayBuffer; wrappedKey: ArrayBuffer; canEdit: boolean; expiresAt: number | null; sharedBy: string; updatedAt: number };
type OpenedShare = { id: string; vaultId: string; revision: number; wrappedKey: ArrayBuffer; sealedSummary: ArrayBuffer; sealed: ArrayBuffer };

const MAX_IMPORT = 20_000_000;
const kindLabel = (kind: string) => (kind === "note" ? "Note" : (ITEM_KINDS[kind as ItemKind]?.label ?? kind));

function noteDocArg(args: Record<string, unknown>): ReturnType<typeof readVaultNoteDoc> {
  const json = text(args, "doc", { max: 2_000_000, optional: true });
  if (json === undefined) return null;
  const doc = readVaultNoteDoc(json);
  if (!doc) throw invalid("“doc” isn't a Vault note.");
  return doc;
}

const unlocked = () => getKeySession().state() === "unlocked";
/** This person's own account key, which opens what's shared with them (never a Vault's). */
function me() {
  if (!unlocked()) throw new BridgeError("locked", "Unlock encryption on this device to open these.");
  const { profileId, account } = sessionImpl().unlocked();
  return { profileId, account: account.x25519 };
}
function needAccount(deps: Deps) {
  if (isLocal(deps)) throw new BridgeError("unavailable", "Sign in to Folevi to share and collaborate");
}
/** Items shared with this person, as opened (saving seals under the same item key). */
const shares = new Map<string, OpenedShare>();

export const VAULT_MORE_COMMANDS = {
  "vault.note.moveOut": {
    async run(deps, args) {
      only(args, ["vaultId", "itemId", "doc"]);
      // (Refused before anything is written: a library's Vault has no way out, and half a move would leave a readable copy.)
      if (isLocal(deps)) throw new BridgeError("unavailable", "Notes can't move out of a Vault that's only on this device.");
      const vaultId = vaultIdOf(args);
      needOpen(vaultId);
      const engine = deps.app.engine;
      if (!engine) throw new BridgeError("engine_not_ready", "Folevi is still starting. Try again in a moment.");
      const sent = noteDocArg(args);
      const { r, keys } = await openItem(deps, vaultId, id(args, "itemId"));
      if (r.kind !== "note") throw invalid("Only notes move out of the Vault.");
      const note = await openNote(vaultId, r, keys);
      const { title } = await openNoteSummary(vaultId, r, keys);
      const { blocksFromVaultDoc, writeRegularNote } = await import("@/components/vault/moveNote");
      // The regular note first, so nothing is lost if the Vault side fails.
      const documentId = await writeRegularNote(engine, title, blocksFromVaultDoc(sent ?? note.doc));
      await deps.client.mutation(api.vaultFiles.moveOut, { vaultId, itemId: r.id, toDocumentId: documentId, client: vaultSessions().info(vaultId) });
      held.delete(r.id);
      return { documentId };
    },
  },

  "vault.import": {
    async run(deps, args): Promise<VaultImportResult> {
      only(args, ["vaultId", "file", "passphrase"]);
      const vaultId = vaultIdOf(args);
      needOpen(vaultId);
      const file = text(args, "file", { max: MAX_IMPORT }) as string;
      const send: ImportBatch = (batch) => deps.client.mutation(api.vaultItems.importBatch, batch);
      if (file.trimStart().startsWith("{")) {
        const source = "Folevi backup";
        const passphrase = text(args, "passphrase", { max: 1000, optional: true, allowEmpty: true });
        if (!passphrase) return { status: "needsPassphrase", source, imported: 0, skipped: 0 };
        const items = await openEncryptedExport(file, passphrase).catch(() => {
          throw new BridgeError("forbidden", "That passphrase doesn't open the backup.");
        });
        if (!items.length) return { status: "empty", source, imported: 0, skipped: 0 };
        await importItems(send, vaultId, source, items);
        return { status: "done", source, imported: items.length, skipped: 0 };
      }
      const { source, items, skipped } = itemsFromCsv(file);
      if (!items.length) return { status: "empty", source, imported: 0, skipped };
      await importItems(send, vaultId, source, items);
      return { status: "done", source, imported: items.length, skipped };
    },
  },

  "vault.export": {
    async run(deps, args): Promise<VaultExportedFile> {
      only(args, ["vaultId", "passphrase"]);
      const vaultId = vaultIdOf(args);
      needOpen(vaultId);
      const passphrase = text(args, "passphrase", { max: 1000, optional: true, allowEmpty: true });
      if (passphrase !== undefined && passphrase.length < 10) throw invalid("Choose a passphrase of at least 10 characters.");
      const page: ExportPage = (a) => deps.client.mutation(api.vaultItems.exportPage, a) as ReturnType<ExportPage>;
      return exportFile(page, vaultId, passphrase ?? null);
    },
  },

  "vault.log.export": {
    async run(deps, args): Promise<VaultExportedFile> {
      only(args, ["vaultId", "format"]);
      needAccount(deps);
      const page: LogExportPage = (a) => deps.client.mutation(api.vaultLog.exportPage, a) as unknown as ReturnType<LogExportPage>;
      return logFile(page, vaultIdOf(args), oneOf(args, "format", ["csv", "json"] as const));
    },
  },

  "vault.log.check": {
    async run(deps, args): Promise<VaultLogCheckResult> {
      only(args, ["vaultId"]);
      needAccount(deps);
      const v = (await deps.client.query(api.vaultLog.verify, { vaultId: vaultIdOf(args) })) as Parameters<typeof logVerdict>[0];
      return { ok: v.ok, message: logVerdict(v) };
    },
  },

  "vault.shared.list": {
    async run(deps, args): Promise<VaultSharedListResult> {
      only(args, []);
      if (isLocal(deps)) return { locked: false, items: [] };
      const rows = (await deps.client.query(api.vaultShares.mine, {})) as SharedRow[];
      const who = unlocked() ? me() : null;
      const items = await Promise.all(
        rows.map(async (r) => ({
          shareId: r.shareId,
          title: who ? ((await openShared<SharedSummary, never>({ vaultId: r.vaultId, id: r.itemId, wrappedKey: r.wrappedKey, sealedSummary: r.sealedSummary }, who).catch(() => null))?.summary.title ?? "Can't open") : null,
          kind: r.kind,
          kindLabel: kindLabel(r.kind),
          sharedBy: r.sharedBy,
          canEdit: r.canEdit,
          expiresAt: r.expiresAt,
          updatedAt: r.updatedAt,
        })),
      );
      return { locked: !who, items };
    },
  },

  "vault.shared.open": {
    async run(deps, args): Promise<VaultSharedItem> {
      only(args, ["shareId"]);
      needAccount(deps);
      const who = me();
      const shareId = id(args, "shareId");
      const r = (await deps.client.mutation(api.vaultShares.openShared, { shareId })) as OpenedShare & { canEdit?: boolean };
      const o = await openShared<SharedSummary, unknown>({ vaultId: r.vaultId, id: r.id, wrappedKey: r.wrappedKey, sealedSummary: r.sealedSummary, sealed: r.sealed }, who);
      shares.set(shareId, r);
      const row = ((await deps.client.query(api.vaultShares.mine, {})) as SharedRow[]).find((x) => x.shareId === shareId);
      const s = o.summary;
      const base = { shareId, title: s.title, kind: s.kind, canEdit: row?.canEdit ?? false, revision: r.revision };
      if (s.kind === "note") return { ...base, fields: [], doc: JSON.stringify(vaultNoteDoc((o.secrets as { doc?: unknown } | null)?.doc)) };
      return { ...base, fields: fieldsOf(s.kind, s, { custom: [], ...(o.secrets as object) } as unknown as ItemSecrets).filter((f) => f.value && !f.key.startsWith("custom:")), doc: null };
    },
  },

  "vault.shared.save": {
    async run(deps, args) {
      only(args, ["shareId", "revision", "doc"]);
      needAccount(deps);
      const who = me();
      const shareId = id(args, "shareId");
      const doc = noteDocArg(args);
      if (!doc) throw invalid("“doc” is needed.");
      const r = shares.get(shareId);
      if (!r) throw new BridgeError("not_found", "Open the note again to save it.");
      const at = { vaultId: r.vaultId, id: r.id, wrappedKey: r.wrappedKey };
      const { summary } = await openShared<SharedSummary, unknown>({ ...at, sealedSummary: r.sealedSummary, sealed: r.sealed }, who);
      if (summary.kind !== "note") throw invalid("Only notes can be changed here.");
      const sealed = await sealShared(at, who, { ...summary, excerpt: vaultNoteText(doc).replace(/\s+/g, " ").trim().slice(0, 160) }, { doc });
      const saved = (await deps.client.mutation(api.vaultShares.saveShared, { shareId, baseRevision: num(args, "revision", { min: 1 }), ...sealed })) as { revision: number };
      shares.set(shareId, { ...r, ...sealed, revision: saved.revision });
      return { revision: saved.revision };
    },
  },
} satisfies Partial<Record<CommandName, CommandDef>>;
