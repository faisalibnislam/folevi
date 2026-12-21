"use client";

import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AiIcon } from "@/components/ai/AiIcon";
import { AppWindow, ArrowRightLeft, CopyPlus, FilePlus2, FolderInput, FolderPlus, Link2, MoreHorizontal, Palette, PencilLine, Share2, Trash2, Undo2, UserPlus } from "lucide-react";
import { useCapabilities } from "@/lib/mode";
import { useOpenedOnce } from "@/lib/hooks/useOpenedOnce";
import { FolderShareDialog } from "./FolderShareDialog";
import { placesAvailable, usePlaces } from "@/lib/places";
import { openMovePlaces } from "@/components/places/MovePlaces";
import { canNestFolderIn } from "@folevi/editor-schema";
import { useAppState } from "@/lib/app/state";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { MenuButton, type MenuItem } from "@/components/ui/Menu";
import { PromptDialog } from "@/components/ui/PromptDialog";
import { useToast, errorMessage } from "@/components/ui/Toast";
import { MoveFolderDialog } from "@/components/views/MoveToFolderDialog";
import { useFolderActions, useMoveFolder, useOpenFolders, useFolderTree } from "@/lib/app/folders";
import { MOVE_OR_COPY_LABEL, MoveOrCopyDialog, useCanCopyElsewhere } from "@/components/views/MoveOrCopyDialog";
import { FolderColorDialog } from "./FolderColorDialog";
import { useCreateDocument } from "./useCreateDocument";
import { InviteDialog } from "./InviteDialog";
import { useShell } from "./Shell";
import { useTabs } from "@/lib/app/tabs";
import { useAiEnabled } from "@/components/ai/useAi";
import { useLockMenuItem } from "@/components/e2ee/LockDialog";

export interface MenuFolder {
  id: string;
  name: string;
  parentFolderId: string | null;
  color: string | null;
  /** Always fully encrypted (end-to-end encryption, docs/E2EE_DESIGN.md §10.8), when the folder list says so. */
  locked?: boolean;
}

/**
 * The "…" menu for a folder (sidebar rows and folder cards): new note or folder in it, rename, change
 * colour, move it (into another folder or to the top level), move or copy it to another workspace, share it with people, copy link, invite people
 * to the team workspace (a modal), and delete.
 */
export function FolderMenu({
  folder,
  trigger,
  className,
  cardMenu = false,
  triggerClassName,
  tooltip,
}: {
  folder: MenuFolder;
  trigger?: ReactNode;
  className?: string;
  /** The trigger's own look (a folder page's title row draws it as a button). */
  triggerClassName?: string;
  /** The trigger's tooltip when not its label (a folder page's title row: "More"). */
  tooltip?: string;
  /** The "…" on a folder card: on the iPad, out of sight on touch as a note card's is (globals.css [data-card-menu]). */
  cardMenu?: boolean;
}) {
  const { canEdit, canManage: managesWorkspace, workspace, scope } = useAppState();
  const { openAsk, isNarrow } = useShell();
  const { openInBackground } = useTabs();
  const aiOn = useAiEnabled();
  const createDocument = useCreateDocument();
  const folderActions = useFolderActions();
  const moveFolder = useMoveFolder();
  const [, setFolderOpen] = useOpenFolders();
  // The folder tree (shared with the sidebar's subscription): whether there's room for a folder inside.
  const org = useFolderTree(canEdit ? scope : "skip");
  const folders = org?.folders ?? [];
  const roomInside = canNestFolderIn(folders, folder.id) || !folders.some((f) => f.id === folder.id);
  const subfolders = folders.filter((f) => f.parentFolderId === folder.id).length;
  const toast = useToast();
  const [renaming, setRenaming] = useState(false);
  const [addingInside, setAddingInside] = useState(false);
  const [moving, setMoving] = useState(false);
  const [taking, setTaking] = useState(false);
  const canTake = useCanCopyElsewhere();
  const [inviting, setInviting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const caps = useCapabilities();
  const [deleting, setDeleting] = useState(false);
  const [coloring, setColoring] = useState(false);
  // Personal has no members: inviting people is for team workspaces (single pages are shared instead).
  const canManage = workspace !== null && managesWorkspace;
  // "Always fully encrypted" (only once the account has encryption set up; see LockDialog).
  const lockItem = useLockMenuItem({ kind: "folder", id: folder.id, name: folder.name, locked: folder.locked });
  const act = (p: Promise<unknown>, msg: string) => p.then(() => toast.show(msg), (e) => toast.show(errorMessage(e), { tone: "error" }));

  const copyLink = () => {
    const url = `${window.location.origin}/folders/${folder.id}`;
    void navigator.clipboard.writeText(url).then(
      () => toast.show("Link copied"),
      () => toast.show("Couldn’t copy. Try again.", { tone: "error" }),
    );
  };

  // Several places (docs/MULTI_ACCOUNT_PLAN.md §7.3): another account, or the library on this device.
  const places = usePlaces();
  const elsewhere = placesAvailable() && places.places.some((p) => p.id !== places.current);
  const items: (MenuItem | "separator")[] = [
    // First, on its own (the tab strip shows from tablet width up): the folder's tab, behind the one on screen.
    ...(isNarrow ? [] : [{ label: "Open in new tab", icon: <AppWindow size={14} />, onSelect: () => openInBackground({ id: folder.id, name: folder.name }) }, "separator" as const]),
    ...(canEdit
      ? [
          { label: "New note in folder", icon: <FilePlus2 size={14} />, onSelect: () => void createDocument({ folderId: folder.id }) },
          ...(roomInside ? [{ label: "New folder inside…", icon: <FolderPlus size={14} />, onSelect: () => setAddingInside(true) }] : []),
          "separator" as const,
          { label: "Rename…", icon: <PencilLine size={14} />, onSelect: () => setRenaming(true) },
          { label: "Change color…", icon: <Palette size={14} />, onSelect: () => setColoring(true) },
          { label: "Move folder…", icon: <FolderInput size={14} />, onSelect: () => setMoving(true) },
          ...(elsewhere ? [{ label: "Move to another place…", icon: <ArrowRightLeft size={14} />, onSelect: () => openMovePlaces({ folders: [folder.id], notes: [] }) }] : []),
          ...(folder.parentFolderId
            ? [{ label: "Move to top level", icon: <Undo2 size={14} />, onSelect: () => void act(moveFolder({ folderId: folder.id, parentFolderId: null }), "Moved to the top level") }]
            : []),
        ]
      : []),
    // Reading a folder is enough to copy it (moving takes edit rights: the dialog offers what you can do).
    ...(canTake ? [{ label: MOVE_OR_COPY_LABEL, icon: <CopyPlus size={14} />, onSelect: () => setTaking(true) }] : []),
    ...(aiOn ? [{ label: "Ask Foli AI about this folder…", icon: <AiIcon size={14} className="text-[#7c6cf0]" />, onSelect: () => openAsk(undefined, { id: folder.id, name: folder.name }) }] : []),
    ...(lockItem ? [lockItem] : []),
    // Everyone in the place sees who has access; the dialog lets its managers change it (docs/SHARING.md).
    ...(caps.sharing ? [{ label: "Share…", icon: <Share2 size={14} />, onSelect: () => setSharing(true) }] : []),
    { label: "Copy link", icon: <Link2 size={14} />, onSelect: copyLink },
    ...(canManage ? [{ label: "Invite people…", icon: <UserPlus size={14} />, onSelect: () => setInviting(true) }] : []),
    ...(canEdit ? ["separator" as const, { label: "Delete folder…", icon: <Trash2 size={14} />, danger: true, onSelect: () => setDeleting(true) }] : []),
  ];

  // The dialogs render at the end of <body>: the menu's wrapper is often hidden until hover and styled for
  // the card it sits on, and neither should reach into a dialog.
  const renameDrawn = useOpenedOnce(renaming);
  const addDrawn = useOpenedOnce(addingInside);
  const deleteDrawn = useOpenedOnce(deleting);
  const dialogs = (
    <>
      {coloring ? <FolderColorDialog open onClose={() => setColoring(false)} folder={folder} /> : null}
      {renameDrawn ? <PromptDialog open={renaming} title="Rename folder" label="Folder name" initial={folder.name} onClose={() => setRenaming(false)} onSubmit={(name) => act(Promise.resolve().then(() => folderActions.rename(folder.id, name)), "Renamed")} /> : null}
      {addDrawn ? (
        <PromptDialog
          open={addingInside}
          title={`New folder in “${folder.name}”`}
          label="Folder name"
          confirmLabel="Create folder"
          onClose={() => setAddingInside(false)}
          onSubmit={async (name) => {
            try {
              folderActions.create(name, folder.id);
              // Open the folder in the sidebar so the new one shows.
              setFolderOpen(folder.id, true);
            } catch (e) {
              toast.show(errorMessage(e), { tone: "error" });
            }
          }}
        />
      ) : null}
      {moving ? (
        <MoveFolderDialog
          open
          onClose={() => setMoving(false)}
          folder={folder}
          onPick={(parent) => {
            if (parent.id) setFolderOpen(parent.id, true);
            void act(moveFolder({ folderId: folder.id, parentFolderId: parent.id }), `Moved to ${parent.name}`);
          }}
        />
      ) : null}
      {taking ? <MoveOrCopyDialog open onClose={() => setTaking(false)} folders={[{ id: folder.id, name: folder.name }]} canMove={canEdit} follow={typeof window !== "undefined" && window.location.pathname === `/folders/${folder.id}`} /> : null}
      {inviting && workspace ? <InviteDialog workspace={workspace} open onClose={() => setInviting(false)} /> : null}
      {sharing ? <FolderShareDialog open onClose={() => setSharing(false)} folderId={folder.id} name={folder.name} /> : null}
      {deleteDrawn ? (
        <Dialog
          open={deleting}
          onClose={() => setDeleting(false)}
          title={`Delete “${folder.name}”?`}
          description={
            subfolders
              ? `The folder is removed. Its documents are kept and move to Drafts. Its ${subfolders === 1 ? "subfolder moves" : "subfolders move"} up a level, with everything inside.`
              : "The folder is removed. Its documents are kept and move to Drafts."
          }
          size="sm"
          // In the apps: the system's alert.
          confirm={{ label: "Delete folder", destructive: true, onConfirm: () => void act(Promise.resolve().then(() => folderActions.remove(folder.id, folder.name)), "Folder deleted") }}
          footer={
            <>
              <Button onClick={() => setDeleting(false)}>Cancel</Button>
              <Button
                variant="danger"
                onClick={() => {
                  setDeleting(false);
                  void act(Promise.resolve().then(() => folderActions.remove(folder.id, folder.name)), "Folder deleted");
                }}
              >
                Delete folder
              </Button>
            </>
          }
        />
      ) : null}
    </>
  );

  return (
    <div className={className} data-card-menu={cardMenu ? "" : undefined}>
      <MenuButton label={`Folder options for ${folder.name}`} trigger={trigger ?? <MoreHorizontal size={14} aria-hidden />} triggerClassName={triggerClassName} tooltip={tooltip} items={items} />
      {typeof document === "undefined" ? null : createPortal(dialogs, document.body)}
    </div>
  );
}
