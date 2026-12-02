import Link from "next/link";
import { CalendarDays, FileText, Presentation, Table2 } from "lucide-react";
import { APP_STORE_URL, IOS_REQUIREMENT, MAC_REQUIREMENT, SIGN_UP_URL, WEB_APP_URL } from "../../site";
import { SyncMark } from "../../SyncMarks";
import { BoardMock, Btn, Fig, MenuMock, PanesMock, PlaceSheet, SettingsCard, SidebarMock, Switch, TabsMock, TaskList } from "../figures";
import { HelpLink, Table } from "../prose";
import { HELP_REWRITE, type DocArticle } from "../types";

/* Get started, Writing and blocks, Organize, Databases and tasks. */

const blocks: Array<[string, string]> = [
  ["Text, headings, quote, divider", "Paragraphs, three heading sizes, a set-apart passage and a line."],
  ["Lists, checklist, toggle", "Nested lists, to-dos that become tasks, and lines that fold away."],
  ["Callout", "A tinted note with an icon: note, info, success, warning or danger."],
  ["Code and Mermaid", "Code with a language label. Mermaid code draws a diagram."],
  ["Simple table, Database", "Plain rows and columns, or rows that are pages with properties and views."],
  ["Image, file, audio", "Upload or drag in files. Record audio up to three hours."],
  ["Bookmark and embed", "A link card, or a YouTube, Vimeo, Loom, Figma or Google Maps embed."],
  ["Flowchart, whiteboard, chart", "Shapes and connectors, a sketch canvas, and a chart from your data."],
  ["TeX formula", "A math formula written in TeX."],
];

export const basicsArticles: DocArticle[] = [
  {
    slug: "getting-started",
    section: "start",
    title: "Get started with Folevi",
    nav: "Get started",
    description: "Start with Folevi in a few minutes: pick the free apps or an account, write your first note, use the / menu for blocks, link notes with [[ and search with ⌘K.",
    keywords: ["first note", "new note", "begin", "setup", "onboarding", "account"],
    legacyAnchor: "getting-started",
    published: "2026-09-25",
    updated: HELP_REWRITE,
    body: () => (
      <>
        <p>Folevi is a digital workspace for notes, tasks, databases and a calendar. It runs on the web, on the Mac and on iPhone and iPad.</p>
        <ol>
          <li>
            Get the <Link href="/mac">Mac app</Link> or the <a href={APP_STORE_URL}>iPhone and iPad app</a>, or <a href={WEB_APP_URL}>open the web app</a>.
          </li>
          <li>
            In an app, choose <strong>Keep notes on my devices</strong> to start with no account, or <strong>Sign in to Folevi</strong>. On the web, <a href={SIGN_UP_URL}>create an account</a>.
          </li>
          <li>
            Choose <strong>New note</strong> and type. Type <code>/</code> at the start of a line for headings, checklists, tables and other blocks.
          </li>
          <li>
            Type <code>[[</code> to link to another note. Press <code>⌘K</code> to search or jump anywhere.
          </li>
        </ol>
        <Fig caption="The first question every app asks, and the places a free library can live.">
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
          <PlaceSheet selected="icloud" />
        </Fig>
        <h2 id="next">Where to go next</h2>
        <ul>
          <li>
            <HelpLink slug="apps-and-local-notes">The free apps and an account compared</HelpLink>
          </li>
          <li>
            <HelpLink slug="blocks-and-slash-commands">Blocks and the / menu</HelpLink>
          </li>
          <li>
            <HelpLink slug="tasks-and-calendar">Tasks and the Calendar</HelpLink>
          </li>
          <li>
            <Link href="/template-gallery">The template gallery</Link>
          </li>
        </ul>
      </>
    ),
  },
  {
    // ModeChoice.tsx, LibrarySetup.tsx and WebGates.swift (the places); OwnKeyCard/LocalAiSection (Foli AI).
    slug: "apps-and-local-notes",
    section: "start",
    title: "Free apps or a Folevi account: which to choose",
    nav: "Free apps or an account",
    description: "The Folevi apps for Mac, iPhone and iPad are free and sync through your own iCloud Drive, Dropbox or Google Drive. Here is what needs a Folevi account instead.",
    keywords: ["no account", "free", "local", "offline", "library", "icloud", "dropbox", "google drive", "price"],
    published: "2026-11-06",
    updated: HELP_REWRITE,
    faq: [
      { q: "Are the Folevi apps free?", a: "Yes. The Mac, iPhone and iPad apps are free with every feature, and need no account when you keep your notes on your devices." },
      { q: "Can I use the web app without an account?", a: "No. The web app needs an account: Folevi Cloud, which has a free plan, or your own Folevi Server." },
      { q: "Can I move from a free library to an account later?", a: "Yes. Sign in from the app and upload your library. Your notes then sync through Folevi." },
    ],
    body: () => (
      <>
        <p>
          The Mac, iPhone and iPad apps are free with every feature. Choose <strong>Keep notes on my devices</strong> and your notes live as files in a place you pick, with no account.
        </p>
        <Fig caption="The marks of the clouds a free library can sync through.">
          <div className="help-panel flex items-center gap-5 px-5 py-4 mk-ui-13">
            <span className="flex items-center gap-2"><SyncMark name="icloud" size={22} /> iCloud Drive</span>
            <span className="flex items-center gap-2"><SyncMark name="dropbox" size={22} /> Dropbox</span>
            <span className="flex items-center gap-2"><SyncMark name="gdrive" size={22} /> Google Drive</span>
          </div>
        </Fig>
        <h2 id="apps">The apps</h2>
        <Table
          label="Folevi apps"
          head={["App", "Where to get it"]}
          rows={[
            ["Mac", <>Free from <Link href="/mac">folevi.com/mac</Link>. {MAC_REQUIREMENT}.</>],
            ["iPhone and iPad", <>Free on the <a href={APP_STORE_URL}>App Store</a>. {IOS_REQUIREMENT}.</>],
            ["Web", <><a href={WEB_APP_URL}>app.folevi.com</a> in any modern browser.</>],
            ["Android, Windows, Linux", "Coming soon."],
          ]}
        />
        <h2 id="places">Where a free library can live</h2>
        <ul>
          <li><HelpLink slug="sync-with-icloud-drive">iCloud Drive</HelpLink>, on your iPhones, iPads and Macs.</li>
          <li><HelpLink slug="sync-with-dropbox">Dropbox</HelpLink> or <HelpLink slug="sync-with-google-drive">Google Drive</HelpLink>, after one sign-in.</li>
          <li><HelpLink slug="sync-with-a-folder">Any folder</HelpLink>, such as one OneDrive syncs.</li>
          <li><HelpLink slug="this-device-only">This device only</HelpLink>, with no sync.</li>
        </ul>
        <p>The web app needs an account: <HelpLink slug="sync-and-offline">Folevi Cloud</HelpLink>, which has a free plan, or <HelpLink slug="your-own-server">your own Folevi Server</HelpLink>.</p>
        <h2 id="account">What needs an account</h2>
        <p>
          Sharing and public pages, comments with other people, workspaces, email-in, the <HelpLink slug="web-clipper">web clipper</HelpLink>, the <HelpLink slug="connected-apps">MCP server</HelpLink>, the <HelpLink slug="rest-api">REST API</HelpLink> and AI credits all go through Folevi’s servers. See <Link href="/pricing">Pricing</Link>.
        </p>
        <h2 id="ai">Foli AI without an account</h2>
        <p>
          In a free library, Foli AI uses <HelpLink slug="foli-ai-own-key">your own API key</HelpLink> or Apple Intelligence on the device. No credits are used.
        </p>
        <h2 id="move">Moving to an account</h2>
        <p>Sign in from the app and upload your library. To go back, export everything from your account into a folder.</p>
      </>
    ),
  },

  /* Writing and blocks ------------------------------------------------------------------------------------------- */
  {
    slug: "blocks-and-slash-commands",
    section: "writing",
    title: "Blocks and the / menu",
    nav: "Blocks and the / menu",
    description: "Every line in a Folevi note is a block. Type / to add headings, checklists, tables, code, flowcharts and embeds, and move blocks by dragging or with keys.",
    keywords: ["slash", "block", "heading", "callout", "code", "mermaid", "embed", "page style", "theme", "font"],
    legacyAnchor: "blocks",
    published: "2026-09-25",
    updated: HELP_REWRITE,
    body: () => (
      <>
        <ol>
          <li>Type <code>/</code> at the start of a line.</li>
          <li>Keep typing to filter, for example <code>/check</code> or <code>/record</code>.</li>
          <li>Press Return to insert the block.</li>
        </ol>
        <Fig caption="The / menu, filtered as you type.">
          <MenuMock
            title="/ta"
            items={[
              { label: "Simple table", on: true, icon: Table2 },
              { label: "Database", icon: FileText },
              { label: "Calendar", icon: CalendarDays },
            ]}
          />
        </Fig>
        <p>
          Drag a block by the handle beside it, or press <code>⌥⇧↑</code> and <code>⌥⇧↓</code>. Nested blocks move with their parent. Inside text you can add bold, italic, links, colors, highlights, dates and @mentions.
        </p>
        <Table label="Block types" head={["Block", "What it’s for"]} rows={blocks} />
        <h2 id="page-style">Page style</h2>
        <p>
          Each note has a theme from <Link href="/features/note-themes">57 artworks</Link>, Plain or your own image. In the Style panel you can also pick the font (Modern, Serif, Mono or Soft) and the width (Narrow or Wide).
        </p>
      </>
    ),
  },
  {
    slug: "writing-settings",
    section: "writing",
    title: "Spell check and word prediction settings",
    nav: "Spell check and prediction",
    description: "Folevi checks spelling on your device in English and eight more languages, and suggests the next word, which you take with Tab. Change it in Settings → Writing.",
    keywords: ["spelling", "dictionary", "autocomplete", "predict", "tab", "language", "british"],
    published: "2026-11-27",
    updated: HELP_REWRITE,
    body: () => (
      <>
        <p>Both run on your device and work offline.</p>
        <h2 id="spelling">Fix a misspelled word</h2>
        <ol>
          <li>Click the word with the red underline, or right-click it.</li>
          <li>Pick one of up to five suggestions, or choose <strong>Add to dictionary</strong> or <strong>Ignore</strong>.</li>
        </ol>
        <p>Each line is checked in its own language: English (American or British), Spanish, French, German, Portuguese, Indonesian, Hindi, Bengali or Arabic.</p>
        <h2 id="prediction">Take a predicted word</h2>
        <p>
          The next word appears in gray after the caret. Press <strong>Tab</strong> to take it, or <strong>Esc</strong> to dismiss it. With nothing showing, Tab indents as usual.
        </p>
        <Fig caption="Settings → Writing.">
          <SettingsCard
            path="Settings → Writing"
            title="Spelling and prediction"
            rows={[
              { label: "Check spelling", control: <Switch on /> },
              { label: "English", control: <Btn>American English</Btn> },
              { label: "Predict next words", control: <Switch on /> },
            ]}
          />
        </Fig>
        <p><strong>Your dictionary</strong> and <strong>Ignored words</strong> list the words you added, so you can remove them. Spell check can also be turned off for one note.</p>
      </>
    ),
  },
  {
    // components/present/Presentation.tsx, packages/editor-schema/src/slides.ts, DocumentView.tsx (menu item).
    slug: "present-a-note",
    section: "writing",
    title: "Present a note as slides",
    nav: "Present a note",
    description: "Turn any Folevi note into a slideshow with ⌘⌥P. Learn how Folevi splits a note into slides at dividers or headings, and the keys that move between slides.",
    keywords: ["slides", "presentation", "slideshow", "keynote", "meeting"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    body: () => (
      <>
        <ol>
          <li>Open the note.</li>
          <li>Choose <strong>Present</strong> from the note’s ••• menu, or press <code>⌘⌥P</code> on the web.</li>
          <li>Move with the arrow keys, Space, a click or a swipe. Press Esc to stop.</li>
        </ol>
        <Fig caption="Present in the note’s menu.">
          <MenuMock items={[{ label: "Export…" }, { label: "Present", keys: "⌘⌥P", on: true, icon: Presentation }, { label: "Save as template" }, "-", { label: "Move to Trash" }]} />
        </Fig>
        <h2 id="slides">How a note becomes slides</h2>
        <ul>
          <li>Each divider or page break starts a new slide.</li>
          <li>With no dividers, each Heading 1 starts one. With no Heading 1, each Heading 2 does.</li>
          <li>A block never splits across two slides.</li>
        </ul>
        <p>A note you publish can be presented from its public page too, with the <strong>Present</strong> button.</p>
      </>
    ),
  },

  /* Organize, tabs and split view ---------------------------------------------------------------------------------- */
  {
    // Sidebar.tsx, FolderMenu.tsx, Inspector.tsx (tags), DocumentBrowser.tsx (Trash), HomeBlocks.tsx, SidebarCustomize.tsx.
    slug: "organize-notes",
    section: "organize",
    title: "Folders, tags, Home and search",
    nav: "Folders, tags and Home",
    description: "Organize Folevi notes with nested colored folders, tags, Drafts and Trash, set up Home and the sidebar the way you like, and find anything with ⌘K search.",
    keywords: ["folder", "tag", "drafts", "trash", "delete", "restore", "home", "dashboard", "sidebar", "search", "bookmarks", "command"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    faq: [
      { q: "How long do deleted notes stay in Trash?", a: "Deleted notes stay in Trash for 30 days, so you can restore them. Empty Trash removes them sooner." },
      { q: "How deep can folders go?", a: "Folders can be nested up to 5 levels deep." },
    ],
    body: () => (
      <>
        <h2 id="folders">Folders</h2>
        <ol>
          <li>Choose <strong>New folder</strong> in the sidebar.</li>
          <li>To nest one, choose <strong>New folder in this folder</strong> from a folder, or drag one folder onto another. Folders go up to 5 levels deep.</li>
          <li>To color it, choose <strong>Change color…</strong> from the folder’s menu.</li>
        </ol>
        <Fig caption="The sidebar, with a few folders.">
          <SidebarMock active="Projects" openFolder="Projects" />
        </Fig>
        <h2 id="tags">Tags, Drafts and Trash</h2>
        <ul>
          <li>Add tags in a note’s Info panel, in <strong>Add a tag</strong>. With several notes selected, use <strong>Add tag…</strong>.</li>
          <li>Notes with no folder wait in <strong>Drafts</strong>.</li>
          <li>Deleted notes stay in <strong>Trash</strong> for 30 days. <strong>Empty Trash</strong> removes them sooner.</li>
        </ul>
        <h2 id="home">Home and the sidebar</h2>
        <ol>
          <li>On Home, choose <strong>Customize</strong>.</li>
          <li>Use <strong>Move earlier</strong>, <strong>Move later</strong> or <strong>Take off Home</strong> on each block, then choose <strong>Done</strong>.</li>
        </ol>
        <p>
          Home can show Recent notes, Bookmarks, Recent folders, At a glance, Foli DNA, Today and My tasks. To change the sidebar, right-click it and choose <strong>Customize sidebar…</strong>.
        </p>
        <h2 id="search">Search</h2>
        <p>
          Press <code>⌘K</code> and type to find a note. The same box runs commands, such as <strong>Go to Calendar</strong> or <strong>Open Trash</strong>. See <Link href="/features/search">Search</Link>.
        </p>
      </>
    ),
  },
  {
    // NotePanes.tsx (joined notes, MAX_PANES in lib/app/tabs.tsx), TabStrip.tsx, TabOverview.tsx, FloatNote.tsx, lib/app/float.ts.
    slug: "split-view",
    section: "organize",
    title: "Split view, tabs and floating notes",
    nav: "Split view and tabs",
    description: "Put up to three Folevi notes side by side in split view, keep notes open in tabs, see every tab at once, and float a note in its own window above the rest.",
    keywords: ["split", "side by side", "join", "panes", "tabs", "float", "always on top", "window", "multitask"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    faq: [{ q: "How many notes can I open side by side?", a: "Up to three notes can be joined side by side in one tab." }],
    body: () => (
      <>
        <p>Folevi calls notes side by side joined notes. A tab can hold up to three.</p>
        <h2 id="join">Put notes side by side</h2>
        <ol>
          <li>Open a note and choose <strong>Join a note</strong>, the plus beside it.</li>
          <li>Pick a note from <strong>Open tabs</strong> or <strong>Recent notes</strong>, or search for one.</li>
          <li>Drag the gap between notes to resize them. Double-click it to make them equal.</li>
        </ol>
        <Fig caption="Two joined notes, with the plus that joins a third.">
          <PanesMock titles={["Trip plan", "Packing list"]} />
        </Fig>
        <p>
          To split them again, choose <strong>Unjoin notes</strong> in the gap, or from the tab’s right-click menu. Each note goes back to its own tab, and nothing in the notes changes.
        </p>
        <h2 id="tabs">Tabs</h2>
        <ul>
          <li>⌘-click a note to open it in a new tab in the background.</li>
          <li>Right-click a tab for <strong>Pin tab</strong>, <strong>Close tab</strong> and <strong>Close tabs to the right</strong>.</li>
          <li>Press <code>⌘⇧\</code> or choose <strong>Show all tabs</strong> to see every tab at once and search them.</li>
        </ul>
        <Fig caption="The tab strip, with a pinned tab.">
          <TabsMock tabs={["Inbox", "Trip plan", "Q1 goals"]} active={1} pinned={0} />
        </Fig>
        <h2 id="float">Float a note</h2>
        <ol>
          <li>Right-click a note in the sidebar, a tab or a list and choose <strong>Float this note</strong>.</li>
          <li>Turn on <strong>Always on top</strong> to keep it above other windows.</li>
          <li>Choose <strong>Open in main window</strong> to bring it back.</li>
        </ol>
        <p>
          In the Mac app the menu item is <strong>Float note</strong>, and the menus add <strong>New Tab</strong> (<code>⌘T</code>) and <strong>Reopen Closed Tab</strong> (<code>⇧⌘T</code>).
        </p>
      </>
    ),
  },

  /* Databases, tasks and calendar -------------------------------------------------------------------------------------- */
  {
    // EditorMenus.tsx (slash items), CollectionEmbed.tsx (views, properties), chart/SourcePanel.tsx, collection/CollectionTools.tsx.
    slug: "databases",
    section: "data",
    title: "Databases: tables, boards, galleries and calendars",
    nav: "Databases and views",
    description: "Make a Folevi database where every row is a page with properties. Show it as a table, board, gallery or calendar, add formulas, chart it and export it as CSV.",
    keywords: ["database", "collection", "kanban", "board", "gallery", "table", "formula", "property", "relation", "chart", "csv", "export"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    body: () => (
      <>
        <h2 id="create">Make a database</h2>
        <ol>
          <li>On an empty line, type <code>/database</code>, <code>/kanban</code>, <code>/gallery</code> or <code>/calendar</code>.</li>
          <li>Add rows. Each row is a page you can open and write in.</li>
          <li>Add a property with <strong>New property</strong>, then pick its type.</li>
        </ol>
        <p>Property types: Text, Number, Checkbox, Date, Single select, Multi-select, URL, Person, Relation and Formula.</p>
        <Fig caption="A database shown as a board, with its other views beside it.">
          <BoardMock />
        </Fig>
        <h2 id="views">Add a view</h2>
        <ol>
          <li>Choose <strong>+ View</strong> and pick Table, Board, Gallery or Calendar.</li>
          <li>Use <strong>View</strong> to filter, sort and group, and to pick which properties show.</li>
        </ol>
        <p>A Calendar view places each row by one of its date properties. Rows with no date wait in the <strong>No date</strong> tray.</p>
        <h2 id="chart">Chart a database</h2>
        <p>
          Type <code>/chart</code>, choose <strong>A collection</strong> under <strong>Data from</strong>, then pick <strong>Group by</strong> and <strong>Show</strong>. The chart updates when the rows change.
        </p>
        <h2 id="export">Export</h2>
        <p>
          From the database’s <strong>Export</strong> menu choose <strong>Download CSV</strong>, <strong>Download Markdown</strong> or <strong>Copy as Markdown</strong>.
        </p>
      </>
    ),
  },
  {
    slug: "tasks-and-calendar",
    section: "data",
    title: "Tasks, reminders and the Calendar",
    nav: "Tasks and calendar",
    description: "Every checklist item in Folevi is a task. Give it a date, time, priority or reminder, find it in Today and Upcoming, plan it on the Calendar and add calendars.",
    keywords: ["task", "todo", "to-do", "reminder", "due date", "inbox", "today", "upcoming", "quick add", "calendar", "ics", "google calendar", "subscribe"],
    legacyAnchor: "tasks",
    published: "2026-09-25",
    updated: HELP_REWRITE,
    faq: [
      { q: "Can I see my Google Calendar in Folevi?", a: "Yes, read-only. Copy the calendar's secret address in iCal format, choose Calendars in the Calendar, and paste it. Folevi checks it about once an hour." },
    ],
    body: () => (
      <>
        <ol>
          <li>Type <code>/todo</code> and press Return to add a to-do.</li>
          <li>Give it a due date, and if you like a time, a priority and a reminder.</li>
          <li>Press <code>⇧⌘A</code> for Quick Add, which saves a task to your Inbox from anywhere in Folevi.</li>
        </ol>
        <Fig caption="Today lists what is due today and anything overdue.">
          <TaskList
            tasks={[
              { text: "Call the venue", due: "Today" },
              { text: "Send the invoice", due: "Yesterday" },
              { text: "Book train tickets", done: true },
            ]}
          />
        </Fig>
        <Table
          label="Task views"
          head={["View", "What it shows"]}
          rows={[
            ["Inbox", "Tasks with no due date."],
            ["Today", "Tasks due today, and overdue ones."],
            ["Upcoming", "Tasks dated after today."],
            ["All and Completed", "Every open task, and done or canceled ones."],
            ["My Tasks", "Tasks assigned to you in a workspace."],
          ]}
        />
        <h2 id="calendar">The Calendar</h2>
        <p>
          Month, Week and Agenda show dated tasks. Drag a task to another day, or in Week to a time. Undo any move from the message that appears.
        </p>
        <h2 id="subscribed-calendars">Show another calendar</h2>
        <ol>
          <li>Copy the calendar’s iCalendar link (Google Calendar calls it the secret address in iCal format).</li>
          <li>In the Calendar, choose <strong>Calendars</strong> and paste the link.</li>
          <li>Name it and pick a color.</li>
        </ol>
        <p>Events are read-only. Folevi checks each calendar about once an hour, or when you choose <strong>Refresh</strong>. You can add up to 20.</p>
      </>
    ),
  },
];
