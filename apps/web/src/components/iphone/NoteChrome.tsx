"use client";

import { useEffect, type ReactNode } from "react";
import { ChevronRight, FileText, Share } from "lucide-react";
import { AppLink, useAppRouter } from "@/lib/app/router";
import { useBackendMode } from "@/lib/mode";
import { NoteSyncButton } from "@/components/iphone/SyncStatusTouch";
import type { MenuEntry } from "@/components/ui/Menu";
import { FolderGlyph } from "@/components/ui/FolderGlyph";
import { GlassPill, PillButton } from "./Glass";
import { MoreMenu } from "./RootBar";
import { Sheet } from "./Sheet";
import { feel, letKeyboardGo } from "@/lib/native/ui";
import type { InspectorTab } from "@/components/doc/Inspector";

/** Top right of a note: Share and the note's "…" menu (the same actions as on the web). */
export function NoteTrailing({ onShare, shared, actions }: { onShare?: () => void; shared: boolean; actions: MenuEntry[] }) {
  return (
    <>
      {/* While writing (editor-phone.css, [data-iphone-writing]): Done puts the keyboard away. */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          feel("toggle");
          // (The page is laid out at its full height under the keyboard first, so nothing shows blank as it goes.)
          const active = document.activeElement;
          if (active instanceof HTMLElement && active !== document.body) letKeyboardGo(active);
        }}
        className="iphone-done ui-liquid ui-glass-press h-11 items-center rounded-capsule px-4 text-headline font-semibold leading-[22px] text-heading outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        Done
      </button>
      <NoteActions onShare={onShare} shared={shared} actions={actions} />
    </>
  );
}

function NoteActions({ onShare, shared, actions }: { onShare?: () => void; shared: boolean; actions: MenuEntry[] }) {
  const { route } = useAppRouter();
  const noteId = route.name === "doc" ? route.id : null;
  const synced = useBackendMode() === "account";
  return (
    <GlassPill label="Note actions" className="iphone-note-actions">
      {/* Only while this note has changes on this device (components/iphone/SyncStatusTouch.tsx). */}
      {noteId && synced ? <NoteSyncButton documentId={noteId} /> : null}
      {onShare ? (
        <PillButton label={shared ? "Shared: sharing settings" : "Share"} onClick={onShare}>
          <Share size={20} strokeWidth={1.9} aria-hidden className="-mt-0.5" />
          {shared ? <span aria-hidden className="absolute right-2 top-2 h-2 w-2 rounded-capsule bg-heading" /> : null}
        </PillButton>
      ) : null}
      {actions.length ? <MoreMenu items={actions} label="Document actions" /> : null}
    </GlassPill>
  );
}

/** Top right of a note the server doesn't have yet (made offline): only its sync status. */
export function NoteSyncTrailing() {
  return <NoteActions shared={false} actions={[]} />;
}

/** The note's place, in the middle of the bar until the title takes over: its parent page, else its folder (or Drafts). */
export function NotePlaceChip({ parent, folder }: { parent?: { id: string; title: string } | null; folder?: { id: string; name: string; color: string | null } | null }) {
  const href = parent ? `/d/${parent.id}` : folder ? `/folders/${folder.id}` : "/drafts";
  const label = parent ? parent.title || "Untitled" : folder ? folder.name : "Drafts";
  return (
    // The link is 44 pt tall to tap (HIG); the glass capsule inside it stays 32 pt.
    <AppLink href={href} aria-label={`In ${label}`} className="group flex h-11 max-w-full items-center rounded-capsule outline-none">
      <span className="ui-liquid flex h-8 max-w-full items-center gap-1.5 rounded-capsule pl-2.5 pr-2 text-footnote font-medium text-heading group-active:scale-[0.97] group-focus-visible:ring-2 group-focus-visible:ring-focus">
        {parent ? <FileText size={14} aria-hidden className="flex-none text-muted" /> : <FolderGlyph color={folder?.color ?? null} size={15} />}
        <span className="min-w-0 truncate">{label}</span>
        <ChevronRight size={13} strokeWidth={2.4} aria-hidden className="flex-none text-faint" />
      </span>
    </AppLink>
  );
}

const TITLES: Record<InspectorTab, string> = { ai: "Foli AI", insert: "Insert", format: "Format", style: "Style", info: "Info", comments: "Comments", related: "Related" };

/**
 * A note's tools in the iPhone app (Foli AI, Insert, Format, Style, Comments, Info): one sheet, its size
 * suited to the tool (Insert is as tall as what it holds; the others open at half height, the note in sight
 * above them, and can be pulled up to fill the screen).
 */
export function ToolSheet({ open, tab, onClose, children }: { open: boolean; tab: InspectorTab; onClose: () => void; children: ReactNode }) {
  // Format: the line it changes stays in sight above the sheet.
  useEffect(() => {
    if (!open || tab !== "format") return;
    let watch: ResizeObserver | undefined;
    let roomy: HTMLElement | null = null;
    let frame = 0;
    const reveal = () => {
      const range = window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0) : null;
      const from = range?.startContainer instanceof Element ? range.startContainer : range?.startContainer.parentElement;
      const scroller = from?.closest(".fb-editor") ? from.closest<HTMLElement>("[data-iphone-scroll]") : null;
      const sheet = document.querySelector<HTMLElement>("dialog[open] [data-iphone-sheet]");
      if (!from || !range || !scroller) return;
      // (Not drawn yet: next frame.)
      if (!sheet) return void (frame = requestAnimationFrame(reveal));
      const line = range.getClientRects().length ? range.getBoundingClientRect() : from.getBoundingClientRect();
      const hidden = line.bottom + 16 - (window.innerHeight - sheet.offsetHeight);
      if (hidden > 0) {
        // By the note's end there's nothing left to scroll: room under it while the sheet is open.
        const left = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
        if (hidden > left) {
          roomy = scroller;
          scroller.style.paddingBottom = `${(parseFloat(getComputedStyle(scroller).paddingBottom) || 0) + hidden - left}px`;
        }
        scroller.scrollBy({ top: hidden });
      }
      // The keyboard goes as the sheet comes, and the note is laid out again without it: once more then.
      if (!watch && typeof ResizeObserver !== "undefined") {
        watch = new ResizeObserver(reveal);
        // (Its outer size: the room added above changes the inner one.)
        watch.observe(scroller, { box: "border-box" });
      }
    };
    frame = requestAnimationFrame(reveal);
    const settled = window.setTimeout(() => watch?.disconnect(), 1200);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settled);
      watch?.disconnect();
      if (roomy) roomy.style.paddingBottom = "";
    };
  }, [open, tab]);
  return (
    <Sheet open={open} onClose={onClose} title={TITLES[tab]} size={tab === "ai" || tab === "comments" || tab === "style" || tab === "format" ? "medium" : "fit"} bodyClassName="flex flex-col" bodyPad={false}>
      {/* (The tool's own panel scrolls, behind the home indicator: Inspector keeps the room for it.) */}
      <div id="document-inspector" className="flex min-h-0 flex-1 flex-col [&>div]:min-h-0 [&>div]:flex-1">
        {children}
      </div>
    </Sheet>
  );
}
