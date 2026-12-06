import Link from "next/link";
import { APP_STORE_URL } from "../../site";
import { Fig, Keys, MenuBarNoteMock, PhoneWidgetsMock, SettingsCard, ShareSheetMock, Toast } from "../figures";
import { Table } from "../prose";
import { HELP_REWRITE, type DocArticle } from "../types";

/*
 * Mac (native-kit FoleviMenuBarNote, mac/Folevi/Chrome/MenuModel.swift, SettingsDataSection.swift, Intents.swift) and
 * iPhone and iPad (ios/App/Widgets/FoleviWidgets.swift, ShareExtension, FoleviShortcuts.swift, PushNotifications.swift).
 */

const macShortcuts: Array<[string, string]> = [
  ["New note", "⌘N"],
  ["New note from template", "⌥⇧⌘N"],
  ["New folder", "⌃⌘N"],
  ["New window", "⇧⌘N"],
  ["New tab, close tab", "⌘T, ⌘W"],
  ["Reopen closed tab", "⇧⌘T"],
  ["Show all tabs", "⇧⌘\\"],
  ["Go to tab 1 to 9", "⌘1 to ⌘9"],
  ["Open quickly (search and commands)", "⌘K"],
  ["Search all notes", "⇧⌘F"],
  ["Quick Add task", "⇧⌘A"],
  ["Menu bar note, from any app", "⌥Space"],
  ["Calendar", "⌥⌘C"],
  ["Today’s tasks", "⌥⌘T"],
  ["Show or hide the sidebar", "⌘\\"],
  ["Focus mode", "⌥⌘\\"],
  ["Move to…", "⇧⌘M"],
  ["Copy link", "⌃⌘C"],
  ["Export", "⇧⌘E"],
  ["Ask Foli AI", "⌘J"],
  ["Keyboard shortcuts", "⌘/"],
];

const editorShortcuts: Array<[string, string]> = [
  ["Insert a block", "/"],
  ["Link to a note", "[["],
  ["Heading 1, 2, 3", "⌥⌘1, ⌥⌘2, ⌥⌘3"],
  ["Bulleted list, numbered list", "⇧⌘8, ⇧⌘7"],
  ["Checklist", "⇧⌘9"],
  ["Check off a task", "⌘Return"],
  ["Move block up or down", "⌥⇧↑, ⌥⇧↓"],
  ["Duplicate block", "⌘D"],
  ["Bold, italic, underline", "⌘B, ⌘I, ⌘U"],
  ["Strikethrough, inline code, highlight", "⇧⌘X, ⌘E, ⇧⌘H"],
];

export const appsArticles: DocArticle[] = [
  {
    slug: "mac-menu-bar-note",
    section: "apps",
    title: "Write from any app with the Mac menu bar note",
    nav: "Menu bar note",
    description: "Press ⌥Space in any Mac app to write a quick note under the menu bar, add a screenshot, pin it on top and save it to Drafts. Change the shortcut in Settings.",
    keywords: ["menu bar", "quick note", "option space", "alt space", "global shortcut", "screenshot", "scratchpad", "mac"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    body: () => (
      <>
        <ol>
          <li>In any app, press <code>⌥Space</code>, or choose <strong>Menu Bar Note</strong> from the Folevi icon in the menu bar.</li>
          <li>Type your note. Choose <strong>Saves to</strong> to pick a folder; it starts in Drafts.</li>
          <li>Press <code>⌘Return</code> to save, or <code>⇧⌘Return</code> to add it as a task.</li>
        </ol>
        <Fig caption="The menu bar note, open under the Folevi icon.">
          <MenuBarNoteMock />
        </Fig>
        <ul>
          <li>The camera takes a screenshot for the note (<code>⇧⌘5</code>). The first time, allow Folevi under Screen Recording in System Settings.</li>
          <li><strong>Pin on top</strong> (<code>⇧⌘P</code>) keeps it open. <strong>Open as a window</strong> (<code>⌥⌘D</code>) turns it into a window.</li>
          <li>After saving, choose <strong>Undo</strong> in the message to put your words back.</li>
        </ul>
        <h2 id="shortcut">Change or turn off the shortcut</h2>
        <ol>
          <li>Open Settings → Desktop app.</li>
          <li>In <strong>Menu bar note</strong>, click <strong>Shortcut</strong> and press the keys you want, or choose <strong>Turn off</strong>.</li>
        </ol>
        <Fig caption="Settings → Desktop app.">
          <SettingsCard
            path="Settings → Desktop app"
            title="Menu bar note"
            description="Write a note from any app: it opens under the menu bar icon and is saved to Drafts, or the folder you pick."
            rows={[{ label: "Shortcut", control: <Keys keys={["⌥", "Space"]} /> }]}
          />
        </Fig>
      </>
    ),
  },
  {
    slug: "keyboard-shortcuts",
    section: "apps",
    title: "Keyboard shortcuts for Folevi on Mac",
    nav: "Keyboard shortcuts",
    description: "Every Folevi keyboard shortcut for the Mac app and the web: new notes, tabs and windows, ⌘K search, headings, checklists, moving blocks and text formatting.",
    keywords: ["shortcuts", "hotkeys", "keyboard", "keys", "cmd", "command"],
    legacyAnchor: "shortcuts",
    published: "2026-09-25",
    updated: HELP_REWRITE,
    body: () => (
      <>
        <p>
          Press <code>⌘/</code> in the Mac app to see them there. On the web, keys your browser keeps for itself go to the browser: use <code>⌘⌥N</code> for a new note.
        </p>
        <h2 id="app">Notes, tabs and windows (Mac)</h2>
        <Table label="Mac app shortcuts" head={["Action", "Shortcut"]} rows={macShortcuts} />
        <h2 id="editor">In a note</h2>
        <Table label="Editor shortcuts" head={["Action", "Shortcut"]} rows={editorShortcuts} />
      </>
    ),
  },
  {
    slug: "import-from-apple-notes",
    section: "apps",
    title: "Import your notes from Apple Notes",
    nav: "Import Apple Notes",
    description: "Move every Apple Notes note into Folevi on your Mac, with folders, tags, attachments and original dates. Run it again later and Folevi adds only what changed.",
    keywords: ["apple notes", "import", "migrate", "switch", "notes app", "mac"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    faq: [
      { q: "Does Folevi import locked Apple Notes?", a: "No. Notes locked with a password stay in Apple Notes until you remove their lock." },
      { q: "Can I import from Apple Notes again without duplicates?", a: "Yes. Folevi updates notes that changed in Apple Notes, keeps your edits, and skips notes that are already up to date." },
    ],
    body: () => (
      <>
        <p>Apple Notes import is in the Mac app.</p>
        <ol>
          <li>Open Settings → Import & export.</li>
          <li>Choose <strong>Import from Apple Notes…</strong>.</li>
          <li>When macOS asks, allow Folevi to read Notes. It only reads.</li>
          <li>Wait while Folevi makes the folders and reads the notes.</li>
        </ol>
        <Fig caption="The import, partway through.">
          <Toast>Reading notes from Apple Notes…</Toast>
        </Fig>
        <p>Every note comes with its folders (empty ones too), tags, images, attachments and original dates. Notes locked with a password stay in Notes until you remove the lock.</p>
        <h2 id="again">Import again</h2>
        <p>Run it again any time. Notes that changed in Apple Notes are updated, your edits in Folevi are kept, and unchanged notes are left alone.</p>
        <h2 id="denied">If Folevi isn’t allowed</h2>
        <p>Open System Settings, then Privacy & Security, then Automation, and turn on Notes under Folevi. Then try again.</p>
      </>
    ),
  },
  {
    slug: "iphone-and-ipad",
    section: "apps",
    title: "Folevi on iPhone and iPad: widgets, sharing and Siri",
    nav: "iPhone and iPad",
    description: "Add Folevi widgets to your Home and Lock Screen, save links and files with Save to Folevi from the share sheet, and add tasks with Siri and Shortcuts.",
    keywords: ["iphone", "ipad", "ios", "widget", "lock screen", "control center", "share sheet", "share extension", "siri", "shortcuts", "scan", "notifications"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    body: () => (
      <>
        <p>
          Get the free app on the <a href={APP_STORE_URL}>App Store</a>.
        </p>
        <h2 id="widgets">Widgets</h2>
        <ol>
          <li>Touch and hold the Home Screen and tap Edit, then Add Widget.</li>
          <li>Search for Folevi and pick <strong>Today</strong>, <strong>Recent notes</strong> or <strong>Quick add</strong>.</li>
        </ol>
        <Fig caption="The Today, Quick add and Recent notes widgets.">
          <PhoneWidgetsMock />
        </Fig>
        <p>
          The Lock Screen widget shows how many tasks are due today. In Control Center, add <strong>Quick add task</strong>.
        </p>
        <h2 id="share">Save to Folevi</h2>
        <ol>
          <li>In Safari or any app, tap Share and choose Folevi.</li>
          <li>Change the <strong>Title</strong> if you like, and pick where it goes under <strong>Save to</strong>.</li>
          <li>Tap <strong>Save</strong>.</li>
        </ol>
        <Fig caption="The share sheet card.">
          <ShareSheetMock />
        </Fig>
        <p>It takes links, text, images and PDFs up to 20 MB.</p>
        <h2 id="siri">Siri and Shortcuts</h2>
        <p>
          Say “Add a task in Folevi”, “New note in Folevi”, “Show today in Folevi” or “Open a note in Folevi”. The same actions are in the Shortcuts app.
        </p>
        <h2 id="more">More</h2>
        <ul>
          <li>In a note, choose <strong>Scan document</strong> to scan paper with the camera.</li>
          <li>Reminder notifications have <strong>Done</strong> and <strong>Snooze 1 hour</strong>.</li>
          <li>The Mac app has the same actions in Shortcuts, and a Services item, New Folevi Note with Selection. See <Link href="/mac">the Mac app</Link>.</li>
        </ul>
      </>
    ),
  },
];
