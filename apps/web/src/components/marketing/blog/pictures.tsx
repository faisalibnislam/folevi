import type { ReactElement, ReactNode } from "react";
import { Camera, FolderUp, NotebookText, Pin, Settings, StickyNote, Upload } from "lucide-react";
import { AiIcon } from "@/components/ai/AiIcon";
import { MONTHLY_CREDITS } from "@/lib/plans";
import type { FeatureVisual as VisualKey } from "../content/features";
import { FeatureCover } from "../features/FeatureCover";
import { coverPicture } from "../features/FeatureVisual";
import { Btn, Field, Keys, MenuMock, Panel, PlaceSheet, SettingsCard, Switch, TerminalMock, type PlaceId } from "../help/figures";
import { StatusPill } from "../mini";
import { artById, artThumb } from "../product/Replica";
import { cx } from "../ui";
import { Play } from "./Play";
import "./blog.css";

/*
 * The blog's pictures of the app. Most are the site's existing drawings (the feature pages' pictures, the Help
 * Center's figures, the demos); the few drawn here copy the app's own labels (named in a comment beside each).
 * In a post, a picture sits on a stage lit by a note theme and animates gently once it is on screen (blog.css);
 * on the blog index and at the top of a post the same kind of picture is a still cover (FeatureCover).
 */

/** What a post shows on its card and at its top: a drawn piece of the app on a theme's stage. */
export type BlogThumbnail = {
  /** A cover art id, e.g. "art-13", that lights the stage. */
  art: string;
  /** The width the picture is drawn at before it is scaled into its frame. */
  width: number;
  picture: () => ReactNode;
};

export const thumb = (art: string, width: number, picture: () => ReactNode): BlogThumbnail => ({ art, width, picture });

/** The still cover for a post: its thumbnail scaled into a frame (16:9 unless `className` says otherwise). */
export function ThumbCover({ thumbnail, className = "aspect-[16/9]" }: { thumbnail: BlogThumbnail; className?: string }) {
  const node = (
    <div className="mk-stage blog-stage p-7" style={{ ["--stage-art" as string]: artThumb(artById(thumbnail.art)) }}>
      {thumbnail.picture()}
    </div>
  );
  return <FeatureCover picture={{ width: thumbnail.width, node }} className={className} contain />;
}

export type Motion = "rise" | "list" | "pick" | "settings" | "lines" | "type";

/**
 * A picture inside a post. `label` names what it shows for assistive tech when the picture doesn't carry its own
 * (the Help Center's figures are drawn hidden); pictures that do (the feature pages' pictures, the demos) leave it out.
 */
export function Shot({ art, motion = "rise", label, caption, children }: { art: string; motion?: Motion; label?: string; caption?: string; children: ReactNode }) {
  return (
    <figure className="blog-shot">
      <Play
        motion={motion}
        className="mk-stage blog-stage px-4 py-9 sm:px-6 sm:py-10"
        style={{ ["--stage-art" as string]: artThumb(artById(art)) }}
        role={label ? "img" : undefined}
        label={label}
      >
        {children}
      </Play>
      {caption ? <figcaption className="mk-text-caption">{caption}</figcaption> : null}
    </figure>
  );
}

/** A feature page's picture, without the stage coverPicture puts it on. */
export function FeaturePiece({ visual, art }: { visual: VisualKey; art: string }) {
  const stage = coverPicture(visual, art).node as ReactElement<{ children: ReactNode }>;
  return <>{stage.props.children}</>;
}

/* Drawn here ----------------------------------------------------------------------------------------------------------- */

/**
 * The Mac's menu bar note with a line being typed (the Help Center's MenuBarNoteMock, with its labels: Saves to,
 * Personal › Drafts, ⌘Return saves, Save).
 */
export function QuickNotePicture({ text = "Ask Sam about the venue" }: { text?: string }) {
  return (
    <div className="grid w-[320px] gap-1.5">
      <div className="flex items-center justify-end gap-3 rounded-small help-sunken px-3 py-1 mk-ui-12 text-muted">
        <span className="grid size-5 place-items-center rounded-tiny bg-(--color-heading) text-(--color-surface)">
          <StickyNote size={12} strokeWidth={1.25} aria-hidden />
        </span>
        <span>Wed 9:41</span>
      </div>
      <div className="help-panel p-3 mk-ui-13">
        <div className="flex items-center gap-2 text-muted">
          <span className="mk-ui-12">Saves to</span>
          <span className="rounded-tiny help-sunken px-1.5 mk-ui-12 text-(--color-heading)">Personal › Drafts</span>
          <span className="ml-auto flex gap-2">
            <Camera size={14} strokeWidth={1.25} aria-hidden />
            <Pin size={14} strokeWidth={1.25} aria-hidden />
          </span>
        </div>
        <p className="mt-3 text-(--color-heading)">
          <span className="blog-typed">{text}</span>
          <span className="blog-caret" />
        </p>
        <div className="mt-6 flex items-center justify-between">
          <span className="mk-ui-11 text-muted">⌘Return saves</span>
          <Btn primary>Save</Btn>
        </div>
      </div>
    </div>
  );
}

/**
 * Settings → Import & export, importing: the app's buttons (components/views/settings/DataSection.tsx: Choose
 * files…, Import a folder…, Import from Apple Notes… on the Mac), its summary line and the results as they arrive.
 */
export function ImportPicture({ appleNotes = true }: { appleNotes?: boolean }) {
  const results = [
    { name: "Trip plan", line: "Imported without changes." },
    { name: "Book club", line: "3 images uploaded" },
    { name: "Recipes", line: "Imported without changes." },
  ];
  return (
    <Panel width={380}>
      <div className="flex items-center gap-1 border-b help-hair px-3.5 py-2 mk-ui-11 text-muted">
        <Settings size={12} strokeWidth={1.25} aria-hidden /> Settings → Import &amp; export
      </div>
      <div className="p-3.5">
        <p className="font-semibold text-(--color-heading)">Import into Personal</p>
        <p className="mt-0.5 mk-ui-12 text-muted">Markdown and text files, a folder or a ZIP, a Notion export, an Evernote export (.enex), Word documents (.docx), HTML and CSV files.</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Btn>
            <Upload size={12} strokeWidth={1.25} aria-hidden /> Choose files…
          </Btn>
          <Btn>
            <FolderUp size={12} strokeWidth={1.25} aria-hidden /> Import a folder…
          </Btn>
          {appleNotes ? (
            <Btn>
              <NotebookText size={12} strokeWidth={1.25} aria-hidden /> Import from Apple Notes…
            </Btn>
          ) : null}
        </div>
        <p className="mt-2 mk-ui-12 text-muted">Imported 3 pages</p>
        <div className="mt-2 grid gap-1.5">
          {results.map((r) => (
            <p key={r.name} className="blog-later rounded-small help-sunken px-2.5 py-2">
              <span className="block font-medium text-(--color-heading)">{r.name}</span>
              <span className="block mk-ui-11 text-muted">{r.line}</span>
            </p>
          ))}
        </div>
      </div>
    </Panel>
  );
}

/**
 * Settings → Plan & billing, the AI credits tile (BillingSection.tsx CreditLines: "N AI credits left", the
 * Monthly AI credits left meter, "N of M monthly credits left. Resets on …"), on Pro's monthly credits.
 */
export function AiCreditsPicture() {
  const allowance = MONTHLY_CREDITS.pro;
  const left = Math.round(allowance * 0.72);
  return (
    <Panel width={340}>
      <div className="flex items-center gap-1 border-b help-hair px-3.5 py-2 mk-ui-11 text-muted">
        <Settings size={12} strokeWidth={1.25} aria-hidden /> Settings → Plan &amp; billing
      </div>
      <div className="p-3.5">
        <div className="rounded-control help-sunken p-3.5">
          <p className="flex items-center gap-2 font-semibold text-(--color-heading)">
            <AiIcon size={15} aria-hidden /> AI credits
          </p>
          <p className="mt-1 text-muted">{left.toLocaleString("en-US")} AI credits left</p>
          <div className="mt-2.5 h-2 overflow-hidden rounded-tiny bg-(--color-line)">
            <div className="blog-meter h-full rounded-tiny bg-(--color-heading)" style={{ width: `${(left / allowance) * 100}%` }} />
          </div>
          <p className="mt-2 mk-ui-12 text-faint">
            {left.toLocaleString("en-US")} of {allowance.toLocaleString("en-US")} monthly credits left. Resets on January 1.
          </p>
        </div>
      </div>
    </Panel>
  );
}

/* Built from the Help Center's figures ------------------------------------------------------------------------------ */

/** "Where should your notes live?", then the library setup (the apps' first questions, as in the Help Center). */
export function WhereNotesLive({ selected = "icloud" }: { selected?: PlaceId }) {
  return (
    <>
      <div className="help-panel w-[260px] p-4 mk-ui-13">
        <p className="text-center font-semibold text-(--color-heading)">Where should your notes live?</p>
        <div className="mt-3 grid gap-1.5">
          <div className="rounded-small help-sunken px-3 py-2">
            <p className="font-medium text-(--color-heading)">Sign in to Folevi</p>
            <p className="mk-ui-11 text-muted">Sync and share your notes.</p>
          </div>
          <div className="help-chosen rounded-small px-3 py-2">
            <p className="font-medium text-(--color-heading)">Keep notes on my devices</p>
            <p className="mk-ui-11 text-muted">Free forever. No account.</p>
          </div>
        </div>
      </div>
      <PlaceSheet selected={selected} />
    </>
  );
}

export function LibraryShot({ place }: { place: PlaceId }) {
  return <PlaceSheet selected={place} />;
}

export function DesktopShortcutCard() {
  return (
    <SettingsCard
      path="Settings → Desktop app"
      title="Menu bar note"
      description="Write a note from any app: it opens under the menu bar icon and is saved to Drafts, or the folder you pick."
      rows={[{ label: "Shortcut", control: <Keys keys={["⌥", "Space"]} /> }]}
    />
  );
}

export function CrashReportsCard({ on = false }: { on?: boolean }) {
  return (
    <SettingsCard
      path="Settings → Privacy"
      title="Crash reports"
      rows={[{ label: "Send crash reports", hint: "Helps us find and fix bugs. Never includes your notes.", control: <Switch on={on} /> }]}
    />
  );
}

export function PrivacyLevelsCard() {
  return (
    <SettingsCard
      path="Settings → Privacy"
      title="How private your notes are"
      rows={[
        { label: "Standard", control: <span className="size-3 rounded-container border border-(--color-line-strong)" /> },
        { label: "Encrypted, with the features you pick", control: <span className="size-3 rounded-container border border-(--color-line-strong)" /> },
        { label: "Fully encrypted", control: <span className="size-3 rounded-container bg-(--color-heading)" /> },
      ]}
    />
  );
}

export function PassphraseCard() {
  return (
    <SettingsCard
      title="Encrypt with a passphrase"
      description="Optional. No one can read the synced copy without it."
      rows={[
        { label: "", control: <div className="grid w-full gap-2"><Field label="Passphrase" value="••••••••••••" /><Field label="Type it again" value="••••••••••••" /></div> },
        { label: "I understand Folevi can’t recover a lost passphrase", control: <Switch on /> },
      ]}
    />
  );
}

export function OwnKeyCard() {
  return (
    <SettingsCard
      path="Settings → Foli AI"
      title="Your own AI key"
      rows={[
        { label: "Use my own key", control: <Switch on /> },
        { label: "Provider", control: <Btn>Anthropic</Btn> },
        { label: "Key", control: <span className="help-field mk-ui-12 w-[150px] text-muted">Paste your Anthropic key</span> },
        { label: "", control: <span className="flex w-full justify-end gap-1.5"><Btn>Test key</Btn><Btn primary>Save</Btn></span> },
      ]}
    />
  );
}

/** Settings → Foli AI in the apps (LocalAiSection.tsx: the Model section, Apple Intelligence On, Let Folevi pick). */
export function OnDeviceModelCard() {
  return (
    <SettingsCard
      path="Settings → Foli AI"
      title="Model"
      description="Which model answers. Folevi picks Apple Intelligence when it's on, and otherwise the first key you added."
      rows={[
        { label: "Apple Intelligence", control: <span className="text-muted">On</span> },
        { label: "Provider", control: <Btn>Let Folevi pick</Btn> },
      ]}
    />
  );
}

/** The Foli AI card in Settings (AccountSection.tsx AiSettingCard), with its switch. */
export function FoliAiCard({ on = false }: { on?: boolean }) {
  return (
    <SettingsCard
      title="Foli AI"
      description="Foli AI answers from your notes, helps you write and sums notes up, powered by Google. When you use it, your request and the notes it needs are sent to Google; nothing is sent while it's off, and Foli AI's buttons are hidden."
      rows={[{ label: "Foli AI", control: <Switch on={on} /> }]}
    />
  );
}

export function StatusTrio() {
  return (
    <div className={cx("help-panel grid justify-items-start gap-2 p-4")}>
      <StatusPill status="Saved" />
      <StatusPill status="Offline" detail="3 changes waiting" />
      <StatusPill status="Conflict" />
    </div>
  );
}

export function PackageCenterMenu() {
  return <MenuMock title="Package Center" items={[{ label: "Manual Install", on: true }, { label: "Settings" }, "-", { label: "Folevi Server" }]} />;
}

export function InstallTerminal() {
  return (
    <TerminalMock
      lines={[
        { cmd: "sudo apt install ./folevi-server_1.0.0-1_amd64.deb" },
        { out: "Folevi Server is installed." },
        { out: "Open this address in a browser to set it up:" },
        { out: "  http://192.168.1.20:8460/…" },
      ]}
    />
  );
}
