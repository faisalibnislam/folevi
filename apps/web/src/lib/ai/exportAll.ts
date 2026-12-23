import { strToU8, zipSync, type Zippable } from "fflate";

// Every kept conversation as Markdown files in a .zip: Settings > Foli AI's Export (AiExport.tsx) and the native
// apps' (`ai.exportAll`).

/** A conversation as exported: its place's folder, a file name and the Markdown. */
export interface ExportedConversation {
  folder: string;
  name: string;
  markdown: string;
}

const safe = (s: string) => s.replace(/[\u0000-\u001F\u007F/\\:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Untitled";

/** The zip's files: "Folder/Name.md", numbered when two would share a name. */
export function zipEntries(files: ExportedConversation[]): Record<string, string> {
  const out: Record<string, string> = {};
  const used = new Set<string>();
  for (const f of files) {
    const dir = safe(f.folder);
    const base = safe(f.name);
    let path = `${dir}/${base}.md`;
    for (let n = 2; used.has(path.toLowerCase()); n++) path = `${dir}/${base} (${n}).md`;
    used.add(path.toLowerCase());
    out[path] = f.markdown;
  }
  return out;
}

type Page = { page: ExportedConversation[]; isDone: boolean; continueCursor: string };

/** All of them, a page at a time (aiChat.exportAll). */
export async function allConversations(fetchPage: (cursor: string | null) => Promise<Page>): Promise<ExportedConversation[]> {
  const files: ExportedConversation[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 500; i++) {
    const page: Page = await fetchPage(cursor);
    files.push(...page.page);
    if (page.isDone) break;
    cursor = page.continueCursor;
  }
  return files;
}

export function conversationsZip(files: ExportedConversation[]): Uint8Array<ArrayBuffer> {
  const zip: Zippable = {};
  for (const [path, md] of Object.entries(zipEntries(files))) zip[path] = strToU8(md);
  return zipSync(zip) as Uint8Array<ArrayBuffer>;
}

export const exportName = (now = new Date()): string => `foli-conversations-${now.toISOString().slice(0, 10)}.zip`;
