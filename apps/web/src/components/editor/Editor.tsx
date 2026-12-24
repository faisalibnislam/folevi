"use client";

import { EditorContent, useEditor, type Editor as TiptapEditor } from "@tiptap/react";
import type { EditorOptions } from "@tiptap/core";
import { NodeSelection, Selection, TextSelection, type EditorState } from "@tiptap/pm/state";
import type { Node as PMNode } from "@tiptap/pm/model";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { LIMITS, SCHEMA_VERSION, rankBetween, ulid, type WireBlock } from "@folevi/editor-schema";
import { useMutation } from "convex/react";
import { api } from "@/lib/convex/api";
import type { SyncEngine } from "@/lib/sync/engine";
import { enqueueUpload, imageFileSize } from "@/lib/sync/uploads";
import { splitLongBlocks } from "./longBlocks";
import { restoreUploadedFiles } from "./NodeViews";
import { MAX_FILE_BYTES, MAX_IMAGE_BYTES } from "@folevi/editor-schema/fileBytes";
import { decorationsKey, type DecorationInputs, type TriggerState } from "./plugins";
import { editorExtensions } from "./editorExtensions";
import { blocksToDoc, docToBlocks, localChanges } from "./convert";
import { clipboardBlocks, handleEditorPaste, insertPastedBlocks } from "./paste";
import { readBlockClip } from "./blockClipboard";
import { usePastedFiles } from "./pastedFiles";
import { useClipboardImageFiles } from "./canvas/imageFiles";
import { remoteTransaction } from "./remoteApply";
import { PageLinkStatusWatcher } from "./PageLinkStatusWatcher";
import { EditorSpelling } from "./EditorSpelling";
import { DOCK_SCROLL_MARGIN, DOCK_SCROLL_THRESHOLD } from "./scrollEdges";
import { EditorMenus } from "./EditorMenus";
import { focusBlockById } from "./findReplace";
import { insertBlockAfterCurrent, subtreeRange, moveSubtreeTo } from "./commands";
import { applySideDrop } from "./columns/columnsCommands";
import type { SideDrop } from "./columns/columnsLayout";
import { closeHistory } from "@tiptap/pm/history";
import { SYNCED_BODY_ATTR } from "./synced/nested";
import { useAiEnabled } from "@/components/ai/useAi";
import { FLUSH_BLOCKS_EVENT, commitOpenField, flushBlocks } from "./canvas/leaveFlush";
import { spellingSupported } from "@/lib/spelling/web";
import { clearNoteHistory, keepNoteHistory, restoreNoteHistory } from "./historyKeep";

export interface EditorHandle {
  /** Pushes pending local edits into the sync engine immediately. */
  flush: () => void;
  /** Re-applies the engine's view of the document (remote changes) without disturbing the cursor. */
  applyFromEngine: () => void;
  editor: TiptapEditor | null;
  focusBlock: (blockId: string) => void;
}

interface Props {
  documentId: string;
  engine: SyncEngine;
  accountKey: string;
  editable: boolean;
  decorations: DecorationInputs;
  onFocusBlock?: (blockId: string | null) => void;
  onCommentBlock?: (blockId: string) => void;
  onEditorReady?: (editor: TiptapEditor) => void;
  placeholder?: string;
  /** ↑ on the first line: leave the body (to the title). Returns whether it did. */
  onExitTop?: () => boolean;
  /** The editor's accessible name ("Document body"; a synced block's own editor says "Synced block"). */
  label?: string;
}

/** How long writing rests before the server is asked to re-space a list's long ranks. */
const REBALANCE_REST_MS = 4000;
const FLUSH_DELAY = 250;
const FLUSH_MAX_WAIT = 1000;

export const Editor = forwardRef<EditorHandle, Props>(function Editor(
  { documentId, engine, accountKey, editable, decorations, onFocusBlock, onCommentBlock, onEditorReady, placeholder, onExitTop, label },
  ref,
) {
  const [trigger, setTrigger] = useState<TriggerState | null>(null);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtySince = useRef(0);
  const onExitTopRef = useRef(onExitTop);
  onExitTopRef.current = onExitTop;
  const dirty = useRef(false);
  /** When the note was last edited here (runRebalance waits for a pause). */
  const editedAt = useRef(0);
  // The empty-line hint mentions ⌘J while the AI assistant is on (read by the placeholder at render time).
  const aiHint = useRef(false);
  aiHint.current = useAiEnabled() && editable;
  // Nothing is ever flushed until the editor shows the document's real content (prevents an empty,
  // not-yet-loaded editor from being mistaken for "the person deleted everything").
  const hydrated = useRef(false);
  // The blocks as the editor last showed them (after its own last save, or the last remote change it took in).
  // Local edits are what differs from these, never what differs from the engine: the engine may already hold a
  // remote change the editor hasn't shown yet (one waiting for an input method to finish composing), and
  // comparing with it would save the older text over it, or delete a block someone just added.
  const shown = useRef<Map<string, WireBlock>>(new Map());
  const showEngine = useCallback(() => {
    shown.current = new Map(engine.documentBlocks(documentId).map((b) => [b.id, b]));
    engine.markShown(documentId);
  }, [engine, documentId]);

  // Fractional ranks grow when blocks are repeatedly inserted between the same neighbours. When one gets
  // long, ask the server to re-space that sibling list once our own queued changes have synced.
  const rebalance = useMutation(api.blocks.rebalance);
  const rebalanceParents = useRef(new Set<string | null>());
  const rebalanceLater = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runRebalance = useCallback(() => {
    // Not while the person is writing (the editor holds typing it hasn't saved, or saved it a moment ago):
    // a re-spacing that lands mid-sentence moves every line's rank under the caret. It waits for a pause.
    if (!rebalanceParents.current.size || engine.hasLocalWork(documentId) || !navigator.onLine) return;
    if (dirty.current || Date.now() - editedAt.current < REBALANCE_REST_MS) {
      // (Asked again once writing has rested: the engine may have nothing more to say until the next edit.)
      rebalanceLater.current ??= setTimeout(() => {
        rebalanceLater.current = null;
        runRebalanceRef.current();
      }, REBALANCE_REST_MS);
      return;
    }
    const parents = [...rebalanceParents.current];
    rebalanceParents.current.clear();
    for (const parentId of parents) {
      rebalance({ documentId, parentId }).catch(() => {
        // Not fatal (e.g. read-only now): ranks stay valid, just long. Try again after the next edit.
      });
    }
  }, [engine, documentId, rebalance]);
  const runRebalanceRef = useRef(runRebalance);
  runRebalanceRef.current = runRebalance;
  useEffect(() => engine.subscribe(() => runRebalance()), [engine, runRebalance]);
  useEffect(
    () => () => {
      if (rebalanceLater.current) clearTimeout(rebalanceLater.current);
    },
    [],
  );

  const extensions = useMemo(
    () => editorExtensions({ aiHint, placeholder, onTrigger: setTrigger }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const flushLocal = useCallback(
    (editor: TiptapEditor | null) => {
      if (flushTimer.current) {
        clearTimeout(flushTimer.current);
        flushTimer.current = null;
      }
      dirtySince.current = 0;
      if (!editor || !dirty.current || !hydrated.current) return;
      // What's too long for one block continues in the next (the server would refuse it whole).
      const cut = editor.isDestroyed || editor.view.composing ? null : splitLongBlocks(editor.state);
      if (cut) editor.view.dispatch(cut);
      dirty.current = false;
      engine.setEditing(documentId, false);
      const { next, upserts, deletes } = localChanges(editor.state.doc, shown.current, editor.schema);
      // One save for the whole flush. Changes go first, in document order (parents before the blocks nested
      // under them), then deletes: a block moved out from under a deleted parent must move before the delete.
      // Each is based on the version the editor showed (older than the engine's when a remote change to it is
      // still waiting to be shown).
      engine.batch(() => {
        for (const u of upserts) {
          // A block that comes back after this device deleted it (undo) is restored, not re-created.
          if (engine.isBlockDeleted(documentId, u.block.id)) engine.restoreBlock(documentId, u.block.id);
          engine.upsertBlock(documentId, u.block, u.fields, engine.unshownRevision(u.block.id));
          if (u.fields.includes("position") && u.block.rank.length > LIMITS.maxRankLength / 2) rebalanceParents.current.add(u.block.parentId);
        }
        for (const d of deletes) engine.deleteBlock(documentId, d, engine.unshownRevision(d));
      });
      shown.current = new Map(next.map((b) => [b.id, b]));
    },
    [engine, documentId],
  );

  // What the editor opens with, worked out once: Tiptap compares its options after every render, and a new
  // document (or a new editorProps object) each time made it set them again and update the whole view.
  // With it, the engine's blocks it was made from (hydrate, below).
  const [opened] = useState(() => {
    const blocks = engine.documentBlocks(documentId);
    return { blocks, content: blocksToDoc(blocks) };
  });
  const content = opened.content;

  // What the editor opened with (the engine's blocks as they were then): from here on, what differs from it is
  // the person's own and is saved. Only ever a document from before any local change, never one with typing
  // in it, or that typing would count as already saved and be lost.
  //
  // The editor is made a moment after its first render, and the engine may have taken in newer blocks in
  // between (the note was open on this device before and has changed elsewhere: the server's answer, already
  // at hand, is reconciled by the page before the editor exists to be told). The editor then shows the older
  // blocks. `shown` says so, and the engine is not told its newer ones were shown, so an edit made before they
  // are drawn goes out based on the older version and the server sees the conflict. (It used to go out as an
  // edit of the newer version, replacing the other device's change to that line with no question asked, and
  // the note kept showing the old text until something else changed.) Returns whether the editor is behind:
  // the caller then draws the engine's blocks (applyTo).
  const hydrate = useCallback(
    (doc: PMNode): boolean => {
      const now = engine.documentBlocks(documentId);
      const behind = now !== opened.blocks;
      shown.current = new Map(docToBlocks(doc, new Map((behind ? opened.blocks : now).map((b) => [b.id, b]))).map((b) => [b.id, b]));
      if (!behind) engine.markShown(documentId);
      hydrated.current = true;
      return behind;
    },
    [engine, documentId, opened],
  );
  // (Pasted and dropped files go through insertFiles, defined below with the editor it needs.)
  const insertFilesRef = useRef<(files: File[]) => Promise<void>>(async () => undefined);
  // (Draws the engine's blocks in an editor: defined below, used by the editor's own callbacks.)
  const applyToRef = useRef<(ed: TiptapEditor | null) => void>(() => undefined);
  /** The engine's list of blocks last drawn (applyTo). */
  const applied = useRef<readonly WireBlock[] | null>(null);
  const editorProps = useMemo<EditorOptions["editorProps"]>(
    () => ({
      attributes: {
        class: "fb-editor",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label ?? "Document body",
        // Folevi marks misspelt words itself (spellcheck.ts), in every app: the browser's, the Mac's and the
        // phone's own marks are off, or every slip would be underlined twice (or underlined with spell check
        // turned off in Folevi's Settings).
        spellcheck: spellingSupported() ? "false" : "true",
      },
      scrollMargin: DOCK_SCROLL_MARGIN, scrollThreshold: DOCK_SCROLL_THRESHOLD, // the caret scrolls clear of the floating page tools
      // What a paste becomes is decided in paste.ts (code, plain text, Folevi blocks, files, a link, blocks).
      handlePaste: (view, event, slice) => handleEditorPaste(view, event, slice, { editable, insertFiles: (files) => void insertFilesRef.current(files) }),
      handleKeyDown: (view, event) => {
        // Ctrl+Home / Ctrl+End (Windows and Linux) in a synced block's editor: the browser's own move left the
        // nested editor and put the caret at the start of the note around it. Its own start or end instead.
        if (event.ctrlKey && !event.metaKey && !event.altKey && (event.key === "Home" || event.key === "End") && view.dom.parentElement?.closest(`[${SYNCED_BODY_ATTR}]`)) {
          const { doc, selection } = view.state;
          const to = event.key === "End" ? Selection.atEnd(doc) : Selection.atStart(doc);
          const next = event.shiftKey ? TextSelection.between(selection.$anchor, to.$head) : to;
          view.dispatch(view.state.tr.setSelection(next).scrollIntoView());
          event.preventDefault();
          return true;
        }
        if (event.key !== "ArrowUp" || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return false;
        const { selection } = view.state;
        if (!selection.empty || selection.$from.index(0) !== 0 || !view.endOfTextblock("up")) return false;
        if (!onExitTopRef.current?.()) return false;
        event.preventDefault();
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved || !editable) return false;
        const files = [...(event.dataTransfer?.files ?? [])];
        if (!files.length) {
          // Text or a web page dragged in from another app: the same clean-up as pasting it.
          if (view.dragging) return false;
          const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
          if (!at) return false;
          view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at.pos))));
          const blocks = clipboardBlocks(view, event.dataTransfer);
          if (!blocks) return false;
          event.preventDefault();
          // (Blocks copied as blocks in Folevi stay whole blocks, as when pasted.)
          insertPastedBlocks(view, blocks, { whole: Boolean(readBlockClip(event.dataTransfer)) });
          return true;
        }
        event.preventDefault();
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY });
        if (pos) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(pos.pos))));
        void insertFilesRef.current(files);
        return true;
      },
    }),
    [label, editable],
  );

  const editor = useEditor({
    extensions,
    editable,
    // Not during render: code around the editor reads its view, which only exists once it's mounted.
    immediatelyRender: false,
    content,
    editorProps,
    onCreate: ({ editor: ed }) => {
      if (!hydrated.current && hydrate(ed.state.doc)) applyToRef.current(ed);
      // Back in a note that was left a moment ago and has not changed: Cmd+Z still works (historyKeep.ts).
      restoreNoteHistory(`${accountKey}:${documentId}`, ed);
      // A note that starts with an image (or any media) opens with nothing selected: ProseMirror would
      // select that block, and its tools (alt text, size) would show before anyone touched it.
      const plain = unselectedMedia(ed.state);
      if (plain) ed.view.dispatch(ed.state.tr.setSelection(plain).setMeta("addToHistory", false));
    },
    onUpdate: ({ editor: ed, transaction }) => {
      // Only genuine local document changes count (setEditable and meta-only transactions emit updates too).
      // Someone who can only read may still open and close toggles: that's theirs alone, never saved.
      if (!transaction.docChanged || transaction.getMeta("remote") || !ed.isEditable) return;
      // A picture, file or recording that came back (redo, after its block was undone mid-upload) without the
      // file its upload finished with meanwhile: it gets it back. (That change comes through here again and
      // is saved as the person's own.)
      const refile = restoreUploadedFiles(ed.state, documentId);
      if (refile) {
        ed.view.dispatch(refile);
        return;
      }
      // Typed before the editor said it was ready (a new note's first line, typed right after the title's
      // Enter): it opened with the document as it was before this change, and this change is the person's.
      // (If the engine has newer blocks than the editor opened with, they are drawn once this change is in.)
      if (!hydrated.current && hydrate(transaction.before)) queueMicrotask(() => applyToRef.current(ed));
      dirty.current = true;
      editedAt.current = Date.now();
      engine.setEditing(documentId, true);
      if (flushTimer.current) clearTimeout(flushTimer.current);
      // Steady typing keeps pushing the debounce back: still save at least once a second.
      if (!dirtySince.current) dirtySince.current = Date.now();
      const wait = Math.max(0, Math.min(FLUSH_DELAY, dirtySince.current + FLUSH_MAX_WAIT - Date.now()));
      flushTimer.current = setTimeout(() => flushLocal(editorRef.current), wait);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      const $from = ed.state.selection.$from;
      const node = $from.depth >= 1 ? $from.node(1) : ed.state.doc.nodeAt(ed.state.selection.from);
      onFocusBlock?.((node?.attrs.id as string | undefined) ?? null);
    },
    onBlur: () => flushLocal(editorRef.current),
  });

  const editorRef = useRef<TiptapEditor | null>(null);
  editorRef.current = editor;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (editor) onEditorReady?.(editor);
  }, [editor, onEditorReady]);

  // Images, files and recordings pasted from another note get their own file rows here (pastedFiles.ts).
  usePastedFiles(editor, documentId);
  // ⌘C on a flowchart block puts its picture on the clipboard with the images in its shapes.
  useClipboardImageFiles();

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  // Push decoration inputs (presence, comments, conflicts) into the plugin.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.view.dispatch(editor.state.tr.setMeta(decorationsKey, decorations).setMeta("addToHistory", false).setMeta("remote", true));
  }, [editor, decorations]);

  const applyTo = useCallback((ed: TiptapEditor | null) => {
    if (!ed || ed.isDestroyed) return;
    // Never while an input method is composing text (it would break the composition): apply when it ends.
    if (ed.view.composing) {
      ed.view.dom.addEventListener("compositionend", () => setTimeout(() => applyToRef.current(ed), 0), { once: true });
      return;
    }
    flushLocal(ed);
    // The engine hands out the same list while nothing in the note changed: then there is nothing to draw
    // (the page asks after every answer from the server, most of which only confirm a save).
    const blocks = engine.documentBlocks(documentId);
    if (blocks === applied.current) return;
    const tr = remoteTransaction(ed.state, blocks, shown.current);
    if (tr) {
      // The note's content arriving (or changing elsewhere) never selects a media block by itself.
      if (!ed.view.hasFocus() && tr.selection instanceof NodeSelection && !(ed.state.selection instanceof NodeSelection)) {
        const plain = TextSelection.findFrom(tr.doc.resolve(0), 1, true);
        if (plain) tr.setSelection(plain);
      }
      // Bold turned on before the next word stays on: ProseMirror forgets it at any change to the note.
      const { storedMarks, selection } = ed.state;
      if (storedMarks && selection.empty && tr.selection.empty && tr.selection.$from.parent.type === selection.$from.parent.type) tr.setStoredMarks(storedMarks);
      ed.view.dispatch(tr.setMeta("remote", true).setMeta("addToHistory", false));
    }
    showEngine();
    applied.current = blocks;
  }, [engine, documentId, flushLocal, showEngine]);
  applyToRef.current = applyTo;
  // Before the editor has said it is ready there is nothing to apply to: what it opens with is brought up to
  // date when it is (hydrate), and applying here first would count typing not yet seen as already saved.
  const applyFromEngine = useCallback(() => {
    if (hydrated.current) applyTo(editorRef.current);
  }, [applyTo]);
  const flushRef = useRef(flushLocal);
  flushRef.current = flushLocal;
  const applyFromEngineRef = useRef(applyFromEngine);
  applyFromEngineRef.current = applyFromEngine;

  // Engine events: attachment uploads finishing update the node attrs; a change the engine made to this
  // document (a conflict's resolution, a rejected edit, rows from the server) is shown.
  useEffect(() => {
    return engine.subscribe((e) => {
      if (e.type === "remote" && e.documentId === documentId) {
        applyFromEngineRef.current();
        return;
      }
      // Words of this note are about to be refused for good: what's being written is among them. Then they leave the
      // page (the engine's lines are drawn), and undo doesn't know them any more.
      if (e.type === "settle" && e.documentId === documentId) {
        window.dispatchEvent(new CustomEvent(FLUSH_BLOCKS_EVENT));
        flushRef.current(editorRef.current);
        if (editorRef.current && !editorRef.current.isDestroyed && editorRef.current.view.composing) e.busy = true;
        return;
      }
      if (e.type === "refused" && e.documentId === documentId) {
        applyFromEngineRef.current();
        if (editorRef.current && !editorRef.current.isDestroyed) clearNoteHistory(editorRef.current);
        return;
      }
      if (e.type === "upload-complete" && e.documentId === documentId) {
        const ed = editorRef.current;
        if (!ed) return;
        let target: number | null = null;
        ed.state.doc.forEach((n, offset) => {
          if (n.attrs.id === e.blockId) target = offset;
        });
        if (target === null) return;
        const node = ed.state.doc.nodeAt(target)!;
        ed.view.dispatch(
          ed.state.tr
            .setNodeMarkup(target, undefined, { ...node.attrs, fileId: e.fileId, uploadId: null })
            .setMeta("remote", true)
            .setMeta("addToHistory", false),
        );
        // The file's id is the engine's as well: not an edit of the editor's own.
        const before = shown.current.get(e.blockId);
        if (before) shown.current.set(e.blockId, { ...before, props: { ...before.props, fileId: e.fileId } });
      }
    });
  }, [engine, documentId]);

  // Flush on tab hide / unload so nothing typed is lost.
  useEffect(() => {
    const onHide = () => flushLocal(editorRef.current);
    // The iPhone and iPad app leaving the front (bridge.js says so; a web view's visibilitychange may come
    // late there, or never before iOS suspends the app): the note's canvases write what they hold, then the
    // note saves, as when it closes.
    // (Asked to write, not to end the edit: the app is often back a moment later, a notification pulled down
    // or Control Center, and a field being typed in should still have the keyboard.)
    const onAppInactive = () => {
      window.dispatchEvent(new CustomEvent(FLUSH_BLOCKS_EVENT));
      onHide();
    };
    // The page is going away (a tab closed, the Mac app quitting): a field still being typed in inside a block
    // (a caption, a formula) ends its edit first, so its text is the block's before the note saves. That used
    // to depend on the note having a canvas in it, whose own leave rules did it for every block.
    const onPageHide = () => {
      commitOpenField();
      onHide();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("folevi:app-inactive", onAppInactive);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("folevi:app-inactive", onAppInactive);
      // The note is closing: its canvases write what they still hold (their views are already down, so
      // they write by block id), and the last save below takes it along.
      flushBlocks();
      onHide();
      engine.setEditing(documentId, false);
      // The undo history outlives this editor for a while (historyKeep.ts).
      const leaving = editorRef.current;
      try {
        if (leaving && !leaving.isDestroyed) keepNoteHistory(`${accountKey}:${documentId}`, leaving.state);
      } catch {
        // The editor is already gone: the note opens with no history, as it always did.
      }
    };
  }, [flushLocal, engine, documentId, accountKey]);

  const insertFiles = useCallback(
    async (files: File[]) => {
      const ed = editorRef.current;
      if (!ed) return;
      // Files go in order after the caret's block (and anything nested under it); an empty line is replaced.
      const $from = ed.state.selection.$from;
      const startIndex = Math.min($from.index(0), ed.state.doc.childCount - 1);
      const startNode = ed.state.doc.child(startIndex);
      const depth = Number(startNode.attrs.depth ?? 0);
      let afterId = (startNode.attrs.id as string | null) ?? null;
      let replaceId = startNode.type.name === "paragraph" && startNode.content.size === 0 ? afterId : null;
      for (const file of files.slice(0, 10)) {
        const isImage = /^image\/(png|jpe?g|gif|webp)$/i.test(file.type);
        // Over the limit the server would refuse it after the upload: said now, and no block is made for it.
        const max = isImage ? MAX_IMAGE_BYTES : MAX_FILE_BYTES;
        if (file.size > max) {
          const what = isImage ? "Images" : "Files";
          window.dispatchEvent(new CustomEvent("folevi:error", { detail: `“${file.name}” is too large. ${what} can be up to ${Math.round(max / 1024 / 1024)} MB.` }));
          continue;
        }
        const blockId = ulid();
        // A picture's size is known before its address is, so its place in the note is held from the start
        // (nothing below it jumps when it arrives).
        const size = isImage ? await imageFileSize(file).catch(() => null) : null;
        const node = isImage
          ? // No alt from the file's name ("IMG_2041" describes nothing): the person adds a description in the image's tools.
            ed.schema.nodes.image!.create({ id: blockId, depth, alt: "", caption: "", naturalWidth: size?.width ?? null, naturalHeight: size?.height ?? null })
          : ed.schema.nodes.file!.create({ id: blockId, depth, name: file.name, size: file.size, mimeType: file.type || "application/octet-stream" });
        // Register the upload before the block exists so its sync op is held until the upload finishes.
        try {
          await enqueueUpload(accountKey, engine, { documentId, blockId, file, kind: isImage ? "image" : "file" });
        } catch {
          // The device can't keep the file until it's uploaded (no room left): no block is made for it.
          window.dispatchEvent(new CustomEvent("folevi:error", { detail: `“${file.name}” couldn't be added. This device may be out of space.` }));
          continue;
        }
        if (ed.isDestroyed) return;
        const { state } = ed;
        let index = -1;
        state.doc.forEach((n, _o, i) => {
          if (index < 0 && afterId && n.attrs.id === afterId) index = i;
        });
        const tr = state.tr;
        let at: number;
        if (index >= 0 && replaceId === afterId) {
          at = 0;
          for (let i = 0; i < index; i++) at += state.doc.child(i).nodeSize;
          tr.replaceWith(at, at + state.doc.child(index).nodeSize, node);
        } else {
          at = index >= 0 ? subtreeRange(state, index).end : state.doc.content.size;
          tr.insert(at, node);
        }
        replaceId = null;
        afterId = blockId;
        tr.setSelection(NodeSelection.create(tr.doc, at));
        ed.view.dispatch(tr.scrollIntoView());
      }
      window.dispatchEvent(new CustomEvent("folevi:uploads-changed"));
      // (Ten at a time: the rest used to be left out without a word.)
      if (files.length > 10) {
        const left = files.length - 10;
        window.dispatchEvent(new CustomEvent("folevi:error", { detail: `Only the first 10 files were added. ${left} ${left === 1 ? "was" : "were"} left out.` }));
      }
    },
    [accountKey, engine, documentId],
  );
  useEffect(() => {
    insertFilesRef.current = insertFiles;
  }, [insertFiles]);

  // A finished "/Audio recording": stored on the device and uploaded like any attachment.
  const insertAudio = useCallback(
    async (file: File, duration: number) => {
      const ed = editorRef.current;
      if (!ed) return;
      const blockId = ulid();
      // Register the upload before the block exists so its sync op is held until the upload finishes.
      await enqueueUpload(accountKey, engine, { documentId, blockId, file, kind: "audio" });
      const props = { name: file.name, size: file.size, mimeType: file.type, duration: Math.round(duration * 10) / 10 };
      // The note was left while recording (the recorder stores what it has, AudioRecorder.tsx): this editor
      // is gone, so the recording goes at the end of the note, straight into the saved copy.
      if (ed.isDestroyed || !mounted.current) {
        const last = engine
          .documentBlocks(documentId)
          .filter((b) => b.parentId === null)
          .reduce<string | null>((m, b) => (m === null || b.rank > m ? b.rank : m), null);
        engine.upsertBlock(documentId, { id: blockId, type: "audio", parentId: null, rank: rankBetween(last, null), schemaVersion: SCHEMA_VERSION, text: [], props: { fileId: "", ...props } }, ["content", "position"], null);
        window.dispatchEvent(new CustomEvent("folevi:uploads-changed"));
        return;
      }
      // Takes the place of the empty line the "/" was typed on.
      insertBlockAfterCurrent(ed, "audio", { id: blockId, ...props });
      window.dispatchEvent(new CustomEvent("folevi:uploads-changed"));
    },
    [accountKey, engine, documentId],
  );

  useImperativeHandle(
    ref,
    () => ({
      flush: () => flushLocal(editorRef.current),
      applyFromEngine,
      // Read when asked: the editor is made after the first render, and a copy taken then stayed null for good
      // (this handle is only made again when flush or applyFromEngine change, which is never).
      get editor() {
        return editorRef.current;
      },
      // The caret in that block, in view: a block folded away in a toggle or a tab is shown first, and a
      // block without text (an image, a table) is selected (findReplace.ts).
      focusBlock: (blockId: string) => {
        const ed = editorRef.current;
        if (ed && !ed.isDestroyed) focusBlockById(ed, blockId);
      },
    }),
    [flushLocal, applyFromEngine],
  );

  // Block drag & drop (the grip in EditorMenus runs the pointer drag; this applies the move).
  const onDropBlock = useCallback((fromIndex: number, toIndex: number, depth: number, lastIndex = fromIndex, side?: SideDrop) => {
    const ed = editorRef.current;
    if (!ed) return null;
    // Beside another block, or in a row's gap: a new row of columns, or a new column.
    if (side) {
      const made = applySideDrop(ed.state, fromIndex, lastIndex, side);
      if (!made) return null;
      ed.view.dispatch(closeHistory(made.tr).scrollIntoView());
      return { index: made.index, count: made.count };
    }
    const count = lastIndex - fromIndex + subtreeRange(ed.state, lastIndex).count;
    const moved = moveSubtreeTo(ed.state, fromIndex, toIndex, depth, lastIndex);
    if (!moved) return null;
    ed.view.dispatch(closeHistory(moved.tr).scrollIntoView());
    return { index: moved.index, count };
  }, []);

  return (
    <div className="relative" data-fb-root={documentId}>
      <EditorContent editor={editor} />
      {editor ? (
        <EditorMenus
          editor={editor}
          documentId={documentId}
          engine={engine}
          trigger={trigger}
          editable={editable}
          onInsertFiles={insertFiles}
          onInsertAudio={insertAudio}
          onDropBlock={onDropBlock}
          onCommentBlock={onCommentBlock}
        />
      ) : null}
      {editor ? <PageLinkStatusWatcher editor={editor} /> : null}
      {editor ? <EditorSpelling editor={editor} documentId={documentId} editable={editable} /> : null}
    </div>
  );
});

/** The selection a note opens with when ProseMirror's own would select a media block: the first place to type. */
function unselectedMedia(state: EditorState): Selection | null {
  if (!(state.selection instanceof NodeSelection)) return null;
  return TextSelection.findFrom(state.doc.resolve(0), 1, true);
}
