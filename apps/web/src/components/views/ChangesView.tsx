"use client";

import { useMutation } from "convex/react";
import { useQuery, useQueryState } from "@/lib/convex/queries";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useMemo, useState } from "react";
import { blocksFileIds, rankSequence } from "@folevi/editor-schema";
import { Check, ExternalLink, RotateCcw, X, FileDiff } from "lucide-react";
import { api } from "@/lib/convex/api";
import { AppLink, useAppRouter } from "@/lib/app/router";
import { ViewChrome } from "@/components/app/Shell";
import { formatRelative } from "@/lib/format";
import { useMinute } from "@/lib/hooks/useMinute";
import { diffVersions, type BlockChange } from "@/lib/history/diff";
import type { previewHeldChange } from "@/lib/e2ee/features";
import { changeCounts, whoChanged } from "@/lib/history/changeWords";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { useToast, errorMessage } from "@/components/ui/Toast";
import { ReadOnlyBlocks, type ChangePerson } from "@/components/doc/ReadOnlyBlocks";
import "@/components/editor/editor.css";
import "@/components/editor/insert-blocks.css";
import "@/components/editor/flowchart/flowchart.css";
import "@/components/editor/canvas/canvas.css";
import "@/components/editor/mindmap/mindmap.css";
import "@/components/editor/stickies/stickies.css";
import "@/components/editor/chart/chart.css";
import "@/components/editor/wireframe/wireframe.css";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadFailed } from "@/components/ui/LoadFailed";

type ChangeList = FunctionReturnType<typeof api.changes.list>;
type NoteChanges = ChangeList["notes"][number];
type Proposal = FunctionReturnType<typeof api.proposals.list>[number];
type People = Record<string, ChangePerson & { key?: string }>;
const NO_FILES: Record<string, string> = {};

/**
 * Changes: changes connected apps proposed to your notes, waiting for you to accept or reject them (Proposed),
 * and what other people, connected apps and Foli AI changed in notes you've opened since you last looked
 * (Changed), one card per note with what changed in it (from version history's diff). Open it, mark it seen,
 * or undo it.
 */
export function ChangesView() {
  const changes = useQueryState(api.changes.list, {});
  const data = changes.data;
  const now = useMinute();
  const proposals = useQuery(api.proposals.list, { now });
  const markSeen = useMutation(api.changes.markSeen);
  const toast = useToast();
  const notes = data?.notes ?? [];
  const waiting = proposals ?? [];
  const subtitle =
    data === undefined
      ? undefined
      : [waiting.length ? `${waiting.length} proposed` : null, notes.length ? `${notes.length} ${notes.length === 1 ? "note" : "notes"} changed since you last looked` : null].filter(Boolean).join(" · ") || "Nothing new";
  return (
    <ViewChrome title={<h1 className="text-subheadline font-semibold">Changes</h1>} subtitle={subtitle} tabTitle="Changes">
      <div className="mx-auto max-w-3xl px-4 pb-[max(6rem,var(--fab-clearance))] pt-6 sm:px-8">
        {waiting.length ? (
          <section aria-labelledby="changes-proposed" className="mb-10">
            <h2 id="changes-proposed" className="text-headline font-semibold text-heading">
              Proposed
            </h2>
            <p className="mt-1 max-w-xl text-subheadline text-muted">What connected apps want to change or share. Nothing happens until you accept.</p>
            <ul className="mt-4 space-y-4" aria-label="Proposed changes">
              {waiting.map((p) => (
                <li key={p.id}>
                  <ProposalCard proposal={p} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {waiting.length ? (
          <h2 className="mb-1 text-headline font-semibold text-heading" id="changes-changed">
            Changed
          </h2>
        ) : null}
        {notes.length > 1 ? (
          <div className="flex justify-end">
            <Button onClick={() => void markSeen({ documentIds: notes.map((n) => n.id) }).catch((e) => toast.show(errorMessage(e), { tone: "error" }))}>
              <Check size={14} aria-hidden /> Mark all as seen
            </Button>
          </div>
        ) : null}
        {data === undefined && changes.failed ? (
          <LoadFailed what="what changed" onRetry={changes.retry} />
        ) : data === undefined ? (
          <div className="mt-6 h-32 animate-pulse rounded-control bg-surface motion-reduce:animate-none" role="status" aria-busy aria-label="Loading changes" />
        ) : notes.length === 0 && waiting.length ? (
          <p className="mt-4 text-subheadline text-muted">Nothing else changed since you last looked.</p>
        ) : notes.length === 0 ? (
          <EmptyState icon={FileDiff} title="You’re all caught up" body="When someone else changes a note you’ve opened, it shows up here until you look." />
        ) : (
          <ul className="mt-6 space-y-4" aria-label="Changed notes">
            {notes.map((n) => (
              <li key={n.id}>
                <ChangeCard note={n} people={data.people} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </ViewChrome>
  );
}

/** What accepting each kind says, before and after. */
const PROPOSAL_WORDS: Record<Proposal["kind"], { accept: string; done: (title: string) => string }> = {
  append: { accept: "Accept", done: (t) => `Added to “${t}”` },
  edit: { accept: "Accept", done: (t) => `Changed “${t}”` },
  restore: { accept: "Go back", done: (t) => `“${t}” is back as it was` },
  trash: { accept: "Move to Trash", done: (t) => `Moved “${t}” to Trash` },
  folder_delete: { accept: "Delete folder", done: (t) => `Deleted “${t}”` },
  publish: { accept: "Publish", done: (t) => `Published “${t}”` },
  invite: { accept: "Share", done: (t) => `Shared “${t}”` },
};

/** An encrypted note's held change, opened on this device: undefined while it opens, null when it can't be. */
function useHeldChange(proposal: Proposal) {
  const [opened, setOpened] = useState<Awaited<ReturnType<typeof previewHeldChange>> | undefined>(undefined);
  const { inboxId, documentId } = proposal;
  useEffect(() => {
    if (!inboxId || !documentId) return;
    let live = true;
    void import("@/lib/e2ee/features").then((m) => m.previewHeldChange(inboxId, documentId)).then(
      (r) => live && setOpened(r),
      () => live && setOpened(null),
    );
    return () => {
      live = false;
    };
  }, [inboxId, documentId]);
  return inboxId ? opened : null;
}

/**
 * A change an app proposed: the note, who proposed what and when, and the lines it would add, marked as added
 * (like version history). Accept makes it (as the app, with a version saved first); Reject leaves the note
 * alone. When the note can't take it any more, it says why and only Reject is offered.
 */
function ProposalCard({ proposal }: { proposal: Proposal }) {
  const accept = useMutation(api.proposals.accept);
  const reject = useMutation(api.proposals.reject);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const words = PROPOSAL_WORDS[proposal.kind];
  const headingId = `proposal-${proposal.id}`;
  const people: People = useMemo(() => ({ app: { name: proposal.sourceName, color: "accent", avatarUrl: null } }), [proposal.sourceName]);
  // An encrypted note's change: its words are opened on this device (nothing else can read them).
  const held = useHeldChange(proposal);
  const title = held?.title ?? proposal.title;
  const { shownBlocks, changes } = useMemo(() => {
    const after = held?.blocks ?? proposal.blocks;
    const before = held?.before ?? proposal.before;
    const by = { author: "app", at: proposal.createdAt };
    const next = new Set(after.map((b) => b.id));
    const was = new Set(before.map((b) => b.id));
    const marks = new Map<string, BlockChange>();
    // A changed line shows as it was, then as it would be; ids stay apart, and nothing is nested out of sight.
    const gone = before.map((b) => ({ ...b, id: `was-${b.id}`, parentId: null }));
    for (const b of gone) marks.set(b.id, { kind: "removed", ...by });
    for (const b of after) marks.set(b.id, { kind: "added", ...by });
    const flat = after.map((b) => ({ ...b, parentId: b.parentId !== null && next.has(b.parentId) && !was.has(b.id) ? b.parentId : null }));
    const all = [...gone, ...flat];
    const ranks = rankSequence(all.length);
    return { shownBlocks: all.map((b, i) => ({ ...b, rank: ranks[i]! })), changes: marks };
  }, [proposal, held]);

  const shown = problem ?? proposal.problem ?? held?.problem ?? null;
  const run = async (action: "accept" | "reject") => {
    setBusy(true);
    try {
      if (action === "accept") {
        await accept({ proposalId: proposal.id });
        toast.show(proposal.inboxId ? `“${title}” will change in a moment` : words.done(title), { tone: "success" });
      } else {
        await reject({ proposalId: proposal.id });
        toast.show("Proposal rejected");
      }
    } catch (e) {
      if (action === "accept") setProblem(errorMessage(e));
      else toast.show(errorMessage(e), { tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <article aria-labelledby={headingId} className="ui-card overflow-hidden rounded-control">
      <header className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 pb-2 pt-3">
        <div className="min-w-0 flex-1">
          <h3 id={headingId} className="truncate text-headline font-semibold text-heading">
            {proposal.documentId ? (
              <AppLink href={`/d/${proposal.documentId}`} className="rounded-tiny outline-none hover:underline focus-visible:ring-2 focus-visible:ring-focus">
                {title}
              </AppLink>
            ) : (
              title
            )}
          </h3>
          <p className="mt-1 text-footnote text-muted">
            <span className="text-ink">{proposal.sourceName}</span> proposed this {formatRelative(proposal.createdAt)}
          </p>
          <p className="mt-0.5 text-footnote text-muted">{proposal.summary}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {!shown ? (
            <Button variant="primary" disabled={busy} onClick={() => void run("accept")}>
              <Check size={14} aria-hidden /> {words.accept}
            </Button>
          ) : null}
          <Button variant="ghost" disabled={busy} onClick={() => void run("reject")}>
            <X size={14} aria-hidden /> Reject
          </Button>
        </div>
      </header>
      {shown ? (
        <p role="alert" className="border-t border-line px-4 py-2 text-subheadline text-danger">
          {shown}
        </p>
      ) : null}
      {proposal.kind === "append" || proposal.kind === "edit" ? (
        <div className="border-t border-line bg-[var(--color-surface-sunken)] px-4 py-3">
          {shownBlocks.length ? (
            <div className="fb-page max-h-80 overflow-y-auto !p-0 text-body [&>.fb-editor]:!pb-0" aria-label={`What ${proposal.sourceName} would ${proposal.kind === "append" ? "add to" : "change in"} ${title}`} role="group">
              <ReadOnlyBlocks blocks={shownBlocks} fileUrls={NO_FILES} changes={changes} people={people} />
            </div>
          ) : proposal.inboxId ? (
            <p className="text-subheadline text-muted">{held === undefined ? "Opening the change…" : "Unlock your encrypted notes on this device to see the change."}</p>
          ) : (
            <p className="text-subheadline text-muted">{proposal.documentId ? "This only moves lines." : "You can’t open this note, so its proposal isn’t shown."}</p>
          )}
        </div>
      ) : null}
    </article>
  );
}

function ChangeCard({ note, people }: { note: NoteChanges; people: People }) {
  const { navigate } = useAppRouter();
  const toast = useToast();
  const markSeen = useMutation(api.changes.markSeen);
  const undo = useMutation(api.changes.undo);
  const restore = useMutation(api.documents.restoreSnapshot);
  const [busy, setBusy] = useState(false);
  const detail = useQuery(api.changes.note, { documentId: note.id });
  const everyone: People = useMemo(() => ({ ...people, ...detail?.people }), [people, detail]);
  const names = note.actors.map((k) => everyone[k]?.name ?? "Someone");
  const title = note.title || "Untitled";
  const headingId = `changes-${note.id}`;

  // The changed lines, marked like version history (word by word when the version from before is known).
  const diff = useMemo(() => {
    if (!detail) return null;
    if (detail.previous) {
      const d = diffVersions(detail.previous, detail.blocks, detail.authors, detail.removed);
      return { blocks: d.blocks.filter((b) => d.changes.has(b.id)), changes: d.changes };
    }
    const kinds = new Map(detail.kinds);
    const by = new Map(detail.authors.map(([id, key, at]) => [id, [key, at] as const]));
    const changes = new Map<string, BlockChange>();
    for (const b of detail.blocks) {
      const [author, at] = by.get(b.id) ?? [null, null];
      changes.set(b.id, { kind: kinds.get(b.id) === "added" ? "added" : "edited", author, at });
    }
    return { blocks: detail.blocks, changes };
  }, [detail]);

  const fileIds = useMemo(() => blocksFileIds(diff?.blocks ?? []), [diff]);
  const [now] = useState(() => Date.now());
  const files = useQuery(api.files.urls, fileIds.length ? { fileIds, now } : "skip");
  const fileUrls = useMemo(() => Object.fromEntries(Object.entries(files ?? {}).map(([id, f]) => [id, f.url])), [files]);

  const doUndo = async () => {
    setBusy(true);
    try {
      const { undoVersionId } = await undo({ documentId: note.id });
      toast.show(`Undid the changes to “${title}”`, {
        tone: "success",
        action: undoVersionId
          ? { label: "Undo", onClick: () => void restore({ snapshotId: undoVersionId }).then(() => toast.show("Changes put back"), (e) => toast.show(errorMessage(e), { tone: "error" })) }
          : undefined,
      });
    } catch (e) {
      toast.show(errorMessage(e), { tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <article aria-labelledby={headingId} className="ui-card overflow-hidden rounded-control">
      <header className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 pb-2 pt-3">
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className="truncate text-headline font-semibold text-heading">
            <AppLink href={`/d/${note.id}`} className="rounded-tiny outline-none hover:underline focus-visible:ring-2 focus-visible:ring-focus">
              {title}
            </AppLink>
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-footnote text-muted">
            <span className="inline-flex items-center -space-x-1" aria-hidden>
              {note.actors.slice(0, 3).map((k) => (
                <Avatar key={k} name={everyone[k]?.name ?? "Someone"} url={everyone[k]?.avatarUrl} size={16} ring={`var(--color-${everyone[k]?.color ?? "ink-muted"})`} />
              ))}
            </span>
            <span>
              <span className="text-ink">{whoChanged(names)}</span> · {formatRelative(note.at)}
            </span>
          </p>
          <p className="mt-0.5 text-footnote text-muted">{changeCounts(note)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="ghost" onClick={() => navigate(`/d/${note.id}`)}>
            <ExternalLink size={14} aria-hidden /> Open note
          </Button>
          <Button variant="ghost" onClick={() => void markSeen({ documentIds: [note.id] }).catch((e) => toast.show(errorMessage(e), { tone: "error" }))}>
            <Check size={14} aria-hidden /> Mark as seen
          </Button>
          {detail?.canUndo ? (
            <Button variant="ghost" disabled={busy} onClick={() => void doUndo()}>
              <RotateCcw size={14} aria-hidden /> Undo this change
            </Button>
          ) : null}
        </div>
      </header>
      <div className="border-t border-line bg-[var(--color-surface-sunken)] px-4 py-3">
        {!diff ? (
          <div className="h-10 animate-pulse rounded-tiny bg-sunken motion-reduce:animate-none" role="status" aria-busy aria-label="Loading what changed" />
        ) : diff.blocks.length ? (
          <div className="fb-page max-h-80 overflow-y-auto !p-0 text-body [&>.fb-editor]:!pb-0" aria-label={`What changed in ${title}`} role="group">
            <ReadOnlyBlocks blocks={diff.blocks} fileUrls={fileUrls} changes={diff.changes} people={everyone} />
          </div>
        ) : (
          <p className="text-subheadline text-muted">{note.removed ? "Lines were removed." : "Only formatting or order changed."}</p>
        )}
      </div>
    </article>
  );
}
