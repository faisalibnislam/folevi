// Importing and exporting a Vault's passwords, and its activity log as a file (docs/VAULT_PLAN.md §4, §7): what the
// web's screens and the native apps' engine commands both run. Items are sealed and opened here, on the device; the
// calls to the server are handed in.
import { vaultSessions } from "./keys";
import { newItemId, openSecrets, openSummary, sealItem, type ItemContent, type ItemKind } from "./items";
import { encryptedExport, itemsToCsv } from "./importExport";
import { passwordStrength } from "./generator";

const BATCH = 100;

type SealedItem = Awaited<ReturnType<typeof sealItem>>;
type Info = ReturnType<ReturnType<typeof vaultSessions>["info"]>;
export type ImportBatch = (args: { vaultId: string; importId: string; source: string; items: { itemId: string; kind: ItemKind; item: SealedItem }[]; client: Info }) => Promise<unknown>;
type ExportRow = { id: string; keyVersion: number; wrappedKey: ArrayBuffer; sealedSummary: ArrayBuffer; sealed: ArrayBuffer };
export type ExportPage = (args: { vaultId: string; after: string | null; format: "encrypted" | "csv"; client: Info }) => Promise<{ items: ExportRow[]; next: string | null }>;

/** Seals every item and sends them in turns. */
export async function importItems(importBatch: ImportBatch, vaultId: string, source: string, items: ItemContent[], onProgress?: (done: number, of: number) => void): Promise<void> {
  const s = vaultSessions();
  const version = s.currentVersion(vaultId)!;
  const importId = newItemId();
  for (let i = 0; i < items.length; i += BATCH) {
    onProgress?.(Math.min(i + BATCH, items.length), items.length);
    const batch = await Promise.all(
      items.slice(i, i + BATCH).map(async (c) => {
        const pw = c.secrets.fields.password;
        // Strength now; the breach check runs when each item is next saved (one request per password is too many here).
        if (pw) c.summary.health = { strength: passwordStrength(pw).score, breached: "unknown", checkedAt: Date.now() };
        const itemId = newItemId();
        return { itemId, kind: c.kind, item: await sealItem(vaultId, itemId, version, s.keys(vaultId), c) };
      }),
    );
    await importBatch({ vaultId, importId, source, items: batch, client: s.info(vaultId) });
  }
}

/** Every password item, opened, as a file: an encrypted backup under `passphrase`, or a readable CSV without one. */
export async function exportFile(exportPage: ExportPage, vaultId: string, passphrase: string | null): Promise<{ name: string; mime: string; text: string; count: number }> {
  const s = vaultSessions();
  const format = passphrase === null ? "csv" : "encrypted";
  const keysOf = (v: number) => s.keys(vaultId, v);
  const items: ItemContent[] = [];
  let after: string | null = null;
  do {
    const page: Awaited<ReturnType<ExportPage>> = await exportPage({ vaultId, after, format, client: s.info(vaultId) });
    for (const row of page.items) {
      const { kind, ...summary } = await openSummary(vaultId, row, keysOf);
      items.push({ kind, summary, secrets: await openSecrets(vaultId, row, keysOf) });
    }
    after = page.next;
  } while (after !== null);
  const day = new Date().toISOString().slice(0, 10);
  if (passphrase === null) return { name: `Folevi Vault passwords ${day}.csv`, mime: "text/csv", text: itemsToCsv(items), count: items.length };
  return { name: `Folevi Vault backup ${day}.json`, mime: "application/json", text: await encryptedExport(vaultId, items, passphrase), count: items.length };
}

const csvCell = (s: unknown) => {
  const t = s === null || s === undefined ? "" : typeof s === "string" ? s : JSON.stringify(s);
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const LOG_COLUMNS = ["seq", "at", "actorName", "actorEmail", "actorRole", "event", "outcome", "reason", "itemKind", "itemId", "detail", "device", "ip", "location", "sessionId", "source", "hash"] as const;

type LogPage = { entries: Record<string, unknown>[]; signature: unknown; next: number | null };
export type LogExportPage = (args: { vaultId: string; after: number; format: "csv" | "json"; client: Info }) => Promise<LogPage>;

/** The Vault's log as a CSV, or as JSON with each page's signature. */
export async function logFile(exportPage: LogExportPage, vaultId: string, format: "csv" | "json"): Promise<{ name: string; mime: string; text: string; count: number }> {
  const pages: Omit<LogPage, "next">[] = [];
  let after: number | null = 0;
  while (after !== null) {
    const page: LogPage = await exportPage({ vaultId, after, format, client: vaultSessions().info(vaultId) });
    pages.push({ entries: page.entries, signature: page.signature });
    after = page.next;
  }
  const entries = pages.flatMap((p) => p.entries);
  const name = `vault-activity-${Date.now()}.${format}`;
  if (format === "json") return { name, mime: "application/json", text: JSON.stringify({ vaultId, exportedAt: new Date().toISOString(), pages }, null, 2), count: entries.length };
  const rows = entries.map((e) => LOG_COLUMNS.map((c) => csvCell(c === "at" ? new Date(e.at as number).toISOString() : e[c])).join(","));
  return { name, mime: "text/csv", text: [LOG_COLUMNS.join(","), ...rows].join("\n"), count: entries.length };
}

export const logVerdict = (v: { ok: boolean; checked?: number; brokenAt?: number | null; why?: string | null }) =>
  v.ok ? `Log verified: ${v.checked} entries, nothing changed or missing.` : `The log doesn't check out at entry ${v.brokenAt} (${v.why}). Contact support.`;
