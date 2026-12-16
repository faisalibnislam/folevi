"use client";

import { useAction, useConvex, useMutation } from "convex/react";
import { useCapabilities } from "@/lib/mode";
import { useEffect, useRef, useState } from "react";
import { FolderUp, NotebookText, Upload } from "lucide-react";
import { api } from "@/lib/convex/api";
import type { WireScope } from "@folevi/editor-schema";
import { AppLink, useAppRouter } from "@/lib/app/router";
import { useIphoneLook } from "@/lib/iphone";
import { ActionRow, IosRow, IosSection, IosText, Subscreen } from "@/components/iphone/SettingsKit";
import { RowIcon } from "@/components/iphone/Grouped";
import { Button } from "@/components/ui/Button";
import { useToast, errorMessage } from "@/components/ui/Toast";
import { importFiles, type ImportResult as Result, type ImportStep } from "@/lib/import/run";
import { appleNotesSummary, importAppleNotes } from "@/lib/import/appleNotes";
import { ImportClock } from "@/lib/import/progress";
import { ImportProgress } from "./ImportProgress";
import { Card } from "./Card";
import { EmailToNoteCard } from "./EmailToNote";
import { SaveFromAnywhereCard } from "./SaveFromAnywhere";
import { MoveBetweenModes } from "@/components/migrate/MoveBetweenModes";
import { TakeoutCard } from "@/components/places/TakeoutCard";



/** What an import did with a page it had made before (Apple Notes). */
const OUTCOME = { updated: "Updated with the note’s changes in Apple Notes", merged: "Kept your edits and added what was missing", unchanged: "Already up to date" } as const;

/** Where to import into and export from: your Personal, or a team workspace (under that workspace's settings). */
export type DataTarget = { kind: "personal" } | { kind: "workspace"; workspaceId: string; name: string };

export function DataSection({ target }: { target: DataTarget }) {
  const scope: WireScope = target.kind === "personal" ? { kind: "personal" } : { kind: "workspace", workspaceId: target.workspaceId };
  const where = target.kind === "personal" ? "Personal" : target.name;
  const client = useConvex();
  // Local mode: no email-to-note address or bookmarklet (they save through Folevi's servers).
  const caps = useCapabilities();
  const importText = useMutation(api.imports.importText);
  const createFolder = useMutation(api.organization.createFolder);
  const exportScope = useAction(api.exports.exportScope);
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [exportNote, setExportNote] = useState<string | null>(null);
  // The progress bar: pages done of all (and the one going in), its clock for the time estimate, Stop, and the
  // summary once it's done.
  const [step, setStep] = useState<ImportStep | null>(null);
  const clock = useRef<ImportClock | null>(null);
  const importAbort = useRef<AbortController | null>(null);
  const [stopping, setStopping] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [noun, setNoun] = useState({ one: "page", many: "pages" });
  const onStep = (s: ImportStep) => {
    if (!clock.current) clock.current = new ImportClock(s.done);
    clock.current.step(s.done);
    setStep(s);
  };
  const startProgress = (n: { one: string; many: string }) => {
    clock.current = null;
    setStep(null);
    setStopping(false);
    setSummary(null);
    setNoun(n);
    const abort = new AbortController();
    importAbort.current = abort;
    return abort;
  };
  const endProgress = () => {
    importAbort.current = null;
    clock.current = null;
    setStep(null);
    setStopping(false);
  };
  const stop = () => {
    setStopping(true);
    importAbort.current?.abort();
  };
  const iphone = useIphoneLook();
  const { navigate } = useAppRouter();

  // Folder picking isn't in React's typed attributes.
  useEffect(() => {
    folderInput.current?.setAttribute("webkitdirectory", "");
    folderInput.current?.setAttribute("directory", "");
  }, []);

  const runImport = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    setResults([]);
    const abort = startProgress({ one: "page", many: "pages" });
    const out = await importFiles(client, scope, files, { importText, createFolder, onProgress: setProgress, onResults: setResults, onNote: (m) => toast.show(m), onStep, signal: abort.signal });
    setResults(out);
    setBusy(false);
    setProgress("");
    endProgress();
    const ok = out.filter((r) => r.id).length;
    const failed = out.length - ok;
    const line = `${abort.signal.aborted ? "Stopped: imported" : "Imported"} ${ok.toLocaleString("en-US")} ${ok === 1 ? "page" : "pages"}${failed ? `, ${failed.toLocaleString("en-US")} failed` : ""}`;
    setSummary(line);
    toast.show(line, { tone: !abort.signal.aborted && !failed ? "success" : "error" });
  };
  // Apple Notes, in the Mac app only (foleviDesktop.appleNotes): Notes asks once to let Folevi read it.
  const appleNotes = typeof window !== "undefined" ? window.foleviDesktop?.appleNotes : undefined;
  const [notesDenied, setNotesDenied] = useState(false);
  const runAppleNotes = async () => {
    if (!appleNotes) return;
    setNotesDenied(false);
    setBusy(true);
    setResults([]);
    setProgress("Asking Apple Notes…");
    const abort = startProgress({ one: "note", many: "notes" });
    try {
      const access = await appleNotes.access(true);
      if (access !== "granted") {
        if (access === "denied") setNotesDenied(true);
        else toast.show(access === "unavailable" ? "Apple Notes isn’t on this Mac." : "Folevi wasn’t allowed to read Apple Notes.", { tone: "error" });
        return;
      }
      const r = await importAppleNotes(client, scope, appleNotes, { importText, createFolder, onProgress: setProgress, onResults: setResults, onStep, signal: abort.signal });
      setResults(r.results);
      const ok = r.results.filter((x) => x.id).length;
      const line = appleNotesSummary(r);
      setSummary(line);
      toast.show(line, { tone: !r.cancelled && ok === r.results.length ? "success" : "error" });
    } catch (e) {
      toast.show(errorMessage(e), { tone: "error" });
    } finally {
      endProgress();
      setBusy(false);
      setProgress("");
    }
  };
  const runExport = async () => {
    setBusy(true);
    setExportNote(null);
    try {
      const r = await exportScope({ scope });
      // In the Mac app's local mode the ZIP is already saved where the person chose (no url to download).
      if (r.url) {
        const a = document.createElement("a");
        a.href = r.url;
        a.download = r.filename;
        a.click();
      }
      const skipped = r.skippedAssets ?? [];
      if (skipped.length) {
        setExportNote(
          `${skipped.length === 1 ? "1 attachment was" : `${skipped.length} attachments were`} left out because ${r.skippedReason === "size" ? "the export reached its 400 MB size limit" : "they couldn’t be read"}: ${skipped.slice(0, 5).join(", ")}${skipped.length > 5 ? "…" : ""}. They’re listed in manifest.json.`,
        );
        toast.show(`Exported ${r.documents} documents; ${skipped.length} attachments were left out`, { tone: "error" });
      } else {
        toast.show(`Exported ${r.documents} documents and ${r.assets} attachments`, { tone: "success" });
      }
    } catch (e) {
      // Cancelled in the save dialog: nothing to say.
      if ((e as { data?: { code?: string } }).data?.code !== "cancelled") toast.show(errorMessage(e), { tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  const IMPORT_HELP =
    "Markdown and text files, a folder or a ZIP (an Obsidian vault works), a Notion export (Export, Markdown & CSV, as a ZIP), an Evernote export (.enex), Word documents (.docx), HTML and CSV files. Pages keep their headings, lists, to-dos, links, code, quotes, tables and images; Notion pages stay nested and linked, a folder or ZIP keeps its subfolders, and Evernote notes go into a folder named after the notebook. Anything Folevi can't convert is kept as text and listed in the results.";
  const inputs = (
    <>
      <input
        ref={input}
        type="file"
        accept=".md,.markdown,.txt,.zip,.enex,.docx,.html,.htm,.csv,text/markdown,text/plain,text/html,text/csv,application/zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/png,image/jpeg,image/gif,image/webp"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          void runImport(files);
        }}
      />
      <input
        ref={folderInput}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          void runImport(files);
        }}
      />
    </>
  );
  if (iphone) {
    const failed = results.filter((r) => r.error).length;
    return (
      <>
        <IosSection header={`Import into ${where}`} footer={IMPORT_HELP}>
          {inputs}
          <ActionRow label="Choose files" icon={<RowIcon><Upload /></RowIcon>} busy={busy ? "Importing…" : null} onClick={() => input.current?.click()} />
          <ActionRow label="Import a folder" icon={<RowIcon><FolderUp /></RowIcon>} disabled={busy} onClick={() => folderInput.current?.click()} />
          {busy && importAbort.current ? (
            <IosText muted>
              <ImportProgress step={step} clock={clock.current} noun={noun} status={progress} onStop={stop} stopping={stopping} />
            </IosText>
          ) : progress ? (
            <IosText muted>
              <span role="status" aria-live="polite">
                {progress}
              </span>
            </IosText>
          ) : summary ? (
            <IosText muted>{summary}</IosText>
          ) : null}
          {results.length ? <IosRow label="Results" value={failed ? `${results.length - failed} imported, ${failed} failed` : `${results.length} imported`} screen="import-results" /> : null}
        </IosSection>
        <Subscreen id="import-results" title="Import results">
          <IosSection label="Import results">
            {results.map((r, i) => (
              <IosRow
                key={`${r.name}-${i}`}
                label={r.name}
                description={
                  r.error ? (
                    <span className="text-danger">{r.error}</span>
                  ) : (
                    [r.images ? (r.images === 1 ? "1 image uploaded" : `${r.images} images uploaded`) : null, r.files ? (r.files === 1 ? "1 attachment uploaded" : `${r.files} attachments uploaded`) : null, r.outcome && r.outcome !== "created" ? OUTCOME[r.outcome] : null, ...r.warnings.map((w) => `${w.line ? `Line ${w.line}: ` : ""}${w.message}`)].filter(Boolean).join(" · ") || "Imported without changes."
                  )
                }
                onClick={r.id ? () => navigate(`/d/${r.id}`) : undefined}
                chevron={Boolean(r.id)}
              />
            ))}
          </IosSection>
        </Subscreen>
        {target.kind === "personal" && caps.emailToNote ? <EmailToNoteCard /> : null}
        {target.kind === "personal" && caps.account ? <SaveFromAnywhereCard /> : null}
        <IosSection
          header={`Export ${where}`}
          footer={exportNote ?? `A ZIP with every note in ${where} as Markdown (in folders matching your sidebar), all attachments in an assets folder, and a manifest.json describing folders, notes and files. One note can be exported from its … menu as Markdown, HTML or PDF.`}
        >
          <ActionRow label={`Export ${where} (.zip)`} busy={busy ? "Preparing…" : null} onClick={() => void runExport()} />
        </IosSection>
      </>
    );
  }
  return (
    <>
      <Card
        title={`Import into ${where}`}
        description="Markdown and text files, a folder or a ZIP (an Obsidian vault works), a Notion export (Export → Markdown & CSV, as a ZIP), an Evernote export (.enex), Word documents (.docx), HTML and CSV files. Pages keep their headings, lists, to-dos, links, code, quotes, tables and images; Notion pages stay nested and linked, a folder or ZIP keeps its subfolders, and Evernote notes go into a folder named after the notebook. Anything Folevi can’t convert is kept as text and listed below."
      >
        {inputs}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => input.current?.click()} disabled={busy}>
            <Upload size={14} aria-hidden /> {busy ? "Importing…" : "Choose files…"}
          </Button>
          <Button onClick={() => folderInput.current?.click()} disabled={busy}>
            <FolderUp size={14} aria-hidden /> Import a folder…
          </Button>
          {appleNotes ? (
            <Button onClick={() => void runAppleNotes()} disabled={busy}>
              <NotebookText size={14} aria-hidden /> Import from Apple Notes…
            </Button>
          ) : null}
        </div>
        {appleNotes ? (
          <p className="mt-2 text-footnote text-muted">
            Apple Notes: every note with its folders (empty ones too), tags, images, attachments and original dates. Notes locked with a password stay in Notes until you remove their lock.
          </p>
        ) : null}
        {notesDenied ? (
          <div className="mt-2 text-footnote" role="alert">
            <p className="text-danger">Folevi isn’t allowed to read Apple Notes. Turn on Notes under Folevi in System Settings, Privacy &amp; Security, Automation, then try again.</p>
            <Button className="mt-2" onClick={() => appleNotes?.openSettings()}>
              Open System Settings
            </Button>
          </div>
        ) : null}
        {busy && importAbort.current ? (
          <ImportProgress step={step} clock={clock.current} noun={noun} status={progress} onStop={stop} stopping={stopping} />
        ) : (
          <p className="mt-2 text-footnote text-muted" role="status" aria-live="polite">
            {progress || summary}
          </p>
        )}
        {results.length ? (
          <ul className="mt-3 space-y-2 text-subheadline" aria-label="Import results">
            {results.map((r, i) => (
              <li key={`${r.name}-${i}`} className="ui-card rounded-control p-3">
                <p className="font-medium">
                  {r.id ? (
                    <AppLink href={`/d/${r.id}`} className="hover:underline">
                      {r.name}
                    </AppLink>
                  ) : (
                    r.name
                  )}
                  {r.error ? <span className="ml-2 text-danger">{r.error}</span> : null}
                </p>
                {r.images ? <p className="text-footnote text-muted">{r.images === 1 ? "1 image uploaded" : `${r.images} images uploaded`}</p> : null}
                {r.files ? <p className="text-footnote text-muted">{r.files === 1 ? "1 attachment uploaded" : `${r.files} attachments uploaded`}</p> : null}
                {r.outcome && r.outcome !== "created" ? <p className="text-footnote text-muted">{OUTCOME[r.outcome]}</p> : null}
                {r.warnings.length ? (
                  <ul className="mt-1 list-disc pl-5 text-footnote text-muted">
                    {r.warnings.map((w, j) => (
                      <li key={j}>
                        {w.line ? `Line ${w.line}: ` : ""}
                        {w.message}
                      </li>
                    ))}
                  </ul>
                ) : r.id && (!r.outcome || r.outcome === "created") ? (
                  <p className="text-footnote text-muted">Imported without changes.</p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
      {target.kind === "personal" && caps.emailToNote ? <EmailToNoteCard /> : null}
      {target.kind === "personal" && caps.account ? <SaveFromAnywhereCard /> : null}
      {target.kind === "personal" ? <MoveBetweenModes /> : null}
      {target.kind === "personal" ? <TakeoutCard /> : null}
      <Card title={`Export ${where}`} description={`A ZIP with every document in ${where} as Markdown (in folders matching your sidebar), all attachments in an assets folder, and a manifest.json describing folders, documents and files. Single pages can be exported from their ••• menu as Markdown, HTML or PDF.`}>
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => void runExport()}
        >
          {busy ? "Preparing…" : `Export ${where} (.zip)`}
        </Button>
        {exportNote ? (
          <p className="mt-2 text-footnote text-muted" role="status">
            {exportNote}
          </p>
        ) : null}
      </Card>
    </>
  );
}
