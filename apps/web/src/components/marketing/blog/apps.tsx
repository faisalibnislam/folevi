import Link from "next/link";
import { MONTHLY_CREDITS, STORAGE_BYTES, TIER_NAMES } from "@/lib/plans";
import { APP_STORE_URL, IOS_REQUIREMENT, MAC_DOWNLOAD_URL, MAC_REQUIREMENT } from "../site";
import { Kbd } from "../ui";
import { BLOG_AUTHOR, Table, gb, type BlogPost } from "./shared";
import { CrashReportsCard, DesktopShortcutCard, ImportPicture, LibraryShot, QuickNotePicture, Shot, WhereNotesLive, thumb } from "./pictures";
import { PhoneExtrasPicture, SplitPicture, SyncPlacesPicture } from "../features/NewPictures";
import { PanesMock, PhoneWidgetsMock, TabsMock } from "../help/figures";

/*
 * Posts about the apps themselves. Facts: CHANGELOG.md (1.4.44 native Mac look, 1.2.04 joined notes, 1.9.80 to
 * 1.9.91), components/app/NotePanes.tsx and lib/app/tabs.tsx (MAX_PANES), components/app/FloatNote.tsx,
 * components/marketing/content/docs.tsx (apps-and-local-notes), apps/ios widgets (Today, Recent notes, Quick add,
 * QuickAddTaskControl) and site.ts for the requirements.
 */

export const APP_POSTS: BlogPost[] = [
  {
    slug: "folevi-1-9-releases",
    keyword: "folevi update",
    title: "Folevi 1.9: what changed from 1.9.80 to 1.9.91",
    description: "Folevi 1.9.80 to 1.9.91: free apps and new Folevi Cloud plans, your own AI key, a new Home, the Mac menu bar note, Apple Notes import fixes and crash reports.",
    excerpt: "Twelve releases in five days. The apps became free, Foli AI took your own key, Home was redesigned and the Mac got a menu bar note.",
    published: "2026-12-02",
    updated: "2026-12-02",
    author: BLOG_AUTHOR,
    tags: ["Releases"],
    related: ["menu-bar-quick-note-on-mac", "what-folevi-crash-reports-collect"],
    thumbnail: thumb("art-41", 560, () => <QuickNotePicture />),
    body: () => (
      <>
        <p>
          Folevi 1.9 ran from version 1.9.80 on 28 November to 1.9.91 on 1 December 2026. The big changes were free apps with new Folevi Cloud plans, Foli AI on your own AI key, a new Home and a quick note in the Mac menu bar. The rest were fixes, mostly on iPhone.
        </p>

        <h2 id="free">Free apps and new plans (1.9.80)</h2>
        <p>
          Every Folevi app is free, and you pay only if you want Folevi Cloud. The plans are {TIER_NAMES.free}, {TIER_NAMES.core}, {TIER_NAMES.pro} and {TIER_NAMES.pro_ai}, with no device limit on any of them and credit packs on all four. The <Link href="/pricing">pricing page</Link> has the numbers.
        </p>
        <p>
          The same release let Foli AI run on your own Anthropic, OpenAI or Google Gemini key on every plan, with no credits used, and added a switch that turns Foli AI off for a whole workspace. <Link href="/blog/bring-your-own-ai-key-to-your-notes">Bring your own AI key</Link> has the details.
        </p>

        <h2 id="home">A new Home and a search in Settings (1.9.82)</h2>
        <p>
          Home now has At a glance, Today, My tasks, Foli DNA and Catch me up, and Customize lets you arrange the sections. Settings got a search box, and you can also ask Foli AI to find a setting. In 1.9.89 the Foli DNA card on Home became a small live map of the week’s notes and their links.
        </p>

        <h2 id="menu-bar">The Mac menu bar note (1.9.81 to 1.9.90)</h2>
        <p>
          The Mac app got a quick note under its menu bar icon, opened with <Kbd>⌥Space</Kbd> from any app. Later releases made saving reliable, added a searchable folder picker, screenshots you can drag out as PNGs, and an overlay that highlights the window under the pointer. <Link href="/blog/menu-bar-quick-note-on-mac">The menu bar quick note</Link> walks through it.
        </p>

        <h2 id="apple-notes">Apple Notes import (1.9.87)</h2>
        <p>
          On the Mac, importing from Apple Notes now brings in every picture and attachment, shows its progress, and skips notes that haven’t changed when you import again. Notes you changed in Apple Notes are updated, and a page you edited in Folevi keeps your text.
        </p>
        <Shot art="art-30" motion="list" label="Settings, Import and export: an Apple Notes import has brought in 3 pages, listed as they arrive.">
          <ImportPicture />
        </Shot>

        <h2 id="iphone">iPhone fixes (1.9.84 to 1.9.89)</h2>
        <ul>
          <li>The keyboard can always be put away, with Done above it or a round button that floats over the keys.</li>
          <li>The tab bar at the bottom always stays in view.</li>
          <li>Templates lists the built-in templates again, and screen titles line up with Tasks.</li>
        </ul>

        <h2 id="lighter">Lighter on memory (1.9.88 and 1.9.89)</h2>
        <p>
          The Mac, iPhone and iPad apps do less in the background and hold fewer pages in memory. Pictures are compressed to WebP on your device before they upload; PNGs and GIFs keep every pixel.
        </p>

        <h2 id="crash">Crash reports (1.9.91)</h2>
        <p>
          The web, Mac, iPhone and iPad apps now send crash and error reports. They never include your notes, titles, file names or searches, and each device has a switch to turn them off. <Link href="/blog/what-folevi-crash-reports-collect">What Folevi’s crash reports collect</Link> lists exactly what goes out.
        </p>
        <Shot art="art-01" motion="settings" label="Settings, Privacy: the Send crash reports switch, turned on.">
          <CrashReportsCard on />
        </Shot>
        <p>
          Every release is on the <Link href="/changelog">changelog</Link>. The apps update themselves; if you don’t have them yet, they’re on the <Link href="/downloads">downloads page</Link>.
        </p>
      </>
    ),
  },
  {
    slug: "menu-bar-quick-note-on-mac",
    keyword: "mac menu bar notes app",
    title: "A quick note in the Mac menu bar, with screenshots",
    description: "Folevi for Mac has a quick note in the menu bar: press Option-Space in any app, write, add a screenshot, and save it to Drafts or a folder. The app is free and needs no account.",
    excerpt: "Press ⌥Space in any app, write a few lines, add a screenshot if you like, and save. The note lands in Drafts or the folder you pick.",
    published: "2026-11-30",
    updated: "2026-11-30",
    author: BLOG_AUTHOR,
    tags: ["Mac", "Apps"],
    related: ["free-notes-app-for-mac", "folevi-1-9-releases"],
    thumbnail: thumb("art-30", 560, () => <QuickNotePicture />),
    body: () => (
      <>
        <p>
          Folevi for Mac puts a quick note under its menu bar icon. Press <Kbd>⌥Space</Kbd> in any app, type, and press <Kbd>⌘Return</Kbd> to save it as a note in Drafts or in the folder you choose.
        </p>
        <p>The note is a real Folevi note, written in the same editor as the main window, so checklists, headings and links all work there.</p>

        <h2 id="open">Opening it</h2>
        <p>
          Click the Folevi icon in the menu bar, or press <Kbd>⌥Space</Kbd> wherever you are. The panel drops down from the icon. Its first line becomes the note’s title when you save.
        </p>
        <Shot art="art-41" motion="settings" label="Settings, Desktop app: the menu bar note opens with Option Space.">
          <DesktopShortcutCard />
        </Shot>

        <h2 id="save">Saving, and where the note goes</h2>
        <Table
          label="Quick note shortcuts"
          head={["Shortcut", "What it does"]}
          rows={[
            [<Kbd key="s">⌘Return</Kbd>, "Saves the note to Drafts, or to the folder shown in Saves to."],
            [<Kbd key="t">⇧⌘Return</Kbd>, "Adds the text as a task instead of a note."],
            [<Kbd key="c">⇧⌘5</Kbd>, "Takes a screenshot and keeps it with the note."],
          ]}
        />
        <Shot art="art-30" motion="type" label="The menu bar note open under its icon, saving to Personal, Drafts, while a line is typed.">
          <QuickNotePicture />
        </Shot>
        <p>
          Saves to is a small picker you can search. It shows your spaces as tabs, the places you picked recently, and each space’s Drafts and folders. Type to search folders in every space, use the arrow keys, and press Return. After a save, Open takes you to the note and Undo takes it back.
        </p>

        <h2 id="screenshots">Screenshots</h2>
        <p>
          There’s one screenshot mode. Click a window, drag across an area, or press Return for the whole display. The window under the pointer gets a blue rounded highlight, and the pointer turns into a camera, much as it does in macOS.
        </p>
        <p>
          A screenshot in the note can be dragged out to Finder or another app as a full-size PNG. Click it for Quick Look, or right-click to copy, save or remove it.
        </p>

        <h2 id="pin">Keeping it open</h2>
        <p>
          Pin the panel to keep it on top while you work in another app, or open the note as a full window. When you put the panel away, it rests, and Folevi closes its hidden page a minute later, so it doesn’t sit in memory.
        </p>

        <h2 id="get">Getting it</h2>
        <p>
          The quick note is in Folevi for Mac, which is free with no account. <a href={MAC_DOWNLOAD_URL}>Download it</a> ({MAC_REQUIREMENT}), or read more about the app in <Link href="/blog/free-notes-app-for-mac">a free notes app for Mac</Link>. Every shortcut is listed in the Help Center under <Link href="/help-center/keyboard-shortcuts">keyboard shortcuts</Link>.
        </p>
      </>
    ),
  },
  {
    slug: "free-notes-app-for-mac",
    keyword: "free notes app for mac",
    title: "A free notes app for Mac, with no account",
    description: "Folevi for Mac is a free notes app with every feature and no account. Your notes sync through iCloud Drive, Dropbox or Google Drive, or stay on your Mac.",
    excerpt: "Folevi for Mac is free, with every feature, and you don’t need an account. Your notes live in a folder you choose.",
    published: "2026-11-29",
    updated: "2026-11-29",
    author: BLOG_AUTHOR,
    tags: ["Mac", "Apps"],
    related: ["menu-bar-quick-note-on-mac", "sync-notes-with-icloud-drive"],
    thumbnail: thumb("art-13", 560, () => <SyncPlacesPicture />),
    body: () => (
      <>
        <p>
          Folevi for Mac is free, includes every feature, and doesn’t ask you to make an account. Open it, choose <strong>Keep notes on my devices</strong>, pick where your notes live, and start writing.
        </p>

        <h2 id="where">Where your notes live</h2>
        <p>Your library is a folder of files, one per note, in a place you pick:</p>
        <ul>
          <li><strong>iCloud Drive</strong>, so the same notes are on your iPhone and iPad.</li>
          <li><strong>Dropbox</strong>, where Folevi uses only its own folder, Apps › Folevi.</li>
          <li><strong>Google Drive</strong>, where Folevi only sees the files it makes.</li>
          <li><strong>Any folder</strong> on your Mac, including one another sync app looks after.</li>
          <li><strong>This Mac only</strong>, if you’d rather the notes never left it.</li>
        </ul>
        <Shot art="art-13" motion="pick" label="Where should your notes live? Keep notes on my devices is chosen, then Sync with iCloud among the five places a library can live.">
          <WhereNotesLive />
        </Shot>
        <p>
          Folevi’s servers never see these notes. You can add a passphrase so the synced copy is encrypted, and move the library to another place later from Settings → Library. The Help Center article on <Link href="/help-center/apps-and-local-notes">the apps and notes on your devices</Link> has every option.
        </p>

        <h2 id="mac">Made for macOS</h2>
        <p>
          The app follows macOS: tabs in the title bar like Finder, Liquid Glass controls and the system font, with notes keeping their own fonts. It also works with the rest of the Mac:
        </p>
        <ul>
          <li>A quick note in the menu bar, opened with <Kbd>⌥Space</Kbd> from any app (<Link href="/blog/menu-bar-quick-note-on-mac">more on that</Link>).</li>
          <li>Spotlight, Shortcuts, Services and the Share menu.</li>
          <li>Import from Apple Notes, with attachments, tags and the original dates.</li>
          <li>Quick Look for files, text recognition in pictures, and call recording.</li>
          <li>Touch ID to lock the app.</li>
        </ul>

        <h2 id="what">What you can write</h2>
        <p>
          A note is made of blocks: headings, checklists, toggles, callouts, code, tables, databases, flowcharts, mind maps, whiteboards and more. Checklist items are tasks with dates and reminders, and they show up in Today. You can open up to three notes side by side in one tab (<Link href="/blog/split-view-for-notes">split view</Link>).
        </p>
        <p>
          Foli AI works on Apple’s on-device model, or on your own OpenAI, Anthropic or Google key, straight from your Mac. It uses no credits. See <Link href="/blog/on-device-ai-notes">on-device AI for your notes</Link>.
        </p>

        <h2 id="account">When an account helps</h2>
        <p>
          A Folevi account adds things that need a server: the web app, sharing and public pages, comments with other people, team workspaces, email to Folevi and the web clipper. {TIER_NAMES.free} costs nothing and includes {gb(STORAGE_BYTES.free)} and {MONTHLY_CREDITS.free} AI credits a month. Paid plans are on the <Link href="/pricing">pricing page</Link>. You can also run your own <Link href="/server">Folevi Server</Link> instead.
        </p>

        <h2 id="get">Download</h2>
        <p>
          <a href={MAC_DOWNLOAD_URL}>Download Folevi for Mac</a>, open it and drag Folevi to Applications. It updates itself. {MAC_REQUIREMENT}. Other platforms are on the <Link href="/downloads">downloads page</Link>.
        </p>
      </>
    ),
  },
  {
    slug: "free-notes-app-for-iphone-and-ipad",
    keyword: "free notes app for iphone and ipad",
    title: "A free notes app for iPhone and iPad, with widgets",
    description: "Folevi for iPhone and iPad is free with no account. Notes sync through iCloud Drive, Dropbox or Google Drive, with widgets, Siri, Face ID and a scanner.",
    excerpt: "Folevi for iPhone and iPad is free and needs no account. It has Home Screen and Lock Screen widgets, a share extension, Siri and a document scanner.",
    published: "2026-11-27",
    updated: "2026-11-27",
    author: BLOG_AUTHOR,
    tags: ["iPhone and iPad", "Apps"],
    related: ["free-notes-app-for-mac", "sync-notes-with-icloud-drive"],
    thumbnail: thumb("art-13", 800, () => <PhoneExtrasPicture />),
    body: () => (
      <>
        <p>
          Folevi for iPhone and iPad is a free notes app on the App Store, and it works without an account. Choose where your notes live the first time you open it, and they stay in that place, synced by iCloud Drive, Dropbox or Google Drive, or kept on the device.
        </p>

        <h2 id="where">Where your notes live</h2>
        <ul>
          <li><strong>iCloud Drive</strong>: the same notes on every iPhone, iPad and Mac signed in to your iCloud account.</li>
          <li><strong>Dropbox</strong> or <strong>Google Drive</strong>: sign in once, and Folevi keeps to its own folder.</li>
          <li><strong>Any folder</strong> the Files app offers, such as one in OneDrive.</li>
          <li><strong>This device only</strong>, with sync available later.</li>
        </ul>
        <Shot art="art-13" motion="pick" label="The library setup with Sync with iCloud chosen.">
          <LibraryShot place="icloud" />
        </Shot>
        <p>Folevi’s servers never see these notes. A passphrase can encrypt the synced copy.</p>

        <h2 id="widgets">Widgets and shortcuts</h2>
        <ul>
          <li>Widgets for Today, Recent notes and Quick add, on the Home Screen and the Lock Screen.</li>
          <li>Quick Add Task in Control Center.</li>
          <li>Save to Folevi in the share sheet, to keep something from another app as a note.</li>
          <li>Siri and Shortcuts, and Spotlight search for your notes.</li>
          <li>Notifications for task reminders, with Done and Snooze.</li>
        </ul>
        <Shot art="art-41" motion="rise" label="The Today, Quick add and Recent notes widgets.">
          <PhoneWidgetsMock />
        </Shot>

        <h2 id="write">Writing on a phone</h2>
        <p>
          The editor is the same one as on the Mac and the web, so a note looks the same everywhere. Scan paper documents with the camera, record audio into a note, and lock the app with Face ID or Touch ID. On iPad, Folevi has a sidebar and tabs, and it works in Split View and Stage Manager.
        </p>

        <h2 id="ai">Foli AI on the device</h2>
        <p>
          On iPhones and iPads with Apple Intelligence, Foli AI can run on Apple’s on-device model. You can also add your own OpenAI, Anthropic or Google key, kept in the Keychain. Either way it uses no credits, and your notes don’t pass through Folevi. More in <Link href="/blog/on-device-ai-notes">on-device AI for your notes</Link>.
        </p>

        <h2 id="account">If you want an account</h2>
        <p>
          A Folevi account adds the web app, sharing, public pages and team workspaces. {TIER_NAMES.free} is free with {gb(STORAGE_BYTES.free)} of storage, and the other plans are on the <Link href="/pricing">pricing page</Link>.
        </p>

        <h2 id="get">Get it</h2>
        <p>
          <a href={APP_STORE_URL}>Folevi on the App Store</a>. {IOS_REQUIREMENT}. The Mac app is on the <Link href="/downloads">downloads page</Link>, and the Help Center explains <Link href="/help-center/apps-and-local-notes">notes on your devices</Link> in full.
        </p>
      </>
    ),
  },
  {
    slug: "split-view-for-notes",
    keyword: "notes side by side split view",
    title: "Split view for notes: up to three side by side",
    description: "Open two or three Folevi notes side by side in one tab, resize them with snapping, and float a note on top of other apps. On the web and in the Mac app.",
    excerpt: "Join up to three notes in one tab, drag the gaps to resize them, or float a single note above your other windows.",
    published: "2026-11-18",
    updated: "2026-11-18",
    author: BLOG_AUTHOR,
    tags: ["Writing", "Mac"],
    related: ["free-notes-app-for-mac", "databases-for-personal-planning"],
    thumbnail: thumb("art-39", 900, () => <SplitPicture />),
    body: () => (
      <>
        <p>
          Folevi can show up to three notes side by side in a single tab. On the web and in the Mac app, click <strong>Join a note</strong> at the right edge of a note and pick the one to put beside it.
        </p>
        <p>It helps when you write from a source, compare two drafts, or keep a checklist open while you work through a spec.</p>

        <h2 id="join">Joining notes</h2>
        <p>
          The Join button sits at the right edge of the note. Pick a note and it opens in a new pane beside the last one. Do it again for a third. Each pane is a full note with its own scroll position, and the one you’re typing in owns the page sidebar and the keyboard shortcuts.
        </p>
        <Shot art="art-39" motion="rise" label="Two joined notes, Trip plan and Packing list, with the plus that joins a third.">
          <PanesMock titles={["Trip plan", "Packing list"]} />
        </Shot>

        <h2 id="resize">Resizing and rearranging</h2>
        <ul>
          <li>Drag the gap between two panes to resize them. They snap to equal widths, thirds and halves.</li>
          <li>Hold <Kbd>⌥</Kbd> while dragging to size them freely, and double-click the gap to make them equal again.</li>
          <li>Drag a pane by its bar to change the order.</li>
          <li>On a narrow window, a pane folds into a slim spine with its icon and title. Click it to bring it back.</li>
        </ul>
        <p>Unjoin, in the gap between two panes, splits them back into separate tabs. It asks first, since the gap is easy to click by accident.</p>

        <h2 id="tabs">Tabs around it</h2>
        <p>
          Joined notes live in one tab, so the tab strip stays short. Pin a tab to keep it at the start of the strip, rest the pointer on a tab to preview its page, and open Tab Overview with <Kbd>⇧⌘\</Kbd> to see every tab at once.
        </p>
        <Shot art="art-39" motion="rise" label="The tab strip with Inbox pinned and Trip plan open.">
          <TabsMock tabs={["Inbox", "Trip plan", "Q1 goals"]} active={1} pinned={0} />
        </Shot>

        <h2 id="float">Floating one note</h2>
        <p>
          For writing beside another app, float a note instead. Right-click its tab and choose Float this note. It opens in a compact window with its title and text, a button to keep it on top, and Open in main window. Edits sync like any other.
        </p>

        <h2 id="where">Where it works</h2>
        <p>
          Joined notes and floating notes are in the web app and Folevi for Mac. On iPad, Folevi works alongside other apps in Split View and Stage Manager. The Mac app is free on the <Link href="/downloads">downloads page</Link>, and the rest of the editor is in <Link href="/features/blocks">blocks and the / menu</Link>.
        </p>
      </>
    ),
  },
];
