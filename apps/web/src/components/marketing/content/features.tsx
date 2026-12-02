import Link from "next/link";
import type { ReactNode } from "react";
import { COVER_ART } from "@/lib/cover";
import { CREDIT_PACKS, MONTHLY_CREDITS, PACK_VALID_MONTHS, PLAN_CATALOG, PRICES, STORAGE_BYTES, TIER_NAMES, formatPrice, sizeLabel } from "@/lib/plans";
import { BUILT_IN_TEMPLATES } from "@/lib/templates";
import { FOLDER_COLORS } from "@/lib/folderColors";
import { LANGUAGES } from "@/lib/spelling/languages";
import { CODE_LANGUAGES } from "@folevi/editor-schema";
import { Kbd } from "../ui";

/*
 * Feature pages (/features/<slug>). Every statement describes what the app does today; where it isn't obvious,
 * the comment above a page names the code it comes from. Prices and limits come from the plan catalog.
 * The owner's rule (2026-12-02): a heading and one or two short sentences per section, with the detail in the
 * Help Center. `updated` is the day the page's content last changed (YYYY-MM-DD), used by the sitemap. FAQ
 * answers are plain sentences because they also feed the FAQPage structured data.
 */

export type FeatureVisual =
  | "ai"
  | "audio"
  | "slash"
  | "search"
  | "calendar"
  | "comments"
  | "versions"
  | "offline"
  | "tasks"
  | "linked"
  | "dna"
  | "folders"
  | "flowchart"
  | "whiteboard"
  | "styles"
  | "sharing"
  | "workspaces"
  | "templates"
  | "export"
  | "security"
  | "spelling"
  | "server"
  | "vault"
  | "split"
  | "publish"
  | "collab"
  | "study"
  | "connected"
  | "present"
  | "recurring"
  | "iphone"
  | "richBlocks"
  | "capture"
  | "lock"
  | "transcribe"
  | "devices"
  | "database";

export type Feature = {
  slug: string;
  /** Short name for menus, cards and breadcrumbs. */
  name: string;
  /** One line for cards and the features index. */
  summary: string;
  /** <title> (the site adds "· Folevi"), under 50 characters so the whole title stays under 60. */
  title: string;
  /** The meta description: 140 to 160 characters, aimed at a real search phrase. */
  description: string;
  h1: string;
  intro: string;
  /** Which plans include it, in one line. */
  plans: string;
  updated: string;
  /** The note theme that lights the visual's stage. */
  art: string;
  visual: FeatureVisual;
  sections: Array<{ id: string; title: string; body: ReactNode }>;
  faq: Array<{ q: string; a: string }>;
  related: string[];
  /** The Help Center article that goes deeper. */
  docs?: { label: string; href: string };
};

const credits = (n: number) => n.toLocaleString("en-US");
const gb = sizeLabel;
const TEMPLATE_COUNT = BUILT_IN_TEMPLATES.length;
const STYLE_COUNT = COVER_ART.length;
const FOLDER_COLOR_COUNT = FOLDER_COLORS.length;
/** How long page versions are kept (the same on every plan today). */
const VERSION_DAYS = PLAN_CATALOG.personal_free.entitlements.versionHistoryDays;
/** Languages with a spelling dictionary, English counted once (American and British are one language). */
const SPELL_LANGUAGES = [...new Set(Object.values(LANGUAGES).filter((l) => l.dictionary).map((l) => l.name.replace(/ \(.*\)$/, "")))];
/** Languages a code block highlights ("plaintext" is no language). */
const CODE_LANGUAGE_COUNT = CODE_LANGUAGES.filter((l) => l !== "plaintext").length;
const EVERY_PLAN = "Every plan, including Free.";
const TODAY = "2026-12-02";

export const FEATURES: Feature[] = [
  {
    slug: "ai-notes",
    name: "Foli AI",
    summary: "Answers from your notes, and edits you approve.",
    title: "AI notes app: ask your notes with Foli AI",
    description: `Foli AI answers from your own notes with sources, rewrites and translates text, and proposes edits you approve. Free has ${MONTHLY_CREDITS.free} credits a month.`,
    h1: "Foli AI answers from your own notes",
    intro: "Ask a question and get an answer with links to the notes it came from. Select text to rewrite, shorten or translate it.",
    plans: `Every plan. ${TIER_NAMES.free} has ${MONTHLY_CREDITS.free} credits a month. Free in the apps with your own AI key or Apple’s on-device model.`,
    updated: TODAY,
    art: "art-49",
    visual: "ai",
    docs: { label: "Foli AI and credits", href: "/help-center/ai-assistant" },
    sections: [
      {
        id: "ask",
        title: "Ask your notes",
        body: (
          <p>
            Press <Kbd>⌘J</Kbd>, or pick Ask Foli AI in <Kbd>⌘K</Kbd>. Every answer lists its sources, and Foli AI only reads notes you can open.
          </p>
        ),
      },
      {
        id: "edit",
        title: "Edit what you select",
        body: <p>Improve, shorten, simplify, change the tone or translate into 15 languages. Then replace the text or insert the result below it.</p>,
      },
      {
        id: "agent",
        title: "Changes you approve",
        body: <p>Ask for an edit across a note and Foli AI shows each change before it applies. Approve it, or undo it later.</p>,
      },
      {
        id: "more",
        title: "Research, routines and Catch me up",
        body: (
          <p>
            Deep research with citations, a Morning brief, weekly Open loops and Catch me up on Home. Everything is on the <Link href="/foli-ai">Foli AI</Link> page.
          </p>
        ),
      },
      {
        id: "credits",
        title: "Credits, your own key, or on-device",
        body: (
          <p>
            A credit is one cent of what the model costs to run; a short rewrite is usually 1. In the apps you can use your own OpenAI, Anthropic or Google key, or Apple’s on-device model on Mac, iPhone and iPad, and no credits are used. See <Link href="/pricing">pricing</Link>.
          </p>
        ),
      },
    ],
    faq: [
      { q: "Which plans include Foli AI?", a: `All of them. ${TIER_NAMES.free} has ${MONTHLY_CREDITS.free} credits a month, ${TIER_NAMES.pro} ${MONTHLY_CREDITS.pro} and ${TIER_NAMES.pro_ai} ${credits(MONTHLY_CREDITS.pro_ai)}. Any plan can buy a pack of ${credits(CREDIT_PACKS.credits_500.credits)} credits for ${formatPrice(CREDIT_PACKS.credits_500.priceCents)}, valid ${PACK_VALID_MONTHS} months.` },
      { q: "Does Folevi train AI on my notes?", a: "No. Folevi doesn’t use your notes to train AI models, and neither does its AI provider." },
      { q: "Can I turn Foli AI off?", a: "Yes, on every plan, in Settings. Owners and admins can turn it off for a whole workspace." },
    ],
    related: ["study-mode", "audio-transcription", "flowcharts"],
  },
  {
    // packages/local-store, components/app/LibrarySetup.tsx (the places), native-kit Foli AI setup.
    slug: "notes-on-your-devices",
    name: "Free apps, your own cloud",
    summary: "Free on Mac, iPhone and iPad, synced by iCloud, Dropbox or Drive.",
    title: "Free notes app that syncs with iCloud or Dropbox",
    description: "The Folevi apps for Mac, iPhone and iPad are free with no account. Notes sync through your own iCloud Drive, Dropbox or Google Drive, or stay on one device.",
    h1: "Free apps that sync through your own cloud",
    intro: "The Mac, iPhone and iPad apps are free, with every feature and no account. Your library lives in iCloud Drive, Dropbox, Google Drive, any folder, or on this device only.",
    plans: "Free forever in the Mac, iPhone and iPad apps. No account.",
    updated: TODAY,
    art: "art-13",
    visual: "devices",
    docs: { label: "The apps and notes on your devices", href: "/help-center/apps-and-local-notes" },
    sections: [
      {
        id: "places",
        title: "Pick where your library lives",
        body: <p>Choose iCloud Drive, Dropbox or Google Drive when the app first opens, or any folder, or this device only. Your cloud keeps your devices in step, and Folevi’s servers never see the notes.</p>,
      },
      {
        id: "files",
        title: "Your notes are files",
        body: <p>A library is a folder with one file per note. Lock it with a passphrase if you like, and move it to another place later.</p>,
      },
      {
        id: "ai",
        title: "Private Foli AI",
        body: <p>Use your own OpenAI, Anthropic or Google key, or Apple’s on-device model. Your notes go straight from your device to the model.</p>,
      },
      {
        id: "web",
        title: "On the web, and with an account",
        body: (
          <p>
            The web app needs an account: Folevi Cloud, which has a free plan, or <Link href="/features/self-hosting">your own Folevi Server</Link>. Sharing, workspaces and email-in need an account.
          </p>
        ),
      },
    ],
    faq: [
      { q: "Is Folevi free without an account?", a: "Yes. The Mac, iPhone and iPad apps are free forever with every feature when your library lives on your devices or in your own cloud." },
      { q: "Which clouds can sync my notes?", a: "iCloud Drive, Dropbox and Google Drive, or any folder your own sync service keeps up to date. You can also keep a library on one device only." },
      { q: "Can I move to an account later?", a: "Yes. Sign in and upload your library, or export an account back into a folder." },
    ],
    related: ["offline-notes", "self-hosting", "iphone-and-ipad"],
  },
  {
    slug: "offline-notes",
    name: "Offline and sync",
    summary: "Saved on your device first, synced when you reconnect.",
    title: "Offline notes app that syncs when you reconnect",
    description: "Folevi saves every edit on your device first, keeps working with no connection and syncs block by block when you reconnect. Saved means the server has it all.",
    h1: "Offline notes that sync when you’re back online",
    intro: "Every change is written to your device before it goes anywhere. With no connection you keep writing, and the page shows how many edits are waiting.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-13",
    visual: "offline",
    docs: { label: "Sync and offline", href: "/help-center/sync-and-offline" },
    sections: [
      {
        id: "device-first",
        title: "Saved on your device first",
        body: <p>Waiting edits survive a reload, a closed tab or a restart. After one visit, the web app opens offline too.</p>,
      },
      {
        id: "status",
        title: "A status you can trust",
        body: <p>Saved appears only once the server has confirmed every change. Otherwise you see Saving, Offline, Syncing, Conflict or Error.</p>,
      },
      {
        id: "conflicts",
        title: "When two devices change the same block",
        body: <p>Folevi syncs block by block. If one block changed in two places, you pick Keep mine, Keep theirs or Keep both.</p>,
      },
    ],
    faq: [
      { q: "Does Folevi work offline in the browser?", a: "Yes. Edits are saved in the browser first and sync when you reconnect. After one visit online, Folevi also opens with no connection." },
      { q: "What happens if I edit one note on two devices?", a: "Different blocks merge on their own. If the same block changed in both places, you choose which version to keep, or keep both." },
    ],
    related: ["notes-on-your-devices", "version-history", "self-hosting"],
  },
  {
    // The server edition and every app's Your own server sign-in (docs/SELF_HOSTING_PLAN.md, handoff/state/server.md).
    slug: "self-hosting",
    name: "Folevi Server",
    summary: "Run Folevi on your own Linux server or Synology NAS. Early Beta.",
    title: "Self-hosted notes with Folevi Server",
    description: "Folevi Server (Early Beta) runs your workspace on your own Linux server or Synology NAS. The apps sign in by address, QR code or on your home network.",
    h1: "Folevi on your own server",
    intro: "Folevi Server puts your workspace on hardware you run. The usual Folevi apps sign in to it instead of Folevi Cloud. It is in Early Beta.",
    plans: "Folevi Server is in Early Beta; pricing comes with its first release.",
    updated: TODAY,
    art: "art-11",
    visual: "server",
    docs: { label: "Sign in to your own server", href: "/help-center/your-own-server" },
    sections: [
      {
        id: "where",
        title: "Where it runs",
        body: (
          <p>
            Linux .deb and .rpm packages for amd64 and arm64, and a Synology .spk. QNAP, Unraid and Docker are coming soon. Downloads are on the <Link href="/server">Folevi Server page</Link>.
          </p>
        ),
      },
      {
        id: "apps",
        title: "The apps you already use",
        body: <p>The web app and the Mac, iPhone and iPad apps sign in by address, by QR code, or by finding the server on your home network. Offline editing works as it does with Folevi Cloud.</p>,
      },
      {
        id: "away",
        title: "Reach it away from home",
        body: <p>Link the server to your Folevi account and Folevi Connect gives it an address your apps can reach from anywhere, with no router port to open.</p>,
      },
    ],
    faq: [
      { q: "Can I self-host Folevi?", a: "Yes. Folevi Server, in Early Beta, runs on Linux (amd64 and arm64) and Synology. QNAP, Unraid and Docker are coming soon." },
      { q: "Which apps work with my own server?", a: "The web app and the Folevi apps for Mac, iPhone and iPad. Choose Your own server on the sign-in screen." },
    ],
    related: ["notes-on-your-devices", "security-and-privacy", "offline-notes"],
  },
  {
    // components/app/NotePanes.tsx, MAX_PANES in lib/app/tabs.tsx, TabStrip.tsx, TabOverview.tsx, FloatNote.tsx.
    slug: "split-view-and-tabs",
    name: "Split view and tabs",
    summary: "Up to 3 notes side by side, tabs, and a note that floats on top.",
    title: "Split view notes: 3 notes side by side, in tabs",
    description: "Open up to three Folevi notes side by side in resizable panes, keep the rest in tabs with a tab overview, and float a note on top of your other windows.",
    h1: "Three notes side by side, and tabs for the rest",
    intro: "Read one note while you write another. Split the window into up to three panes, and keep everything else a tab away.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-39",
    visual: "split",
    docs: { label: "Keyboard shortcuts", href: "/help-center/keyboard-shortcuts" },
    sections: [
      {
        id: "panes",
        title: "Up to three panes",
        body: <p>Open a note beside the one you have open, up to three at once. Drag the dividers to resize them.</p>,
      },
      {
        id: "tabs",
        title: "Tabs and tab overview",
        body: <p>Notes open in tabs, and tab overview shows every open tab at once so you can jump to the one you want.</p>,
      },
      {
        id: "float",
        title: "Float a note on top",
        body: <p>Float this note puts it in a small window that stays above your other apps, handy for a checklist or a script. It works in the Mac app, and in Chrome and Edge on the web.</p>,
      },
    ],
    faq: [
      { q: "How many notes can I open side by side?", a: "Up to three, in resizable panes. Other notes stay open in tabs." },
      { q: "Where does Float this note work?", a: "In the Mac app, and in Chrome and Edge on the web." },
    ],
    related: ["presentations", "search", "blocks"],
  },
  {
    slug: "blocks",
    name: "Blocks and the / menu",
    summary: "Type / to add any block.",
    title: "Blocks and the slash menu in Folevi",
    description: "Every line in a Folevi note is a block. Type / to add headings, to-dos, tables, databases, flowcharts, charts or audio, then move and nest blocks by keyboard.",
    h1: "Type / and pick what comes next",
    intro: "Every line is a block. Type / on any line, keep typing to filter, and press Return.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-30",
    visual: "slash",
    docs: { label: "Blocks and slash commands", href: "/help-center/blocks-and-slash-commands" },
    sections: [
      {
        id: "filter",
        title: "Filter as you type",
        body: (
          <p>
            <Kbd>/check</Kbd> finds To-do and <Kbd>/flow</Kbd> finds Flowchart. Markdown shortcuts like <Kbd>#</Kbd> and <Kbd>[]</Kbd> work too.
          </p>
        ),
      },
      {
        id: "write",
        title: "Writing tools",
        body: <p>[[links]], @mentions, dates and colors inline, find and replace, an outline, and code blocks that highlight {CODE_LANGUAGE_COUNT} languages and draw Mermaid diagrams.</p>,
      },
      {
        id: "move",
        title: "Move and nest blocks",
        body: (
          <p>
            Drag a block by its handle, or press <Kbd>⌥⇧↑</Kbd> and <Kbd>⌥⇧↓</Kbd>. <Kbd>⌥⇧→</Kbd> nests it under the block above.
          </p>
        ),
      },
    ],
    faq: [
      {
        q: "Which blocks are there?",
        a: "Text, headings, bulleted and numbered lists, to-dos, toggles, quotes, callouts, dividers, page breaks, code, Mermaid diagrams, TeX formulas, tables, databases, sub-pages, bookmarks, images, files, embeds, audio, whiteboards, flowcharts, mind maps, stickies, charts, wireframes, columns, tabs and synced blocks.",
      },
      { q: "How do I open the block menu?", a: "Type / at the start of any line, keep typing to filter, and press Return." },
    ],
    related: ["rich-blocks", "databases", "flowcharts"],
  },
  {
    // packages/editor-schema BLOCK_TYPES (mindmap, stickies, wireframe, chart, columns, tabs, synced, embed).
    slug: "rich-blocks",
    name: "Rich blocks",
    summary: "Mind maps, stickies, wireframes, charts, tabs, columns and embeds.",
    title: "Mind maps, charts and wireframes in your notes",
    description: "Add a mind map, sticky notes, a wireframe, a chart, tabs, columns, synced blocks or a YouTube, Figma or Loom embed to any Folevi note, from the / menu.",
    h1: "Mind maps, charts and more, inside the note",
    intro: "Draw, plan and lay out a page without leaving it. Each of these is a block you add from the / menu.",
    plans: `${EVERY_PLAN} Drawing them with Foli AI uses AI credits.`,
    updated: TODAY,
    art: "art-22",
    visual: "richBlocks",
    docs: { label: "Blocks and slash commands", href: "/help-center/blocks-and-slash-commands" },
    sections: [
      {
        id: "draw",
        title: "Mind maps, stickies and wireframes",
        body: <p>Branch an idea out, sort thoughts on colored stickies, or sketch a screen. Foli AI can draw a first version from a sentence.</p>,
      },
      {
        id: "chart",
        title: "Charts",
        body: <p>Type the numbers in, or point a chart at a database and it follows the rows as they change.</p>,
      },
      {
        id: "layout",
        title: "Tabs, columns and synced blocks",
        body: <p>Put text in up to four columns or behind tabs. A synced block shows the same content in several notes, and an edit in one changes them all.</p>,
      },
      {
        id: "embeds",
        title: "Embeds",
        body: <p>Paste a YouTube, Vimeo, Loom, Figma or Google Maps link and it plays or opens right in the note.</p>,
      },
    ],
    faq: [
      { q: "Can Foli AI make a mind map or chart?", a: "Yes. Describe it and Foli AI draws a mind map, stickies, a wireframe, a chart or a table, using AI credits." },
      { q: "Which embeds are supported?", a: "YouTube, Vimeo, Loom, Figma and Google Maps." },
    ],
    related: ["blocks", "flowcharts", "whiteboard"],
  },
  {
    // components/present/Presentation.tsx, packages/editor-schema/src/slides.ts.
    slug: "presentations",
    name: "Present as slides",
    summary: "Turn any note into full-screen slides.",
    title: "Turn notes into slides: present from Folevi",
    description: "Present any Folevi note as full-screen 16:9 slides in its own theme. Slides break at dividers or headings, and shared pages can be presented too.",
    h1: "Present any note as slides",
    intro: "Press ⌘⌥P and the note becomes full-screen slides in its own theme and fonts. No separate deck to keep in step.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-04",
    visual: "present",
    sections: [
      {
        id: "slides",
        title: "Where slides break",
        body: <p>Each divider or page break starts a new slide. With neither, the note is cut at its top headings, and a slide never splits a list or a toggle.</p>,
      },
      {
        id: "present",
        title: "Present anywhere",
        body: <p>Use the arrow keys, Space, a click or a swipe; Esc leaves. It runs on the web, on the Mac and on iPhone and iPad, and a shared page has its own Present button.</p>,
      },
    ],
    faq: [
      { q: "How do I present a note?", a: "Press Command Option P, or choose Present from the note’s menu." },
      { q: "Can someone present a page I shared?", a: "Yes. Shared pages have a Present button." },
    ],
    related: ["publish-to-the-web", "note-themes", "split-view-and-tabs"],
  },
  {
    slug: "tasks",
    name: "Tasks",
    summary: "Every to-do in a note is a task.",
    title: "To-do lists and tasks inside your notes",
    description: "Every to-do in a Folevi note is a task, with a due date, time, priority, assignee, reminder and repeat. Find them in Inbox, Today, Upcoming and on the calendar.",
    h1: "Tasks that live inside your notes",
    intro: "A to-do in any note is a task. It stays next to its context and shows up in Today and on the calendar once it has a date.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-41",
    visual: "tasks",
    docs: { label: "Tasks and calendar", href: "/help-center/tasks-and-calendar" },
    sections: [
      {
        id: "details",
        title: "Dates, priority, reminders and repeats",
        body: <p>Give a task a due date and time, a priority, an assignee in a workspace, a reminder, or a repeat.</p>,
      },
      {
        id: "views",
        title: "Inbox, Today and Upcoming",
        body: <p>Undated tasks wait in Inbox, Today shows what’s due and overdue, and Upcoming shows what’s next. My Tasks lists what’s assigned to you.</p>,
      },
      {
        id: "quick-add",
        title: "Quick Add",
        body: (
          <p>
            Press <Kbd>⇧⌘A</Kbd> anywhere to add a task with a date, time and priority.
          </p>
        ),
      },
    ],
    faq: [
      { q: "Where do tasks without a date go?", a: "To Inbox. Give one a due date and it moves to Today or Upcoming." },
      { q: "Can tasks repeat?", a: "Yes. Set a repeat and checking the task off moves it to its next date." },
    ],
    related: ["recurring-tasks", "calendar", "databases"],
  },
  {
    // components/editor/RepeatField.tsx, convex/tasks.ts repeatTask, convex/externalCalendars.ts, convex/calendarFeeds.ts.
    slug: "recurring-tasks",
    name: "Repeats and calendar feeds",
    summary: "Repeating tasks, subscribed calendars and a feed of your tasks.",
    title: "Recurring tasks and calendar subscriptions",
    description: "Set a Folevi task to repeat every day, weekday, week or month, show other calendars beside your tasks, and see your tasks in your own calendar app.",
    h1: "Repeating tasks, and your calendars in one place",
    intro: "Check off a repeating task and it moves to its next date. Your other calendars sit beside your tasks, and your tasks can show up in your calendar app.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-09",
    visual: "recurring",
    docs: { label: "Tasks and calendar", href: "/help-center/tasks-and-calendar" },
    sections: [
      {
        id: "repeat",
        title: "Repeat a task",
        body: <p>Every day, every weekday, every week, every 2 weeks, every month or every year.</p>,
      },
      {
        id: "subscribe",
        title: "Subscribe to a calendar",
        body: <p>Paste an ICS link and its events appear in Folevi’s calendar beside your tasks. Folevi only reads it and never writes back.</p>,
      },
      {
        id: "feed",
        title: "Your tasks in your calendar app",
        body: <p>A private ICS link lists every open task with a due date. Add it to any calendar app that subscribes to ICS links, and make a new link whenever you want to end the old one.</p>,
      },
    ],
    faq: [
      { q: "Can I see my Google or Outlook calendar in Folevi?", a: "Yes, read-only. Paste the calendar’s ICS link and its events show beside your tasks." },
      { q: "Can I see Folevi tasks in my calendar app?", a: "Yes. Copy your private ICS feed from Calendar settings and subscribe to it in your calendar app." },
    ],
    related: ["tasks", "calendar", "iphone-and-ipad"],
  },
  {
    slug: "calendar",
    name: "Calendar",
    summary: "Dated to-dos by month, week or agenda.",
    title: "A calendar for the tasks in your notes",
    description: "Folevi’s calendar shows every dated to-do from your notes in month, week or agenda view, beside calendars you subscribe to. Drag a task to reschedule it.",
    h1: "A calendar of everything that’s due",
    intro: "To-dos with a date land on the calendar wherever they live in your notes. Drag one to another day to move it.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-09",
    visual: "calendar",
    docs: { label: "Tasks and calendar", href: "/help-center/tasks-and-calendar" },
    sections: [
      {
        id: "layouts",
        title: "Month, week and agenda",
        body: <p>Month shows the whole month, week shows seven days side by side, and agenda lists what’s overdue, then each day ahead.</p>,
      },
      {
        id: "reschedule",
        title: "Drag to reschedule",
        body: <p>Drop a task on another day and it moves, with Undo if you missed. Undated tasks wait below, one click from today.</p>,
      },
      {
        id: "subscribed",
        title: "Your other calendars",
        body: (
          <p>
            Events from calendars you <Link href="/features/recurring-tasks">subscribe to</Link> sit beside your tasks.
          </p>
        ),
      },
    ],
    faq: [
      { q: "Is there a week view?", a: "Yes. The calendar has month, week and agenda layouts." },
      { q: "How do I move a task to another day?", a: "Drag it onto the day. Undo puts it back." },
    ],
    related: ["tasks", "recurring-tasks", "databases"],
  },
  {
    // packages/editor-schema (collectionValues.ts, collectionFormulas.ts), components/editor/CollectionEmbed.tsx.
    slug: "databases",
    name: "Databases",
    summary: "Rows that are pages, as a table, board, gallery or calendar.",
    title: "Databases with table, board and gallery views",
    description: "A Folevi database is a set of pages with properties. Show it as a table, kanban board, gallery or calendar, add formulas and charts, and export to CSV.",
    h1: "Databases as a table, a board or a gallery",
    intro: "Type /database and get rows that are pages, with properties like status, date or owner. Show the same rows four ways.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-22",
    visual: "database",
    docs: { label: "Blocks and slash commands", href: "/help-center/blocks-and-slash-commands" },
    sections: [
      {
        id: "views",
        title: "Table, board, gallery and calendar",
        body: <p>Each view keeps its own filters, sorting and columns. Drag a card on the board or a row on the calendar to change it.</p>,
      },
      {
        id: "properties",
        title: "Properties and formulas",
        body: (
          <p>
            Text, number, checkbox, date, select, person, relation and more. A formula like <code>Price * Qty</code> works out a value for every row, and Foli AI can write one for you.
          </p>
        ),
      },
      {
        id: "export",
        title: "Charts and export",
        body: <p>Point a chart block at a database, or export any view as CSV or Markdown.</p>,
      },
    ],
    faq: [
      { q: "How do I add a database?", a: "Type /database on any line, or /kanban, /gallery or /calendar to start with that view." },
      { q: "Can I import a Notion database?", a: "Yes. Folevi imports Notion’s Markdown and CSV export, and databases come in as tables." },
    ],
    related: ["tasks", "rich-blocks", "team-workspaces"],
  },
  {
    slug: "search",
    name: "Search and commands",
    summary: "Press ⌘K to find any note or run a command.",
    title: "Search your notes with ⌘K",
    description: "Press ⌘K in Folevi to search the titles and text of your notes, filter by folder, tag, person or date, and run commands like New note from the keyboard.",
    h1: "Find any note with ⌘K",
    intro: "Press ⌘K anywhere. Folevi searches titles and text, highlights the matches and opens what you pick.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-41",
    visual: "search",
    sections: [
      {
        id: "what",
        title: "What it searches",
        body: <p>Titles, text, code, captions, table cells, attachment names and tags, in notes you can open. Filter by folder, tag, person or time.</p>,
      },
      {
        id: "commands",
        title: "Commands",
        body: (
          <p>
            With nothing typed, ⌘K shows recent notes and runs commands. Inside a note, <Kbd>⌘F</Kbd> finds and <Kbd>⌘⌥F</Kbd> replaces.
          </p>
        ),
      },
    ],
    faq: [
      { q: "Does search include Trash?", a: "No. Notes in Trash and archived notes stay out of the results." },
      { q: "Can I find and replace inside a note?", a: "Yes. Command F finds text, and Command Option F replaces it." },
    ],
    related: ["folders", "linked-notes", "foli-dna"],
  },
  {
    slug: "folders",
    name: "Folders and Home",
    summary: "Colored, nested folders, Drafts and a Home you arrange.",
    title: "Organize notes in colored, nested folders",
    description: `Organize Folevi notes in nested folders in ${FOLDER_COLOR_COUNT} colors, with tags, Drafts for unfiled notes, daily notes and a Home dashboard you can arrange yourself.`,
    h1: "Colored folders, and a Home that’s yours",
    intro: "File notes in folders up to five levels deep. New notes wait in Drafts until you file them.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-30",
    visual: "folders",
    docs: { label: "Getting started", href: "/help-center/getting-started" },
    sections: [
      {
        id: "folders",
        title: "Folders and tags",
        body: <p>Each folder has a color and a page of its notes. Drag a note onto a folder to file it, and use tags to group notes across folders.</p>,
      },
      {
        id: "home",
        title: "Home and the sidebar",
        body: <p>Arrange Home with At a glance, Today, My tasks, the Foli DNA map and Catch me up, and choose what the sidebar shows.</p>,
      },
      {
        id: "daily",
        title: "Daily notes, Drafts and Trash",
        body: <p>Each day can have its own daily note. Deleted notes stay in Trash for 30 days.</p>,
      },
    ],
    faq: [
      { q: "Can folders go inside folders?", a: "Yes, up to five levels deep." },
      { q: "What happens to notes when I delete a folder?", a: "They move to Drafts, and folders inside move up a level." },
    ],
    related: ["search", "linked-notes", "note-themes"],
  },
  {
    slug: "linked-notes",
    name: "Linked pages",
    summary: "Link pages with [[ and see backlinks.",
    title: "Linked notes with backlinks",
    description: "Link any Folevi page by typing [[. Each page lists its backlinks and unlinked mentions with a line of context, and pages can hold sub-pages too.",
    h1: "Linked notes, backlinks and pages in pages",
    intro: "Type two brackets to link a page. The page you link to shows where it’s linked from.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-42",
    visual: "linked",
    docs: { label: "Blocks and slash commands", href: "/help-center/blocks-and-slash-commands" },
    sections: [
      {
        id: "link",
        title: "Link with two brackets",
        body: (
          <p>
            Type <Kbd>[[</Kbd> and pick a page, or keep typing to create one.
          </p>
        ),
      },
      {
        id: "backlinks",
        title: "Backlinks and mentions",
        body: <p>Linked from lists every page that links here. Unlinked mentions finds pages that name this one without a link.</p>,
      },
      {
        id: "nesting",
        title: "Pages inside pages",
        body: <p>A page can hold sub-pages, shown as a link or a card.</p>,
      },
    ],
    faq: [
      { q: "How do I link to another note?", a: "Type [[ and pick the page, or keep typing to create a new one." },
      { q: "What are backlinks?", a: "The Linked from list at the bottom of a page: every page that links to it, with the text around the link." },
    ],
    related: ["foli-dna", "search", "folders"],
  },
  {
    // components/views/GraphView.tsx (route /graph), lib/graph/analysis.ts; the Mac and iPad draw it natively.
    slug: "foli-dna",
    name: "Foli DNA",
    summary: "A map of your notes and how they connect.",
    title: "Foli DNA: a map of your linked notes",
    description: "Foli DNA maps your Folevi notes and the links between them, with clusters, suggested links, filters by folder, tag or date, and a time-lapse.",
    h1: "Foli DNA: see how your notes connect",
    intro: "Every [[link]] becomes a line on the map. Foli DNA shows the notes you write about most and the ones that should be linked.",
    plans: "Every plan, including Free. People, projects, topics and suggested links come with Pro, Pro AI and paid teams.",
    updated: TODAY,
    art: "art-42",
    visual: "dna",
    sections: [
      {
        id: "map",
        title: "The map",
        body: <p>Notes are dots and links are lines. Zoom, filter by folder, tag or date, or look at one note and what’s around it.</p>,
      },
      {
        id: "act",
        title: "Suggested links",
        body: <p>A dashed line joins notes that mention the same people or projects. Click it to add the link.</p>,
      },
      {
        id: "time",
        title: "Watch it grow",
        body: <p>Play the time-lapse to see your notes appear in the order you wrote them.</p>,
      },
    ],
    faq: [
      { q: "Is Foli DNA on the Mac, iPhone and iPad?", a: "Yes. The Mac and iPad draw it natively, and the iPhone has its own screen." },
      { q: "Does it work without an account?", a: "Yes. In a library on your devices it maps your notes and their links." },
    ],
    related: ["linked-notes", "search", "ai-notes"],
  },
  {
    slug: "flowcharts",
    name: "Flowcharts",
    summary: "Draw flowcharts yourself, or let Foli AI draw them.",
    title: "Flowchart maker in your notes, with AI",
    description: "Draw flowcharts in any Folevi note with shapes and connectors, tidy the layout in one click, or ask Foli AI to draw one. On web, Mac, iPhone and iPad.",
    h1: "Flowcharts inside your notes",
    intro: "A flowchart is a block in your note, next to the text that explains it. Draw it by hand or describe it to Foli AI.",
    plans: `${EVERY_PLAN} Drawing with Foli AI uses AI credits.`,
    updated: TODAY,
    art: "art-50",
    visual: "flowchart",
    docs: { label: "Blocks and slash commands", href: "/help-center/blocks-and-slash-commands" },
    sections: [
      {
        id: "block",
        title: "Shapes, connectors and Tidy up",
        body: (
          <p>
            Type <Kbd>/flowchart</Kbd>, add shapes and labeled connectors, then press Tidy up to lay it all out.
          </p>
        ),
      },
      {
        id: "ai",
        title: "Draw it with Foli AI",
        body: <p>Describe a process in a sentence. Ask for changes the same way, and undo them in one step.</p>,
      },
      {
        id: "where",
        title: "Mermaid, and every device",
        body: <p>Convert a Mermaid flowchart into one you can edit, and export back to Mermaid. Flowcharts work on the web, Mac, iPhone and iPad.</p>,
      },
    ],
    faq: [
      { q: "Can AI make a flowchart for me?", a: "Yes. Describe the process and Foli AI draws it, usually for 3 to 5 AI credits." },
      { q: "Do flowcharts work on iPhone and iPad?", a: "Yes. You can draw and edit them on the web, Mac, iPhone and iPad." },
    ],
    related: ["rich-blocks", "whiteboard", "ai-notes"],
  },
  {
    slug: "whiteboard",
    name: "Whiteboard",
    summary: "Sketch with a pen inside the note.",
    title: "Whiteboard inside your notes",
    description: "Add a whiteboard to any Folevi note and sketch with a pen in six colors, a highlighter and an eraser. The sketch scales with the page and syncs.",
    h1: "A whiteboard inside the note",
    intro: "Type /whiteboard and sketch right where the idea belongs.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-30",
    visual: "whiteboard",
    docs: { label: "Blocks and slash commands", href: "/help-center/blocks-and-slash-commands" },
    sections: [
      {
        id: "tools",
        title: "Pen, highlighter and eraser",
        body: <p>A pen in six colors and three sizes, a highlighter, an eraser, Undo and Clear.</p>,
      },
      {
        id: "sync",
        title: "Part of the note",
        body: <p>The sketch scales with the page, works offline and is kept in version history.</p>,
      },
    ],
    faq: [{ q: "Whiteboard or flowchart?", a: "Use a whiteboard for freehand sketches, and a flowchart for shapes and arrows you want to rearrange." }],
    related: ["flowcharts", "rich-blocks", "note-themes"],
  },
  {
    slug: "note-themes",
    name: "Note themes",
    summary: `${STYLE_COUNT} themes, or your own image.`,
    title: "Note themes: artwork, colors and fonts",
    description: `Give each Folevi note one of ${STYLE_COUNT} artwork themes or your own image. The theme sets the cover, paper, text, highlight colors and fonts, in light and dark mode.`,
    h1: "A theme that gives each note its colors",
    intro: `The app stays plain. Your notes get the color: pick one of ${STYLE_COUNT} themes or upload your own picture.`,
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-03",
    visual: "styles",
    sections: [
      {
        id: "styles",
        title: "Artwork, colors and fonts",
        body: <p>A theme sets the cover, paper and text colors. Fine-tune the font, page width and separators.</p>,
      },
      {
        id: "own-image",
        title: "Your own image",
        body: <p>Upload a picture and Folevi picks the page and text colors from it. Every theme has dark colors too.</p>,
      },
    ],
    faq: [{ q: "Does a theme change the whole app?", a: "No. Only the note takes the theme’s colors." }],
    related: ["templates", "presentations", "publish-to-the-web"],
  },
  {
    slug: "templates",
    name: "Templates",
    summary: `${TEMPLATE_COUNT} free templates, or save your own.`,
    title: "Free note templates, or save your own",
    description: `Folevi has ${TEMPLATE_COUNT} free note templates, from meeting notes and 1:1s to travel plans and budgets. Start a page from one, or save any page as your own template.`,
    h1: "Templates for meetings, plans and journals",
    intro: `Start from one of ${TEMPLATE_COUNT} built-in templates, or save a page you made as your own.`,
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-01",
    visual: "templates",
    sections: [
      {
        id: "built-in",
        title: `${TEMPLATE_COUNT} built-in templates`,
        body: (
          <p>
            Daily pages, meeting notes, project briefs, reading notes, budgets and more. Browse them in the <Link href="/template-gallery">template gallery</Link>.
          </p>
        ),
      },
      {
        id: "own",
        title: "Save your own",
        body: <p>Choose Save as template from any page’s menu. To-dos in a template are real tasks.</p>,
      },
    ],
    faq: [{ q: "Are the templates free?", a: `Yes. All ${TEMPLATE_COUNT} built-in templates are on every plan.` }],
    related: ["blocks", "tasks", "note-themes"],
  },
  {
    slug: "version-history",
    name: "Version history",
    summary: "Preview and restore any saved version.",
    title: "Version history for every note",
    description: `Folevi saves a version of each note as you write and keeps it for at least ${VERSION_DAYS} days. Preview an older version and restore it; your current page is saved first.`,
    h1: "Go back to any version of a page",
    intro: "Folevi saves a version after a pause in editing and when you leave a page. Open Version history to bring one back.",
    plans: `${EVERY_PLAN} Versions are kept for at least ${VERSION_DAYS} days.`,
    updated: TODAY,
    art: "art-50",
    visual: "versions",
    sections: [
      {
        id: "restore",
        title: "Preview and restore",
        body: <p>See a version as it was, then restore it. Your current page is saved as a version first, so a restore can be undone.</p>,
      },
      {
        id: "kept",
        title: "How long versions are kept",
        body: <p>At least {VERSION_DAYS} days on every plan, and each note keeps its 50 newest versions however old they are.</p>,
      },
    ],
    faq: [{ q: "Can I undo a restore?", a: "Yes. Folevi saves your current page as a version before it restores an older one." }],
    related: ["offline-notes", "import-and-export", "live-collaboration"],
  },
  {
    slug: "audio-recordings",
    name: "Voice notes",
    summary: "Record a voice note into any page.",
    title: "Voice notes in your notes, with /record",
    description: "Record a voice note into any Folevi page with /record. Pause, resume and play it back at up to 2x speed. Recordings save on your device first and work offline.",
    h1: "Record a voice note right inside the page",
    intro: "Type /record on any line. Stop and save, and the recording sits in the note with a player.",
    plans: "Every plan. Recordings count toward your storage.",
    updated: TODAY,
    art: "art-30",
    visual: "audio",
    docs: { label: "Blocks and slash commands", href: "/help-center/blocks-and-slash-commands" },
    sections: [
      {
        id: "record",
        title: "Record from the / menu",
        body: <p>Pause and resume as often as you like, for up to three hours. Escape never throws a recording away.</p>,
      },
      {
        id: "play",
        title: "Play it back",
        body: (
          <p>
            Play at 1×, 1.5× or 2× and download the file. <Link href="/features/audio-transcription">Foli AI can transcribe it</Link>.
          </p>
        ),
      },
    ],
    faq: [{ q: "How long can a recording be?", a: "Up to three hours. The recorder stops by itself at three hours." }],
    related: ["audio-transcription", "offline-notes", "rich-blocks"],
  },
  {
    // convex/lib/ai/transcription.ts (MAX_TRANSCRIBE_SECONDS), convex/aiAttachments.ts.
    slug: "audio-transcription",
    name: "Transcription",
    summary: "Turn a recording into text and a meeting summary.",
    title: "Transcribe audio and meetings into notes",
    description: "Foli AI transcribes recordings and audio files up to 4 hours long, with speakers marked, and turns a meeting into a summary of decisions and to-dos.",
    h1: "Transcribe a recording, then summarize it",
    intro: "Press Transcribe on a recording and Foli AI writes it out, with speakers marked. Then ask for a summary with action items.",
    plans: "Every plan, with AI credits. Folevi shows the cost before it starts.",
    updated: TODAY,
    art: "art-30",
    visual: "transcribe",
    docs: { label: "Foli AI and credits", href: "/help-center/ai-assistant" },
    sections: [
      {
        id: "transcribe",
        title: "Up to four hours",
        body: <p>Your own recordings and audio files you add to a note can both be transcribed, up to 4 hours long.</p>,
      },
      {
        id: "summary",
        title: "From meeting to to-dos",
        body: <p>Foli AI lists the decisions, then the action items as real tasks with owners and due dates.</p>,
      },
    ],
    faq: [
      { q: "How long can a recording be to transcribe?", a: "Up to 4 hours." },
      { q: "What does transcription cost?", a: "It uses AI credits, and Folevi shows how many before it starts." },
    ],
    related: ["audio-recordings", "ai-notes", "tasks"],
  },
  {
    // components/app/Inspector study tab, convex/study.ts (FSRS, no model calls), convex/aiStudy.ts.
    slug: "study-mode",
    name: "Study mode",
    summary: "Flashcards and quizzes from your notes, with spaced review.",
    title: "Flashcards from your notes, with spaced review",
    description: "Foli AI turns a Folevi note into flashcards and quizzes. Rate each card, and spaced review with FSRS brings it back just before you would forget it.",
    h1: "Study your notes with flashcards and quizzes",
    intro: "Foli AI makes flashcards and a quiz from the note you’re reading. Review them in the Study tab, and they come back when they’re due.",
    plans: "Every plan. Making cards uses AI credits; reviewing them doesn’t.",
    updated: TODAY,
    art: "art-49",
    visual: "study",
    docs: { label: "Foli AI and credits", href: "/help-center/ai-assistant" },
    sections: [
      {
        id: "cards",
        title: "Cards and quizzes from a note",
        body: <p>Open the Study tab and Foli AI writes questions and answers from what the note says.</p>,
      },
      {
        id: "review",
        title: "Spaced review",
        body: <p>Rate each card Again, Hard, Good or Easy. Folevi schedules the next review with FSRS, so hard cards come back sooner.</p>,
      },
    ],
    faq: [{ q: "Does reviewing cards use AI credits?", a: "No. Only making cards and quizzes does. Reviews are scheduled on your account with no AI." }],
    related: ["ai-notes", "audio-transcription", "templates"],
  },
  {
    slug: "comments",
    name: "Comments",
    summary: "Comment, reply, react, @mention and resolve.",
    title: "Comments and @mentions in your notes",
    description: "Comment on any block in a Folevi note or on the whole page, reply in threads, react, @mention people who can see the page, and resolve a thread when it’s done.",
    h1: "Talk about the page, on the page",
    intro: "Select a block and press ⌘⌥M. The thread sits next to the text it’s about.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-16",
    visual: "comments",
    sections: [
      {
        id: "threads",
        title: "Threads, reactions and resolving",
        body: <p>Reply, react with a mark instead of writing “+1”, and resolve a thread when it’s done.</p>,
      },
      {
        id: "mentions",
        title: "@mentions and notifications",
        body: <p>Type @ to notify someone who can see the page. Get emails as they happen, or one daily digest.</p>,
      },
    ],
    faq: [{ q: "Who can comment?", a: "Anyone with comment or edit access to the page." }],
    related: ["live-collaboration", "sharing", "team-workspaces"],
  },
  {
    // convex/presence.ts, components/editor/remoteCarets.ts, convex/changes.ts.
    slug: "live-collaboration",
    name: "Live collaboration",
    summary: "See who’s here, follow their carets, catch up on Changes.",
    title: "Real-time collaboration on shared notes",
    description: "Edit a Folevi note together in real time: see who is in it, follow each person’s caret, and catch up in Changes on what was edited while you were away.",
    h1: "Write together, and catch up on what changed",
    intro: "See who has the note open and where each person is typing. When you come back, Changes shows what others edited while you were away.",
    plans: "Every plan, with a Folevi account. Guests are free.",
    updated: TODAY,
    art: "art-16",
    visual: "collab",
    docs: { label: "Sharing and permissions", href: "/help-center/sharing-and-permissions" },
    sections: [
      {
        id: "presence",
        title: "Presence and carets",
        body: <p>Each person’s picture sits in the header, and a named caret shows where they’re typing.</p>,
      },
      {
        id: "changes",
        title: "The Changes inbox",
        body: <p>Changes lists notes that people, connected apps or Foli AI edited since you last looked. Review each one, or undo it.</p>,
      },
      {
        id: "comments",
        title: "Comments in the same place",
        body: (
          <p>
            <Link href="/features/comments">Comment</Link> on a block, @mention someone and resolve the thread when it’s done.
          </p>
        ),
      },
    ],
    faq: [{ q: "Can I see what others changed while I was away?", a: "Yes. Changes lists the notes edited since you last opened them, with who changed what." }],
    related: ["comments", "team-workspaces", "sharing"],
  },
  {
    slug: "sharing",
    name: "Sharing",
    summary: "Share a page with people, by email.",
    title: "Share notes with people and free guests",
    description: "Share a Folevi page by email so people can view, comment or edit. Guests are free on every plan, and a workspace page can be restricted to the people you add.",
    h1: "Share a page with the people who need it",
    intro: "Pages are private until you share them. Invite people by email and pick Can view, Can comment or Can edit.",
    plans: `${EVERY_PLAN} Guests are free.`,
    updated: TODAY,
    art: "art-09",
    visual: "sharing",
    docs: { label: "Sharing and permissions", href: "/help-center/sharing-and-permissions" },
    sections: [
      {
        id: "invite",
        title: "Invite by email",
        body: <p>Someone outside your workspace joins that one page as a guest and finds it in Shared with Me.</p>,
      },
      {
        id: "restrict",
        title: "Restrict a page",
        body: <p>Workspace pages are open to members. Restrict one and only the people you add can open it.</p>,
      },
      {
        id: "public",
        title: "Or publish it",
        body: (
          <p>
            For anyone with the link, <Link href="/features/publish-to-the-web">publish the page</Link> with a theme, password and expiry.
          </p>
        ),
      },
    ],
    faq: [
      { q: "Can I share with someone who doesn’t use Folevi?", a: "Yes. Invite them by email, or publish the page with a link." },
      { q: "Do guests cost anything?", a: "No. Guests are free on every plan." },
    ],
    related: ["publish-to-the-web", "live-collaboration", "team-workspaces"],
  },
  {
    // convex/sharing.ts (password of at least 5 characters, allowIndexing off unless asked, never with a password
    // or e2ee), vPublishTheme in convex/lib/validators.ts, convex/e2ee/links.ts.
    slug: "publish-to-the-web",
    name: "Publish to the web",
    summary: "A public page with a theme, password, expiry and view count.",
    title: "Publish notes to the web as a public page",
    description: "Publish a Folevi note as a web page in one of 4 themes, with a password, an expiry date, a view count and opt-in search indexing, or encrypt the link.",
    h1: "Publish a note as a web page",
    intro: "Turn any note into a public page in a click. You decide who can open it, for how long, and whether search engines can find it.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-09",
    visual: "publish",
    docs: { label: "Sharing and permissions", href: "/help-center/sharing-and-permissions" },
    sections: [
      {
        id: "themes",
        title: "Four themes",
        body: <p>Note, Article, Docs or Minimal. Change it any time and the page updates.</p>,
      },
      {
        id: "control",
        title: "Password, expiry and views",
        body: <p>Add a password of at least 5 characters, set an expiry date, and see how often the page was opened. Revoke the link and it stops working at once.</p>,
      },
      {
        id: "indexing",
        title: "Search engines only if you say so",
        body: <p>Published pages stay out of search results unless you turn on Let search engines find it. A page with a password or encryption is never indexed.</p>,
      },
      {
        id: "encrypted",
        title: "Encrypted links and presenting",
        body: (
          <p>
            Share an end-to-end encrypted link that only its holders can read. Readers can <Link href="/features/presentations">present</Link> the page as slides.
          </p>
        ),
      },
    ],
    faq: [
      { q: "Can I password-protect a published page?", a: "Yes. Use a password of at least 5 characters, and add an expiry date if you like." },
      { q: "Will Google index my published page?", a: "Only if you turn on Let search engines find it. It’s off by default, and never available with a password or encryption." },
    ],
    related: ["sharing", "presentations", "note-themes"],
  },
  {
    slug: "team-workspaces",
    name: "Team workspaces",
    summary: "A shared space with roles and free guests.",
    title: "Team workspaces for docs, wikis and tasks",
    description: `A Folevi workspace for your team’s docs, wiki, tasks and databases, with owner, admin and member roles and free guests. Paid plans start at ${formatPrice(PRICES.core.month)} a member a month.`,
    h1: "Team workspaces with roles and free guests",
    intro: "A workspace has its own pages, plan and billing, apart from each member’s Personal.",
    plans: "Free, Core, Pro and Pro AI, billed per member.",
    updated: TODAY,
    art: "art-39",
    visual: "workspaces",
    docs: { label: "Workspaces and plans", href: "/help-center/workspaces-and-plans" },
    sections: [
      {
        id: "roles",
        title: "Roles",
        body: <p>One owner, admins who manage people and settings, members who can be limited to comment or view, and guests who see only what’s shared with them.</p>,
      },
      {
        id: "plans",
        title: "Plans per member",
        body: (
          <p>
            {TIER_NAMES.core} is {formatPrice(PRICES.core.month)}, {TIER_NAMES.pro} {formatPrice(PRICES.pro.month)} and {TIER_NAMES.pro_ai} {formatPrice(PRICES.pro_ai.month)} per member a month. Guests and pending invites are free. See <Link href="/pricing">pricing</Link>.
          </p>
        ),
      },
      {
        id: "separate",
        title: "Separate from your Personal",
        body: <p>Pages in a workspace stay with the workspace when someone leaves. Their Personal stays theirs.</p>,
      },
    ],
    faq: [
      { q: "Do guests take a seat?", a: "No. Guests and pending invitations are free on every plan." },
      { q: "How much storage does a workspace get?", a: `On Free it shares its owner’s ${gb(STORAGE_BYTES.free)}. On paid plans each member gets ${gb(STORAGE_BYTES.core)} on Core, ${gb(STORAGE_BYTES.pro)} on Pro or ${gb(STORAGE_BYTES.pro_ai)} on Pro AI.` },
    ],
    related: ["live-collaboration", "sharing", "vault"],
  },
  {
    // components/vault/* (Passwords, Health, ImportExport, ShareDialog), convex/vault*.ts.
    slug: "vault",
    name: "Vault",
    summary: "Passwords, 2FA codes, files and notes, always end-to-end encrypted.",
    title: "Vault: an encrypted password manager in Folevi",
    description: "Folevi Vault keeps passwords, 2FA codes, files and notes end-to-end encrypted. Import from 1Password or Bitwarden, check Health, share a team Vault.",
    h1: "A Vault for passwords, files and private notes",
    intro: "Keep passwords, 2FA codes, API keys and private files next to your work. The Vault is always end-to-end encrypted and opens with your own passcode.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-01",
    visual: "vault",
    sections: [
      {
        id: "items",
        title: "Passwords, codes, files and notes",
        body: <p>A password generator, live 2FA codes, and a clipboard that clears after 30 seconds. Files and secure notes sit in the same place.</p>,
      },
      {
        id: "health",
        title: "Health",
        body: <p>Health flags weak and reused passwords, passwords found in a known data breach, and keys about to expire.</p>,
      },
      {
        id: "import",
        title: "Bring your passwords",
        body: <p>Import a CSV from 1Password, Bitwarden, LastPass, Chrome, Safari or Firefox. Export an encrypted backup whenever you like.</p>,
      },
      {
        id: "team",
        title: "Team Vault and activity log",
        body: <p>A team Vault opens only for the people you add, and every action is written to a log nobody can edit. Share one item with a Vault link.</p>,
      },
    ],
    faq: [
      { q: "Can Folevi read my Vault?", a: "No. The Vault is always end-to-end encrypted and opens with a passcode only you know." },
      { q: "Can I import from another password manager?", a: "Yes. Folevi imports CSV exports from 1Password, Bitwarden, LastPass, Chrome, Safari and Firefox." },
    ],
    related: ["security-and-privacy", "app-lock", "team-workspaces"],
  },
  {
    slug: "security-and-privacy",
    name: "Security and privacy",
    summary: "Passkeys, two-step sign-in, optional end-to-end encryption, no trackers.",
    title: "Security and privacy for your notes",
    description: "Folevi offers passkeys, two-step sign-in and optional end-to-end encryption. It loads no trackers, and crash reports never include what you wrote.",
    h1: "How Folevi protects your notes",
    intro: "End-to-end encryption is one switch away, on every plan. Or keep notes off our servers entirely with the free apps.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-01",
    visual: "security",
    docs: { label: "Account security", href: "/help-center/account-security" },
    sections: [
      {
        id: "account",
        title: "Your account",
        body: <p>Sign in with a passkey, add an authenticator app, and sign out any device from Settings.</p>,
      },
      {
        id: "encryption",
        title: "End-to-end encryption",
        body: (
          <p>
            Turn it on in Settings → Privacy, for everything or for single folders and notes. See <Link href="/security#e2ee">how it works</Link>.
          </p>
        ),
      },
      {
        id: "trackers",
        title: "No trackers",
        body: <p>No ads and no third-party analytics. Crash reports never include note text, titles, file names or searches, and you can turn them off.</p>,
      },
    ],
    faq: [
      { q: "Is Folevi end-to-end encrypted?", a: "When you turn it on, in Settings → Privacy, on every plan. The Vault is always end-to-end encrypted." },
      { q: "Does Folevi use trackers?", a: "No. Folevi loads no ads and no third-party analytics or trackers." },
    ],
    related: ["vault", "app-lock", "notes-on-your-devices"],
  },
  {
    // apps/mac/Folevi/Services/MacAppLock.swift, apps/ios/ios/App/App/AppLock.swift.
    slug: "app-lock",
    name: "App lock",
    summary: "Lock Folevi with Face ID or Touch ID.",
    title: "Lock your notes with Face ID or Touch ID",
    description: "Lock the Folevi app on iPhone, iPad and Mac with Face ID or Touch ID. Your notes stay hidden, even in the app switcher, until you unlock it.",
    h1: "Lock Folevi with Face ID or Touch ID",
    intro: "Turn on the lock and Folevi hides your notes whenever you leave it. Coming back asks for Face ID, Touch ID or your device passcode.",
    plans: "Free in the Mac, iPhone and iPad apps.",
    updated: TODAY,
    art: "art-01",
    visual: "lock",
    docs: { label: "Account security", href: "/help-center/account-security" },
    sections: [
      {
        id: "when",
        title: "When it locks",
        body: <p>Pick how long Folevi waits before it asks again: right away, or after 1, 5 or 15 minutes on iPhone and iPad. On the Mac it also locks when the Mac sleeps or locks.</p>,
      },
      {
        id: "hidden",
        title: "Hidden in the app switcher",
        body: <p>A cover hides the note while Folevi is in the background, so the app switcher never shows it.</p>,
      },
    ],
    faq: [{ q: "Is the lock setting synced?", a: "No. It stays on that device only and never reaches Folevi’s servers." }],
    related: ["vault", "security-and-privacy", "iphone-and-ipad"],
  },
  {
    slug: "import-and-export",
    name: "Import and export",
    summary: "Bring notes from Notion, Evernote, Obsidian and Apple Notes.",
    title: "Import from Notion, Evernote and Apple Notes",
    description: "Import into Folevi from Notion, Evernote, Obsidian, Apple Notes, Word, HTML and Markdown. Export a page as Markdown, HTML or PDF, or all as a ZIP.",
    h1: "Bring your notes in, take them anywhere",
    intro: "Import from the apps you use now, and export one page or everything, on every plan.",
    plans: EVERY_PLAN,
    updated: TODAY,
    art: "art-09",
    visual: "export",
    docs: { label: "Import and export", href: "/help-center/import-and-export" },
    sections: [
      {
        id: "import",
        title: "Import",
        body: <p>Markdown and Obsidian vaults, a Notion ZIP, Evernote .enex, Word .docx, HTML and CSV. On the Mac, Apple Notes comes across with folders, tags, attachments and dates, and you can import again without duplicates.</p>,
      },
      {
        id: "export",
        title: "Export",
        body: <p>Any page as Markdown, HTML or PDF, or everything as one ZIP of Markdown files and attachments.</p>,
      },
    ],
    faq: [
      { q: "Can I import from Apple Notes?", a: "Yes, in the Mac app, with folders, tags, attachments and original dates." },
      { q: "Can I export everything?", a: "Yes, on every plan, as a ZIP of Markdown files with their attachments." },
    ],
    related: ["email-and-web-clipper", "version-history", "notes-on-your-devices"],
  },
  {
    // convex/emailNotes.ts (n-<token>@folevi.com, up to 5 more senders, DMARC), apps/clipper.
    slug: "email-and-web-clipper",
    name: "Email in and web clipper",
    summary: "Email notes to Folevi, and clip web pages to your Inbox.",
    title: "Email to Folevi and the web clipper",
    description: "Forward an email to your private Folevi address and it becomes a note. Clip an article or a selection from Chrome or Edge straight to your Inbox.",
    h1: "Send email and web pages to Folevi",
    intro: "Forward a receipt or a booking to your private address, or clip the article you’re reading. Both land in your Inbox as clean notes.",
    plans: "Every plan, with a Folevi account.",
    updated: TODAY,
    art: "art-41",
    visual: "capture",
    docs: { label: "Email to Folevi", href: "/help-center/email-to-folevi" },
    sections: [
      {
        id: "email",
        title: "Your private address",
        body: <p>Mail from your account’s address, and up to five more you allow, becomes a note in Personal or a workspace you pick. Make a new address any time and the old one stops working.</p>,
      },
      {
        id: "clipper",
        title: "The web clipper",
        body: (
          <p>
            Save the whole article or just your selection from Chrome or Edge. See the <Link href="/help-center/web-clipper">web clipper guide</Link>.
          </p>
        ),
      },
    ],
    faq: [{ q: "Which browsers does the web clipper support?", a: "Chrome and Edge." }],
    related: ["import-and-export", "connected-apps", "tasks"],
  },
  {
    // convex/mcpServer.ts, convex/restApiServer.ts, convex/webhooks.ts, profiles.reviewAppEdits (convex/mcp.ts).
    slug: "connected-apps",
    name: "Connected apps",
    summary: "MCP server, REST API and webhooks, with edits you can review.",
    title: "Folevi MCP server, REST API and webhooks",
    description: "Connect AI apps to Folevi through its MCP server, build on the REST API and get signed webhooks. Edits from apps can wait for your review first.",
    h1: "Connect Folevi to your other apps",
    intro: "Let an AI app read and write your notes over MCP, script Folevi with the REST API, and hear about changes through webhooks.",
    plans: "Every plan, with a Folevi account.",
    updated: TODAY,
    art: "art-11",
    visual: "connected",
    docs: { label: "Connected apps", href: "/help-center/connected-apps" },
    sections: [
      {
        id: "mcp",
        title: "MCP server",
        body: <p>Connect an AI app that supports MCP, and approve what it may do on the consent screen.</p>,
      },
      {
        id: "api",
        title: "REST API and webhooks",
        body: (
          <p>
            Make tokens for the <Link href="/help-center/rest-api">REST API</Link>, and add up to five <Link href="/help-center/webhooks">webhooks</Link> signed with a secret only you see.
          </p>
        ),
      },
      {
        id: "review",
        title: "Review edits first",
        body: <p>Turn on review and an app’s changes to your notes wait in Changes until you approve them.</p>,
      },
    ],
    faq: [{ q: "Can a connected app change my notes without asking?", a: "Not if you turn on review. Its edits then wait in Changes until you approve them." }],
    related: ["email-and-web-clipper", "live-collaboration", "ai-notes"],
  },
  {
    // apps/ios/ios/App (Widgets, ShareExtension, AppAndWidgets/Intents.swift, Native/FoleviShortcuts.swift).
    slug: "iphone-and-ipad",
    name: "iPhone and iPad",
    summary: "Widgets, Control Center, Save to Folevi, Siri and Shortcuts.",
    title: "Folevi for iPhone and iPad: widgets and Siri",
    description: "Folevi for iPhone and iPad is free, with Today and Lock Screen widgets, a Control Center button, Save to Folevi, Siri and Shortcuts, and a scanner.",
    h1: "Folevi on iPhone and iPad",
    intro: "A free app for iOS and iPadOS 26 or later. Add tasks without opening it, and save anything to Folevi from the share sheet.",
    plans: "Free, with no account. Requires iOS or iPadOS 26 or later.",
    updated: TODAY,
    art: "art-13",
    visual: "iphone",
    docs: { label: "The apps and notes on your devices", href: "/help-center/apps-and-local-notes" },
    sections: [
      {
        id: "widgets",
        title: "Widgets and Control Center",
        body: <p>Today, Recent notes, Quick Add and Lock Screen widgets, and a Quick Add Task button in Control Center.</p>,
      },
      {
        id: "share",
        title: "Save to Folevi, Siri and Shortcuts",
        body: <p>Save to Folevi from the share sheet in any app. Ask Siri or build a Shortcut, and find notes in Spotlight.</p>,
      },
      {
        id: "more",
        title: "Scanner, reminders and iPad",
        body: <p>Scan paper into a note. Reminders have Done and Snooze buttons, and iPad has a sidebar and tabs.</p>,
      },
    ],
    faq: [{ q: "Is the iPhone app free?", a: "Yes. It’s free with every feature, and it syncs through your own iCloud Drive, Dropbox or Google Drive with no account." }],
    related: ["notes-on-your-devices", "app-lock", "recurring-tasks"],
  },
  {
    // apps/web/src/lib/spelling/languages.ts, editor/predict.ts.
    slug: "spell-check",
    name: "Spell check and prediction",
    summary: `Spell check in ${SPELL_LANGUAGES.length} languages, and the next word on Tab.`,
    title: "Spell check and next-word prediction",
    description: `Folevi checks spelling in ${SPELL_LANGUAGES.length} languages as you write, offline and on your device, and predicts the next word: press Tab to take it. In every app, on every plan.`,
    h1: "Spell check and Tab prediction",
    intro: "Folevi’s own checker underlines what looks wrong and offers the next word in gray. It runs on your device and never changes a word for you.",
    plans: `${EVERY_PLAN} Also in the free apps with no account.`,
    updated: TODAY,
    art: "art-04",
    visual: "spelling",
    docs: { label: "Writing settings", href: "/help-center/writing-settings" },
    sections: [
      {
        id: "spelling",
        title: `${SPELL_LANGUAGES.length} languages`,
        body: <p>{SPELL_LANGUAGES.join(", ")}. Each line is checked in its own language, so one note can mix them.</p>,
      },
      {
        id: "prediction",
        title: "The next word, on Tab",
        body: (
          <p>
            A small model on your device learns from your notes. Press <Kbd>Tab</Kbd> to take a word, or <Kbd>Esc</Kbd> to dismiss it.
          </p>
        ),
      },
    ],
    faq: [{ q: "Does spell check work offline?", a: "Yes. The checker and dictionaries run on your device, so nothing you write is sent anywhere to be checked." }],
    related: ["blocks", "ai-notes", "offline-notes"],
  },
];

export const featurePath = (slug: string) => `/features/${slug}`;

export function featureBySlug(slug: string): Feature | undefined {
  return FEATURES.find((f) => f.slug === slug);
}
