"use client";

import { useMutation } from "convex/react";
import { useCapabilities } from "@/lib/mode";
import { useEffect, useId, useState } from "react";
import { flattenFolders, type WireScope } from "@folevi/editor-schema";
import { api } from "@/lib/convex/api";
import { useFolderTree } from "@/lib/app/folders";
import { useAppState } from "@/lib/app/state";
import { useAppRouter } from "@/lib/app/router";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Dialog } from "@/components/ui/Dialog";
import { Select } from "@/components/ui/Select";
import { useToast, errorMessage } from "@/components/ui/Toast";
import { useRadioGroup } from "@/lib/a11y/radioGroup";

const PERSONAL = "personal";

/** The menus' name for it, wherever notes and folders have one. */
export const MOVE_OR_COPY_LABEL = "Move or copy to workspace…";

export type PlaceMode = "move" | "copy";

/** Whether there's another place to move or copy to (Personal, or a workspace where you can add pages). */
export function useCanCopyElsewhere(): boolean {
  const { scope, workspaces } = useAppState();
  // A local library is the only place there is (docs/LOCAL_MODE_PLAN.md §2.4).
  if (!useCapabilities().copyTo) return false;
  return scope.kind === "workspace" || workspaces.some((w) => w.canEdit !== false);
}

const several = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n.toLocaleString()} ${many}`);

/**
 * Moves or copies notes, or folders with everything in them, to another place: your Personal or a workspace
 * where you can add pages, into a folder there or none. Moving takes the note itself (convex/moves.ts); copying
 * makes a new one and leaves the original (convex/copies.ts). Copying also works within the place you're in.
 */
export function MoveOrCopyDialog({
  open,
  onClose,
  documentIds = [],
  folders = [],
  noteTitle,
  from,
  canMove = true,
  follow = false,
}: {
  open: boolean;
  onClose: () => void;
  documentIds?: string[];
  folders?: { id: string; name: string }[];
  noteTitle?: string;
  /** Where they are now (default: the place you're in; null: none of yours, a page shared with you). */
  from?: WireScope | null;
  /** False: they can only be copied (a page shared with you, a workspace you only read). */
  canMove?: boolean;
  /** It's on screen: once moved, go where it went. */
  follow?: boolean;
}) {
  const { scope: here, workspaces, setContext, engine } = useAppState();
  const { navigate } = useAppRouter();
  const moveTo = useMutation(api.moves.moveTo);
  const copyTo = useMutation(api.copies.copyTo);
  const moveFolder = useMutation(api.moves.moveFolder);
  const copyFolder = useMutation(api.copies.copyFolder);
  const toast = useToast();
  const ids = useId();
  // Places you can add pages to; the place you're in comes first after Personal, as in the switcher.
  const all = [{ key: PERSONAL, name: "Personal" }, ...workspaces.filter((w) => w.canEdit !== false).map((w) => ({ key: w.id, name: w.name }))];
  const source = from === undefined ? here : from;
  const hereKey = source === null ? null : source.kind === "personal" ? PERSONAL : source.workspaceId;
  const currentKey = here.kind === "personal" ? PERSONAL : here.workspaceId;
  const elsewhere = all.filter((p) => p.key !== hereKey);
  const movable = canMove && source !== null && elsewhere.length > 0;
  // Somewhere other than here by default: this is mostly for taking a note across.
  const defaultPlace = elsewhere[0]?.key ?? PERSONAL;
  const [mode, setMode] = useState<PlaceMode>(movable ? "move" : "copy");
  const [place, setPlace] = useState(defaultPlace);
  const [folderId, setFolderId] = useState("");
  const [withSubpages, setWithSubpages] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setMode(movable ? "move" : "copy");
    setPlace(defaultPlace);
    setFolderId("");
    setWithSubpages(true);
    setBusy(false);
    // Only when the dialog opens: the place list doesn't reset a choice being made.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const moving = mode === "move" && movable;
  const places = moving ? elsewhere : all;
  const destination: WireScope = place === PERSONAL ? { kind: "personal" } : { kind: "workspace", workspaceId: place };
  const org = useFolderTree(open ? destination : "skip");
  const placeName = all.find((p) => p.key === place)?.name ?? "Personal";
  const count = documentIds.length + folders.length;
  const hasFolders = folders.length > 0;
  const noun = [folders.length ? several(folders.length, "folder", "folders") : "", documentIds.length ? several(documentIds.length, "note", "notes") : ""].filter(Boolean).join(" and ");
  const what = count === 1 ? `“${(folders[0]?.name ?? noteTitle)?.trim() || "Untitled"}”` : noun;

  const pickMode = (next: PlaceMode) => {
    setMode(next);
    // Moving goes somewhere else; copying may stay here.
    if (next === "move" && place === hereKey) {
      setPlace(defaultPlace);
      setFolderId("");
    }
  };
  const group = useRadioGroup();

  const run = async () => {
    setBusy(true);
    const into = folderId || null;
    let done = 0;
    let first: string | null = null;
    // What a folder's move left behind, and why (you may not move a note others made, for one).
    let left = 0;
    let problem: string | null = null;
    let more = false;
    try {
      // The server moves and copies what it has: the last words typed go first.
      await engine?.whenSent(folders.length ? null : documentIds, { copy: !moving });
      for (const f of folders) {
        const r = moving ? await moveFolder({ folderId: f.id, destination, parentFolderId: into }) : { ...(await copyFolder({ folderId: f.id, destination, parentFolderId: into })), left: 0, problem: null };
        first ??= `/folders/${r.id}`;
        left += r.left;
        problem ??= r.problem;
        more ||= r.more;
        done++;
      }
      for (const documentId of documentIds) {
        const r = moving ? await moveTo({ documentId, destination, folderId: into }) : await copyTo({ documentId, destination, folderId: into, includeSubpages: withSubpages });
        first ??= `/d/${r.id}`;
        done++;
      }
    } catch (e) {
      setBusy(false);
      toast.show(done ? `${moving ? "Moved" : "Copied"} ${done} of ${count}. ${errorMessage(e)}` : errorMessage(e), { tone: "error" });
      if (done) onClose();
      return;
    }
    onClose();
    const show = () => {
      // It opens in its own place: switch there first when it's somewhere else.
      if (place !== currentKey) setContext(destination);
      navigate(first!);
    };
    const open = { label: "Open", onClick: show };
    if (left) toast.show(`Moved to ${placeName}. ${several(left, "note", "notes")} stayed here. ${problem ?? ""}`.trim(), { action: open });
    else if (more) toast.show(`${moving ? "Moving" : "Copying"} to ${placeName}. The rest follows in the background.`, { action: open });
    else toast.show(`${moving ? "Moved" : "Copied"} ${count === 1 ? "" : `${noun} `}to ${placeName}`, { action: follow && moving ? undefined : open });
    if (follow && moving) show();
  };

  const verb = moving ? "Move" : "Copy";
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={movable ? `Move or copy ${what}` : `Copy ${what}`}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={busy} onClick={() => void run()}>
            {busy ? (moving ? "Moving…" : "Copying…") : verb}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {movable ? (
          <div role="radiogroup" aria-label="Move or copy" ref={group.ref} onKeyDown={group.onKeyDown} className="ui-seg ui-well w-full">
            {(["move", "copy"] as const).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} data-active={mode === m} disabled={busy} onClick={() => pickMode(m)} className="flex-1">
                {m === "move" ? "Move" : "Copy"}
              </button>
            ))}
          </div>
        ) : null}
        <div>
          <label htmlFor={`${ids}-place`} className="block text-subheadline font-medium">
            {verb} to
          </label>
          <Select
            id={`${ids}-place`}
            value={place}
            onChange={(e) => {
              setPlace(e.target.value);
              setFolderId("");
            }}
            className="ui-input mt-1.5 h-control w-full px-3 text-callout"
          >
            {places.map((p) => (
              <option key={p.key} value={p.key}>
                {p.key === hereKey ? `${p.name} (here)` : p.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label htmlFor={`${ids}-folder`} className="block text-subheadline font-medium">
            Folder
          </label>
          <Select id={`${ids}-folder`} value={folderId} onChange={(e) => setFolderId(e.target.value)} className="ui-input mt-1.5 h-control w-full px-3 text-callout" disabled={org === undefined}>
            <option value="">{hasFolders ? (documentIds.length ? "No folder" : "Top level") : "No folder (Drafts)"}</option>
            {flattenFolders(org?.folders ?? []).map(({ folder: f, depth }) => (
              <option key={f.id} value={f.id}>
                {"   ".repeat(depth)}
                {f.name}
              </option>
            ))}
          </Select>
        </div>
        {!moving && documentIds.length ? (
          <Checkbox checked={withSubpages} onChange={setWithSubpages} describedBy={`${ids}-about`}>
            <span className="text-subheadline">Include sub-pages</span>
          </Checkbox>
        ) : null}
        <p id={`${ids}-about`} className="text-subheadline text-muted">
          {moving
            ? "Comments and version history go along. Sharing ends: people it was shared with and public links lose access. Files count toward the storage there."
            : hasFolders
              ? "The originals stay where they are, with their comments and version history. Files are copied too and count toward the storage there. Archived notes aren't copied."
              : "The original stays where it is, with its comments and version history. Files are copied too and count toward the storage there. A collection is copied as a table of what it shows."}
        </p>
      </div>
    </Dialog>
  );
}
