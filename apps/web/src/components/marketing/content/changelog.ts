/*
 * Release notes, newest first. The changelog page renders them, each release is an Article in its
 * structured data, and the newest date is the changelog's lastModified in the sitemap.
 */
export type Release = {
  version: string;
  name: string;
  /** YYYY-MM-DD */
  date: string;
  label: string;
  intro: string;
  groups: Array<{ title: string; items: string[] }>;
};

export const RELEASES: Release[] = [
  {
    version: "1.15.98",
    name: "Open the Vault with a passcode or a touch",
    date: "2026-12-30",
    label: "December 30, 2026",
    intro: "The Vault opens with just your passcode, or with Touch ID on a Mac.",
    groups: [
      {
        title: "Vault",
        items: [
          "A new device asks only for your passcode, with no approval, passphrase or recovery key first",
          "The Vault opens as soon as you type the last digit",
          "On a Mac with Touch ID, your fingerprint opens the Vault. Turn it on when Folevi asks, or in the Vault’s Settings",
        ],
      },
      {
        title: "Apps and the API",
        items: ["Apps can connect to the REST API with an Allow button, set up webhooks, and make notes from templates"],
      },
      {
        title: "Fixed",
        items: [
          "Changing a workspace’s logo or name, or your profile picture, no longer waits forever when the connection drops",
          "Float this note works in Chrome again",
        ],
      },
    ],
  },
  {
    version: "1.14.98",
    name: "A new Mac download window",
    date: "2026-12-27",
    label: "December 27, 2026",
    intro: "The Mac download has a new look, and lists and menus on the web have a round of fixes.",
    groups: [
      {
        title: "On the Mac",
        items: ["The download opens to a new window: the Irises painting, with a note that shows where to drag Folevi"],
      },
      {
        title: "Fixed on the web",
        items: [
          "All notes and Drafts no longer say they’re empty while they load in a new browser",
          "Foli DNA says when your unlinked notes are hidden and lets you show them",
          "The Saves to list on Home closes with Escape and follows the arrow keys",
          "Faint text is easier to read, the folder arrow is easier to click, and the week calendar scrolls from the keyboard",
        ],
      },
    ],
  },
  {
    version: "1.14.97",
    name: "Apps can edit your notes",
    date: "2026-12-26",
    label: "December 26, 2026",
    intro: "Claude, ChatGPT, other connected apps and your own scripts can now edit and organize notes, if you allow it.",
    groups: [
      {
        title: "New for connected apps and the API",
        items: [
          "Edit or rewrite a note, tag it, move it, archive it, copy it, or move it to Trash and back",
          "Create, change and delete folders and subfolders",
          "Add pictures and files, from a link or by uploading them",
          "Go back to an earlier version of a note, and read, write and resolve comments",
          "Ask to publish a note or invite someone, which always waits in Changes until you accept it",
        ],
      },
      {
        title: "You decide",
        items: [
          "Two new permissions, Edit and Share: apps and tokens you already connected have neither until you connect them again",
          "Turn on Ask me before changes are made to existing notes, and edits and deletions wait in Changes with the lines before and after",
          "A version is saved before an app changes a note's text, and notes it deletes go to Trash",
        ],
      },
      {
        title: "Better on the Mac",
        items: ["Settings, Connected apps shows what each app and token may do, and what it did"],
      },
    ],
  },
  {
    version: "1.13.97",
    name: "A tidier Mac app",
    date: "2026-12-25",
    label: "December 25, 2026",
    intro: "Every screen of the Mac app now has the same look, and dragging works again on macOS 27.",
    groups: [
      {
        title: "Better on the Mac",
        items: [
          "One typeface and one bar on every page, with the content lined up under it in windows of any width",
          "Note cards, folder icons and page tops are easy to read in dark mode",
          "Reworked Tasks, Calendar, Columns, search, Settings, Foli AI, Foli DNA, Vault and side panel",
          "Times follow your Mac's 12 or 24 hour setting",
        ],
      },
      {
        title: "Fixed on the Mac",
        items: [
          "Drag notes onto folders and Bookmarks, and tasks onto another day or hour",
          "Tabs no longer run over the window's buttons",
          "Dialogs and menus no longer stay on top of other apps",
          "Command-F on a list goes to that list's filter",
          "The calendar shows events in the last weeks of short months, and a link to a day opens that day",
        ],
      },
      {
        title: "Fixed on the Mac and the web",
        items: [
          "Two windows typing in the same line keep both versions in a library on this device",
          "Unsent changes are kept when you're signed out unexpectedly",
          "Chinese and Japanese typed at the start of a bullet stay, and right-to-left lines run from the right",
          "The setup key of a Vault item shared with you stays hidden until you press Show",
        ],
      },
    ],
  },
  {
    version: "1.13.96",
    name: "The Mac app catches up with the web",
    date: "2026-12-23",
    label: "December 23, 2026",
    intro: "Upload a workspace logo from the Mac app, and use the web features it was missing.",
    groups: [
      {
        title: "New on the Mac",
        items: [
          "Workspace logos: upload, change or remove one in Settings, General",
          "A workspace's plan and storage, billing details, member and guest tools, and encryption settings",
          "Password, two-step verification, passkeys, sign-in methods and support requests in Settings",
          "Foli AI routines, a takeout file of your notes, and Keep my notes on this Mac",
          "Bulk actions and shared folders in Columns, search in all places, and Undo this change",
          "Foli AI can write in a note, read attached files, translate a whole note, and make quizzes and flashcards",
          "Vault import and export, and items other people shared with you",
        ],
      },
      {
        title: "Fixed on the Mac",
        items: [
          "Delete workspace and Delete account work again",
          "Saving a Vault note keeps its formatting",
          "First-run setup shows its choices again",
          "Webhooks show their signing secret and can send more than one event",
          "Long Foli AI and Vault actions no longer show an error while they're still running",
        ],
      },
    ],
  },
  {
    version: "1.12.96",
    name: "Moving notes in big libraries",
    date: "2026-12-22",
    label: "December 22, 2026",
    intro: "Move or copy notes opens right away, however many notes you have.",
    groups: [
      {
        title: "Mac, iPhone and iPad",
        items: [
          "Move or copy notes in the account menu no longer says Folevi is taking too long to answer",
          "A long move or copy no longer shows an error while it's still running",
          "On the Mac, the dialog says when there's no other place to move to",
        ],
      },
    ],
  },
  {
    version: "1.12.95",
    name: "Move and copy between workspaces",
    date: "2026-12-22",
    label: "December 22, 2026",
    intro: "Notes and folders can move or be copied between Personal and your workspaces, on the web, the Mac, iPhone and iPad.",
    groups: [
      {
        title: "Everywhere",
        items: [
          "Move or copy to workspace, in the menu of a note, a folder or a selection of notes",
          "A moved note keeps its links, comments, version history and sub-pages. Sharing ends when it moves",
          "Big folders finish in the background, and a notification says if some notes couldn't go",
        ],
      },
    ],
  },
  {
    version: "1.11.95",
    name: "Folevi's own tooltips on the Mac",
    date: "2026-12-21",
    label: "December 21, 2026",
    intro: "Buttons in the Mac window show Folevi's tooltip, and covers redraw faster when the Mac switches between light and dark.",
    groups: [
      {
        title: "Mac",
        items: [
          "Every button in the window shows Folevi's own tooltip, including the top bar and the tabs",
          "Built-in covers stay ready in memory, so they don't load again each time the window redraws",
          "Shorter, plainer wording in menus, dialogs and settings",
        ],
      },
      {
        title: "Web",
        items: [
          "Setting up the Vault for the first time no longer empties the form partway through",
        ],
      },
    ],
  },
  {
    version: "1.11.94",
    name: "A smoother Home on the Mac",
    date: "2026-12-15",
    label: "December 15, 2026",
    intro: "Home on the Mac opens without the pause some people saw, and Folevi Server is marked Coming soon while it's paused.",
    groups: [
      {
        title: "Mac",
        items: [
          "Home draws the dots behind its map as one repeated pattern, which fixes a hang when opening Home",
          "Folevi Server shows as Coming soon on the sign-in screen",
        ],
      },
      {
        title: "Sign-in",
        items: [
          "Sign-in limits count correctly when several requests arrive at once",
          "Fewer background errors while a page signs you in",
        ],
      },
    ],
  },
  {
    version: "1.11.93",
    name: "Columns on the Mac",
    date: "2026-12-13",
    label: "December 13, 2026",
    intro: "Folevi for Mac can show your sidebar, a list of notes and the open note side by side. Floating notes lose their title strip, and the note inspector gets a Related tab.",
    groups: [
      {
        title: "Columns",
        items: [
          "Choose Columns in the View menu, or under Note lists in Settings > Appearance, to keep a list of notes beside the one you’re writing",
          "The list is grouped by date, with your bookmarked notes first. You can filter it, sort it and drag its edge to resize it",
          "Cards and rows is still the default",
        ],
      },
      {
        title: "Notes",
        items: [
          "A floating note fills its whole window, and its title and buttons sit on the note itself",
          "Float This Note is in the right-click menu of a note and in ⌘K",
          "The inspector’s Related tab shows the notes linked to the open one and suggests others to link",
          "Foli AI in the inspector has three tabs: Write, Ask and Study, where you review the note’s flashcards",
        ],
      },
      {
        title: "Home and Tasks",
        items: [
          "Home shows the notes people share with you, and your templates",
          "Tasks are grouped under Overdue, Today, Upcoming and No date",
        ],
      },
    ],
  },
  {
    version: "1.10.93",
    name: "A native Mac app",
    date: "2026-12-06",
    label: "December 6, 2026",
    intro: "Folevi for Mac is rebuilt as a native app in the macOS 26 style, with a Liquid Glass title bar. Your notes and the editor are the same.",
    groups: [
      {
        title: "Tabs and search",
        items: [
          "Tabs sit in the title bar. Drag them to reorder, or hover over one for a preview",
          "The Home tab stays pinned, and Show All Tabs shows everything you have open",
          "⌘K opens a search window with a live preview of each note",
        ],
      },
      {
        title: "Notes",
        items: [
          "An inspector beside the note holds its style, format, inserts, Foli AI and outline. On narrow windows it floats over the note",
          "A note can float in its own window",
        ],
      },
      {
        title: "The rest of the app",
        items: [
          "The sidebar and Settings are native too, and you can drag the sidebar’s edge to resize it",
          "Folevi uses less memory in the background or when its window is hidden",
          "Dialogs stay open when the window switches between the phone and desktop layouts",
          "Switches that are off look off in dark mode",
        ],
      },
    ],
  },
  {
    version: "1.9.93",
    name: "A tidier iPad",
    date: "2026-12-03",
    label: "December 3, 2026",
    intro: "Folevi on iPad lines up with the web app: clear page headers, tabs that keep their names, and panels that fit above the keyboard.",
    groups: [
      {
        title: "iPad",
        items: [
          "The top bar always shows your tabs, Foli AI and New note when Folevi opens",
          "Folder and list pages show their name, with Filter, Sort and the view switch in one style",
          "The tab you’re on keeps its whole name; the other tabs make room for it",
          "Foli AI and Search fit above the on-screen keyboard",
          "Format shows every text style at once, and a note’s last lines scroll clear of its toolbar",
        ],
      },
      {
        title: "Mac and iPad",
        items: ["In List view, note titles stand out from their first lines and folder names line up"],
      },
    ],
  },
  {
    version: "1.9.92",
    name: "Find your server at home",
    date: "2026-12-02",
    label: "December 2, 2026",
    intro: "The Mac, iPhone and iPad apps find Folevi servers on your network, and the sidebar scrolls over your folders again.",
    groups: [
      {
        title: "Mac, iPhone and iPad",
        items: ["Signing in to your own server lists the servers on your network under On this network: pick yours instead of typing its address"],
      },
      {
        title: "Web and Mac",
        items: [
          "The sidebar scrolls with the pointer over your folders, so the last ones stay in reach",
          "While you drag a subfolder, Move to the top level stays in view at the bottom of the sidebar",
        ],
      },
      {
        title: "Mac",
        items: ["The download opens in a new Folevi installer window: drag Folevi to Applications"],
      },
    ],
  },
  {
    version: "1.9.91",
    name: "Crash reports",
    date: "2026-12-01",
    label: "December 1, 2026",
    intro: "Folevi sends crash and error reports so we can fix problems faster. They never include your notes, titles, file names or searches.",
    groups: [
      {
        title: "Web, Mac, iPhone and iPad",
        items: ["Turn crash reports off on each device with Send crash reports, in Settings > About (on the web, Settings > Privacy)"],
      },
    ],
  },
  {
    version: "1.9.90",
    name: "Sharper menu bar screenshots",
    date: "2026-11-29",
    label: "November 29, 2026",
    intro: "The menu bar note on Mac picks the right window for a screenshot, and the overlay looks like the one in macOS.",
    groups: [
      {
        title: "Mac",
        items: [
          "The screenshot overlay no longer dims the screen: the window under the pointer gets a blue highlight",
          "A window screenshot always takes the window on top",
        ],
      },
    ],
  },
  {
    version: "1.9.89",
    name: "Smaller pictures, a live Foli DNA",
    date: "2026-11-29",
    label: "November 29, 2026",
    intro: "Pictures are compressed on your device before they upload, and Home’s Foli DNA card is a live map of your week.",
    groups: [
      {
        title: "Everywhere",
        items: [
          "Foli DNA on Home shows this week’s notes and their links; hover or tap a dot to light its links",
          "Photos upload as WebP, so notes take less space; PNGs and GIFs keep every pixel",
        ],
      },
      {
        title: "Mac",
        items: ["Drag a menu bar screenshot out as a full-size PNG, or click it for Quick Look", "One screenshot mode: click a window, drag an area, or press Return for the whole display"],
      },
      {
        title: "iPhone",
        items: ["The hide-keyboard button floats above the keyboard", "The tab bar no longer disappears"],
      },
    ],
  },
  {
    version: "1.9.88",
    name: "Lighter on your devices",
    date: "2026-11-29",
    label: "November 29, 2026",
    intro: "Folevi for Mac, iPhone and iPad does less work in the background and keeps less in memory.",
    groups: [
      {
        title: "Mac, iPhone and iPad",
        items: [
          "The menu bar note rests when you aren’t using it",
          "Lists of notes and tasks redo less work when something changes",
          "Spinners stop when they’re off screen, and fewer pages and pictures stay in memory",
          "A library kept on the device is watched for changes, so it’s scanned less often",
        ],
      },
    ],
  },
  {
    version: "1.9.87",
    name: "Every Apple Notes attachment",
    date: "2026-11-28",
    label: "November 28, 2026",
    intro: "Importing from Apple Notes on the Mac brings in every picture and attachment, and importing again makes no duplicates.",
    groups: [
      {
        title: "Mac",
        items: [
          "Apple Notes import shows how many notes are done and about how long is left",
          "Importing again skips unchanged notes and updates the ones you changed in Notes",
          "Large attachments and attachments inside lists, tables and lines of text come in",
          "Pictures that imported as broken links import as pictures, and importing again repairs them",
        ],
      },
    ],
  },
  {
    version: "1.9.86",
    name: "Templates on iPhone",
    date: "2026-11-28",
    label: "November 28, 2026",
    intro: "On iPhone, Templates shows the built-in templates, the tab bar stays in view, and screen titles match Tasks.",
    groups: [
      {
        title: "iPhone",
        items: [
          "Templates lists the built-in templates, and tapping one starts a note in Drafts",
          "Large titles on the left across Home, Foli DNA and the other screens",
          "Customize on Home opens from the top bar, and Help and Reviews fit the screen",
        ],
      },
    ],
  },
  {
    version: "1.9.85",
    name: "Put the keyboard away",
    date: "2026-11-28",
    label: "November 28, 2026",
    intro: "On iPhone and iPad the keyboard can always be hidden.",
    groups: [
      {
        title: "iPhone and iPad",
        items: ["Done above the keyboard hides it, and so does scrolling or tapping an empty part of Home"],
      },
    ],
  },
  {
    version: "1.9.84",
    name: "A tidier iPhone Home",
    date: "2026-11-28",
    label: "November 28, 2026",
    intro: "Home on iPhone is tidier, and the Foli DNA card stays inside its edges on a phone.",
    groups: [
      {
        title: "iPhone",
        items: ["Customize is a pencil beside the title, and Save in the quick note is a round arrow", "Foli DNA note names stay inside the card on a phone, on the web too"],
      },
    ],
  },
  {
    version: "1.9.83",
    name: "A faster quick note",
    date: "2026-11-28",
    label: "November 28, 2026",
    intro: "The quick note in the Mac menu bar saves reliably, and choosing where it goes is quicker.",
    groups: [
      {
        title: "Mac",
        items: ["Saves to is a searchable picker with your spaces, recent places, Drafts and folders", "The quick note saves in a second or two, screenshot included"],
      },
    ],
  },
  {
    version: "1.9.82",
    name: "A new Home and Settings search",
    date: "2026-11-28",
    label: "November 28, 2026",
    intro: "A new Home and a search in Settings on the web, Mac, iPad and iPhone, and a quick note in the Mac menu bar.",
    groups: [
      {
        title: "Everywhere",
        items: [
          "Home has At a glance, Today, My tasks, Foli DNA and Catch me up, and Customize arranges them",
          "Search Settings, or ask Foli AI to find a setting",
          "Folder cards show the notes inside, and shadows match across every app",
        ],
      },
      {
        title: "Mac",
        items: ["Quick note from the menu bar or ⌥Space, from any app: save it as a note or a task, add a screenshot, or pin it on top"],
      },
    ],
  },
  {
    version: "1.9.81",
    name: "Menu bar note",
    date: "2026-11-28",
    label: "November 28, 2026",
    intro: "The Mac app gets a menu bar note: a real Folevi note you open from the menu bar or with ⌥Space.",
    groups: [
      {
        title: "Mac",
        items: ["New notes go to Drafts or a folder you pick", "Send the note to the main window with ⌘Return, or paste a screenshot with ⇧⌘5"],
      },
    ],
  },
  {
    version: "1.9.80",
    name: "Free apps and your own AI key",
    date: "2026-11-28",
    label: "November 28, 2026",
    intro: "Every Folevi app is free with every feature, and you pay only if you want Folevi Cloud. Foli AI can also run on your own OpenAI, Anthropic or Google key, on every plan.",
    groups: [
      {
        title: "Plans",
        items: [
          "Every app is free, with every feature and no account: Mac, Windows, Linux (Beta), iPhone, iPad, Android and the web app",
          "Folevi Cloud plans: Free with 500 MB and 30 AI credits a month, Core at $2 a month with 5 GB, Pro at $4 a month with 10 GB and 150 credits, and Pro AI at $10 a month with 25 GB and 450 credits",
          "Yearly plans cost ten months, and credit packs of 500 or 1,000 credits work on every plan",
          "No plan limits how many devices you use",
          "Foli AI works on every plan, and you can turn it off for yourself, or for a whole workspace in its Privacy settings",
        ],
      },
      {
        title: "Foli AI on your own key",
        items: [
          "Settings > Foli AI takes your own OpenAI, Anthropic or Google key, with a Test key button, on the web, Mac, iPhone and iPad",
          "Requests on your own key use no AI credits, and the usage card counts them as Your key",
          "Your key stays in your device’s secure storage, and Folevi uses it only for the request it goes with, never storing or logging it",
          "With end-to-end encryption on, your key syncs between your devices sealed, so Folevi’s servers can’t read it",
          "On a public computer the key stays in the tab’s memory only",
          "Works with your own Folevi Server too, even with the server’s AI turned off",
        ],
      },
      {
        title: "Everywhere",
        items: ["Every app, email and store listing names Space Cherries LLC as the company that runs Folevi"],
      },
    ],
  },
  {
    version: "1.8.80",
    name: "Arrange your sidebar",
    date: "2026-11-27",
    label: "November 27, 2026",
    intro: "The sidebar keeps the places you use most in view and the rest under More, and Customize sidebar lets you choose what goes where. On the web and the Mac.",
    groups: [
      {
        title: "Web and Mac",
        items: [
          "Shared with Me, Changes and Templates start under a More section, which remembers whether you left it open and opens for the page you’re on",
          "Right-click an item to move it into More or back onto the sidebar",
          "Customize sidebar shows or hides each item, reorders them by dragging or with Move up and Move down, and resets to the default",
          "Home and Drafts always stay on the sidebar",
          "Your sidebar layout follows your account, so a change on the Mac shows on the web, Windows and Linux too",
        ],
      },
    ],
  },
  {
    version: "1.8.79",
    name: "Spell check that knows English, and Writing settings on the Mac",
    date: "2026-11-26",
    label: "November 26, 2026",
    intro: "A spell check fix for the web and the Mac, a new Writing section in the Mac app’s Settings, and Folevi for Android as a download from folevi.com.",
    groups: [
      {
        title: "Web and Mac",
        items: [
          "English headings and short lines are no longer checked as Portuguese or another language, so correct words stay unmarked and suggestions make sense",
          "Spell check reads long notes faster",
        ],
      },
      {
        title: "Mac",
        items: [
          "Settings > Writing turns spell check and next-word prediction on or off, picks American or British English, and holds your dictionary and ignored words",
        ],
      },
      {
        title: "Android",
        items: ["Folevi for Android is a download from folevi.com/downloads, for Android 13 or later on phones and tablets"],
      },
    ],
  },
  {
    version: "1.8.78",
    name: "Spell check and next-word prediction",
    date: "2026-11-26",
    label: "November 26, 2026",
    intro: "Folevi checks your spelling and suggests the next word as you write. Apple Notes import brings more across, and the interface is more consistent everywhere.",
    groups: [
      {
        title: "Writing",
        items: [
          "Spell check in every app, in nine languages, with suggestions in the right-click menu, on a click and above the phone keyboard",
          "Next-word prediction: press Tab to take the suggested word, and again for the next one",
        ],
      },
      {
        title: "Everywhere",
        items: [
          "Apple Notes import brings every attachment, tags, empty folders and the original dates",
          "Buttons, fields and menus share one size and spacing system, and menus have one clear separator style",
          "Home always stays in view in the tab strip",
          "Floating notes show the note’s color from edge to edge",
          "Clicks show at once, and signing in is quicker on the web and the Mac",
          "Folevi for Linux and signing in to your own server are marked Beta",
          "Security fixes across the apps",
        ],
      },
      {
        title: "Fixes",
        items: [
          "Pickers such as Move to folder no longer cut off their last row in a short window",
          "Version history’s top bar no longer sits under the window’s buttons",
          "The typing cursor shows in the Vault’s passcode field and other dark fields",
          "Folevi for Windows can reach a server on your home network over plain http",
        ],
      },
    ],
  },
  {
    version: "1.7.78",
    name: "Float any note, and much more for Windows and Linux",
    date: "2026-11-26",
    label: "November 26, 2026",
    intro: "Keep a note on top of everything in its own small window. Folevi for Windows and Folevi for Linux (Beta) catch up on many features.",
    groups: [
      {
        title: "Floating notes",
        items: [
          "Float this note opens a note in a small window that stays on top, from a tab or a note’s right-click menu",
          "It works on the Mac, on Windows, and in Chrome or Edge",
        ],
      },
      {
        title: "Windows and Linux",
        items: [
          "Automatic updates, app lock with Windows Hello, and background sync",
          "Sign in to your own server (Beta), and on Windows, call recording and text in pictures",
          "The Jump List, notification actions, Windows Share, and windows that reopen where you left them",
          "The apps call themselves by their own names",
        ],
      },
      {
        title: "Tabs",
        items: [
          "Joined notes stay in their own tab group when you switch between them",
          "The pin on a long tab name stays visible on hover, and New note has room on the right",
          "Table text no longer rewraps when you click into a note",
        ],
      },
    ],
  },
  {
    version: "1.6.78",
    name: "Sign in to your own server",
    date: "2026-11-25",
    label: "November 25, 2026",
    intro: "Every Folevi app can sign in to Folevi Server (Beta), the self-hosted Folevi for a NAS or a Linux server. The web and Mac apps are faster, and Foli AI can run on more models.",
    groups: [
      {
        title: "Your own server (Beta)",
        items: [
          "“Your own server” sign-in on the web, Mac, iPhone, iPad, Android, Windows and Linux",
          "Connect by address, by QR code, or by finding the server on your home network",
        ],
      },
      {
        title: "Downloads",
        items: [
          "A Downloads page with every Folevi download in one place",
          "Folevi for Linux (Beta) has apt and dnf repositories, so it updates with the rest of your system",
        ],
      },
      {
        title: "Foli AI",
        items: [
          "An administrator can choose Google Gemini, OpenAI or Anthropic models for each feature",
        ],
      },
      {
        title: "Faster",
        items: [
          "All notes and Home answer a click in under a fifth of a second on the web",
          "Lists, search and long notes load less, so they open sooner",
          "Folevi for Mac starts faster and uses less energy in the background",
          "On the Mac, Home scrolls smoothly and Show all tabs has a new look",
          "Dialogs and the command palette fade out when they close",
          "On iPhone and iPad, a sign-in that was waiting is still there after the app restarts",
        ],
      },
    ],
  },
  {
    version: "1.5.78",
    name: "Widgets and Siri are back on iPhone and iPad",
    date: "2026-11-25",
    label: "November 25, 2026",
    intro: "Widgets, Siri and Shortcuts return to iPhone and iPad, sync is easier to read, and iPhone Duo keeps clear of the fold.",
    groups: [
      {
        title: "iPhone and iPad",
        items: [
          "Widgets, the Control Center control, Siri and Shortcuts, and Spotlight search",
          "The sync sheet shows its status, when it last synced and what is waiting, on one card",
          "Screens show their last-known lists right away, and pages you’ve seen before appear at once",
          "Finished tasks and swiped-away notes slide out, and scrolling and opening notes feel quicker",
          "On iPad, the sidebar slides with the page, and the note’s tool bar rides up with the keyboard",
          "Foli AI’s message box stays above the keyboard, and closing Foli AI takes the keyboard with it",
        ],
      },
      {
        title: "iPhone Duo",
        items: [
          "Folding and unfolding keeps the open note, where you were typing and the keyboard",
          "The sidebar, dialogs, menus and toasts stay clear of the fold",
        ],
      },
      {
        title: "Everywhere",
        items: [
          "Sync status uses the same words on every screen",
          "A list that fails to load says so and tries again",
          "Links from widgets and Shortcuts open the right page",
        ],
      },
    ],
  },
  {
    version: "1.5.77",
    name: "A lighter Folevi for Windows",
    date: "2026-11-25",
    label: "November 25, 2026",
    intro: "Folevi for Windows uses about a quarter less memory than before.",
    groups: [
      {
        title: "Windows",
        items: ["Quick Add opens its window the first time you use it, so less is kept in memory"],
      },
    ],
  },
  {
    version: "1.5.76",
    name: "Less memory on iPhone",
    date: "2026-11-25",
    label: "November 25, 2026",
    intro: "Folevi on iPhone no longer builds up memory as you open notes.",
    groups: [
      {
        title: "iPhone",
        items: ["A note you open and close is let go from memory"],
      },
    ],
  },
  {
    version: "1.5.75",
    name: "Steadier memory on iPhone",
    date: "2026-11-24",
    label: "November 24, 2026",
    intro: "Folevi on iPhone uses less memory as you move around.",
    groups: [
      {
        title: "iPhone",
        items: ["Moving between screens keeps less in memory afterward"],
      },
    ],
  },
  {
    version: "1.5.74",
    name: "Easier taps on iPhone and iPad",
    date: "2026-11-24",
    label: "November 24, 2026",
    intro: "A tidier, steadier Folevi on iPhone and iPad.",
    groups: [
      {
        title: "iPhone and iPad",
        items: [
          "Calendar’s month handle, a note’s folder chip and Foli AI’s Add button are easier to tap",
          "Keep notes on my devices keeps Folevi’s servers out from the moment the app opens",
        ],
      },
    ],
  },
  {
    version: "1.5.73",
    name: "A lighter Mac app, and a first Windows build",
    date: "2026-11-24",
    label: "November 24, 2026",
    intro: "Folevi for Mac shares the web app’s window again, smaller and lighter. Folevi for Windows arrives as a test build.",
    groups: [
      {
        title: "Windows",
        items: [
          "A test build for Arm PCs and for Intel and AMD PCs, each native",
          "It isn’t signed yet, so Windows asks you to confirm before it opens, and it doesn’t update itself yet",
        ],
      },
      {
        title: "Mac",
        items: [
          "The window shows Folevi’s own sidebar, tabs and top bar, the same as on the web, Windows and Linux",
          "Settings opens in the main window",
          "The menu bar icon, Quick Add from any app, Spotlight, Shortcuts, Share and Services stay",
          "Floating note windows are gone for now, and notes open in tabs",
        ],
      },
    ],
  },
  {
    version: "1.5.72",
    name: "One app for iPhone, iPad and Android",
    date: "2026-11-24",
    label: "November 24, 2026",
    intro: "Folevi for iPhone, iPad and Android is now one app, with the same screens as the web app.",
    groups: [
      {
        title: "Phones and tablets",
        items: [
          "iPhone, iPad, iPhone Duo and Android share the web app’s screens and layouts",
          "The iPhone and iPad app is about half the size",
        ],
      },
    ],
  },
  {
    version: "1.5.71",
    name: "Tabs on the Mac, like the web",
    date: "2026-11-24",
    label: "November 24, 2026",
    intro: "Folevi for Mac opens pages in tabs the way the web app does.",
    groups: [
      {
        title: "Mac",
        items: [
          "Notes, folders and lists open in a new tab, and Back and Forward move inside a tab",
          "Ask Foli AI sits in the toolbar",
          "New Folder is ⇧⌘N",
          "Star is now Bookmark, as on the web",
          "Calmer motion with no bounce, plus menu and speed fixes",
        ],
      },
    ],
  },
  {
    version: "1.5.70",
    name: "iPhone and iPad share more with the other apps",
    date: "2026-11-24",
    label: "November 24, 2026",
    intro: "The iPhone and iPad app now shares its redesign with Folevi for Mac and Android.",
    groups: [
      {
        title: "iPhone and iPad",
        items: ["The redesign and the iPhone Duo window are the same as in Folevi for Mac and Android"],
      },
    ],
  },
  {
    version: "1.5.69",
    name: "iPhone Duo, open and closed",
    date: "2026-11-24",
    label: "November 24, 2026",
    intro: "Open, iPhone Duo shows the iPad’s window. Closed, it shows the iPhone’s.",
    groups: [
      {
        title: "iPhone Duo",
        items: [
          "Open, Folevi shows the iPad’s window, with the toolbar and the note’s tools in the column at the side",
          "The sidebar stays beside your note, and partly folded it reaches the fold, so the list and the note each have a side",
          "Fold or unfold while you type, and your note, text, cursor and keyboard come along",
          "The sidebar no longer stays hidden after you fold and unfold the phone",
        ],
      },
    ],
  },
  {
    version: "1.5.68",
    name: "The Mac app opens again for signed-in accounts",
    date: "2026-11-24",
    label: "November 24, 2026",
    intro: "A fix for Folevi for Mac after 1.5.66.",
    groups: [
      {
        title: "Mac",
        items: ["A Mac signed in to a Folevi account no longer stays on the loading screen after updating"],
      },
    ],
  },
  {
    version: "1.5.67",
    name: "A native iPad window",
    date: "2026-11-24",
    label: "November 24, 2026",
    intro: "iPhone and iPad use more of the system’s own controls.",
    groups: [
      {
        title: "iPad",
        items: [
          "The system sidebar and toolbar, with New note and search, and your tabs in a row under it, as Safari has them",
          "A note’s Style, Format, Insert and Foli AI open in the side panel",
        ],
      },
      {
        title: "iPhone",
        items: ["Settings, Tasks, Calendar, Search, Tags and note and folder lists use the system’s own lists and swipe actions"],
      },
    ],
  },
  {
    version: "1.5.66",
    name: "Folevi for Mac, rebuilt with the Mac’s own controls",
    date: "2026-11-24",
    label: "November 24, 2026",
    intro: "The Mac app gets the Mac’s own window, sidebar, toolbar and inspector. Your notes, settings, sign-in and encryption keys carry over.",
    groups: [
      {
        title: "Mac",
        items: [
          "Hide the sidebar, search from the toolbar, and open a note’s tools in a panel beside it",
          "Each screen’s actions sit in the toolbar next to New Note, with Back and Forward at its start",
          "View choices such as list or grid use the standard segmented control",
        ],
      },
      {
        title: "iPhone and iPad",
        items: ["The + button uses the system’s glass, and tag chips and the iPad’s Back and Forward are easier to tap"],
      },
    ],
  },
  {
    version: "1.5.65",
    name: "A new look for iPhone and iPad",
    date: "2026-11-23",
    label: "November 23, 2026",
    intro: "iPhone and iPad take on a calmer look, in step with Folevi for Mac.",
    groups: [
      {
        title: "iPhone",
        items: [
          "Every screen sits on a soft gray, with lists on rounded cards and no lines between rows",
          "Each top bar ends the same way, with the screen’s actions, + for something new and search",
          "Home starts with your places and Catch me up, then Recent, Bookmarks, Folders and tags",
          "Tasks and Calendar keep each day’s tasks together on a card",
          "Home no longer slides to one side while it loads",
        ],
      },
      {
        title: "iPad",
        items: [
          "Each screen has its own top bar with Back, Forward, New note and search",
          "A note’s tools sit in a flat panel beside it, and the sidebar is slimmer",
        ],
      },
    ],
  },
  {
    version: "1.5.64",
    name: "Smoother scrolling on the Mac",
    date: "2026-11-22",
    label: "November 22, 2026",
    intro: "Folders, Home and All Notes scroll more smoothly on the Mac.",
    groups: [
      {
        title: "Mac",
        items: [
          "A large folder grid and Home scroll with far fewer dropped frames",
          "All Notes drops about half as many frames while scrolling",
        ],
      },
      {
        title: "iPhone",
        items: ["Home’s Folders menu > All Folders opens the folders grid"],
      },
    ],
  },
  {
    version: "1.5.63",
    name: "Search at the bottom of the iPhone",
    date: "2026-11-21",
    label: "November 21, 2026",
    intro: "Search moves to the bottom of the iPhone, motion feels smoother, and card shadows are never cut off.",
    groups: [
      {
        title: "iPhone",
        items: [
          "The search field sits at the bottom and rises with the keyboard, with the filters just above, as iOS 26 does",
          "The toast and the graph’s camera move respect Reduce Motion",
        ],
      },
      {
        title: "Mac, iPhone and iPad",
        items: [
          "Smoother motion: glass appears and leaves softly, presses spring back without wobble, and swipe rows follow a quick flick",
          "Quick add’s Task and Note switch matches the one in Foli AI",
          "Card shadows fade out naturally instead of stopping in a straight line",
        ],
      },
    ],
  },
  {
    version: "1.5.62",
    name: "Back always takes you back",
    date: "2026-11-21",
    label: "November 21, 2026",
    intro: "Back works in tabs you opened from a page, and Show All Tabs draws Home properly.",
    groups: [
      {
        title: "Web, Mac and iPad",
        items: [
          "Back in a tab you opened from a page, such as Home’s See all, a folder or a note in a list, closes that tab and takes you back",
          "Show All Tabs draws Home as your latest notes and folders, and other tabs’ pictures fit without being cut off",
        ],
      },
      {
        title: "iPhone and iPad",
        items: [
          "Bigger, evenly spaced note and folder cards on the iPhone’s Home, with the next one peeking in",
          "A long folder name no longer pushes the last-edited date off the card",
        ],
      },
    ],
  },
  {
    version: "1.5.61",
    name: "Folder cards that fit their words",
    date: "2026-11-21",
    label: "November 21, 2026",
    intro: "Folder cards on iPhone fit their names, and Home in Show All Tabs has room to breathe.",
    groups: [
      {
        title: "iPhone and iPad",
        items: [
          "Bigger, evenly spaced note and folder cards on the iPhone’s Home",
          "A long folder name no longer pushes the last-edited date off the card",
        ],
      },
      {
        title: "Web",
        items: ["Show All Tabs draws Home with its latest notes and folders, with more room between the rows"],
      },
    ],
  },
  {
    version: "1.5.60",
    name: "Back in tabs, and Home in Show All Tabs",
    date: "2026-11-21",
    label: "November 21, 2026",
    intro: "Back works in tabs you opened from a page, and Show All Tabs pictures Home properly.",
    groups: [
      {
        title: "Web, Mac and iPad",
        items: [
          "Back in a tab you opened from a page closes that tab and takes you back to where you were",
          "On the Mac and iPad, Show All Tabs draws Home whole, and other tabs’ pictures fit",
        ],
      },
    ],
  },
  {
    version: "1.5.59",
    name: "Cleaner folder cards",
    date: "2026-11-21",
    label: "November 21, 2026",
    intro: "Folder cards have corners that line up and a frosted front that reads clearly.",
    groups: [
      {
        title: "Every platform",
        items: [
          "A folder’s front is fully frosted, so its name, counts and last change read clearly",
          "The folder’s back no longer peeks out past the front, and a subfolder’s outline no longer shows through",
          "On the Mac and the web, Home has less space between a section’s title and its cards",
        ],
      },
    ],
  },
  {
    version: "1.5.58",
    name: "A new look for folders",
    date: "2026-11-20",
    label: "November 20, 2026",
    intro: "Folders get frosted fronts with the notes inside, subfolders stacked behind, and smaller cards on the web and the Mac.",
    groups: [
      {
        title: "Every platform",
        items: [
          "Folder cards show up to five notes inside and up to two subfolders stacked behind, under a see-through front",
          "The sidebar’s folder icon shows a page inside, or a stack when the folder has subfolders",
        ],
      },
      {
        title: "Web and Mac",
        items: ["Folder and note cards are 25% smaller, so more fit in a row"],
      },
    ],
  },
  {
    version: "1.5.57",
    name: "Offline and sync, fixed",
    date: "2026-11-20",
    label: "November 20, 2026",
    intro: "Offline & sync works properly again, Catch me up explains itself, and the iPhone gets a round of polish.",
    groups: [
      {
        title: "Everywhere",
        items: [
          "Offline & sync shows Notes kept and Space used again, and Download everything shows its progress",
          "Catch me up is one clear page that says what Foli AI reads and what the brief holds, with a Write my brief button",
          "In Settings, App lock sits with Security, and Devices is now Signed-in devices",
        ],
      },
      {
        title: "iPhone and iPad",
        items: [
          "The sync details show each state with its own mark, and a button only when there’s something to do",
          "Foli AI’s message box sits on its own card, and Send shows once you’ve typed",
          "Quick add has a full-width Task and Note switch",
        ],
      },
    ],
  },
  {
    version: "1.5.56",
    name: "A note’s own bars on iPhone",
    date: "2026-11-20",
    label: "November 20, 2026",
    intro: "On iPhone, a note’s own bars are back, and they trade places smoothly with the tab bar.",
    groups: [
      {
        title: "iPhone",
        items: [
          "A note has Folevi’s bars again: the place at the top, and the tools, Foli AI and + at the bottom",
          "Opening or closing a note swaps the tab bar and the note’s bars in place",
        ],
      },
    ],
  },
  {
    version: "1.5.55",
    name: "Smoother moves between lists and notes on iPhone",
    date: "2026-11-20",
    label: "November 20, 2026",
    intro: "On iPhone, a note uses iOS’s own bars, so moving between your lists and a note feels smooth.",
    groups: [
      {
        title: "iPhone",
        items: [
          "Opening or closing a note turns the tab bar into the note’s toolbar in place",
          "A note’s Back, place, Share and menu sit in iOS’s own top bar, and its tools in the bottom bar",
        ],
      },
    ],
  },
  {
    version: "1.5.54",
    name: "New note in the top bar, and sync at a glance",
    date: "2026-11-19",
    label: "November 19, 2026",
    intro: "New note moves to the top bar on the Mac and iPad, the iPhone shows whether your notes are synced, and the iPad gets a round of fixes.",
    groups: [
      {
        title: "Mac and iPad",
        items: ["New note is a button in the top bar, right after your tabs"],
      },
      {
        title: "iPhone",
        items: ["A cloud beside the bell on Home shows whether everything is synced. Tap it for the details and Retry"],
      },
      {
        title: "iPad",
        items: [
          "Your account sits in the top left corner, and the sidebar starts with the page you’re on",
          "Smoother with big libraries, and tapping the cloud shows the sync details",
          "Closing a note’s Style or Format panel no longer leaves a ring or a tooltip behind",
        ],
      },
      {
        title: "Everywhere",
        items: [
          "Closing the tools panel keeps your cursor where you were typing",
          "The first-launch screens on phones no longer slide sideways",
        ],
      },
    ],
  },
  {
    version: "1.5.53",
    name: "Foli AI in the iPhone’s tab bar, and iPhone Duo",
    date: "2026-11-19",
    label: "November 19, 2026",
    intro: "Foli AI gets its own tab on iPhone, Folevi works on iPhone Duo, and the first screens say less.",
    groups: [
      {
        title: "iPhone",
        items: ["Foli AI is a tab after Calendar for people who have it, and opens over the screen you’re on"],
      },
      {
        title: "iPhone Duo",
        items: [
          "Open, the tabs become a sidebar and a note opens beside its list",
          "Closed, the note’s buttons sit in the side bars, and folding or unfolding keeps your note, text and keyboard where they were",
        ],
      },
      {
        title: "Every platform",
        items: ["The first-launch screens have much less small print"],
      },
    ],
  },
  {
    version: "1.5.52",
    name: "Filter notes on the Mac and the web",
    date: "2026-11-19",
    label: "November 19, 2026",
    intro: "Every list of notes on the Mac and the web now has a Filter notes field at the top.",
    groups: [
      {
        title: "Mac and web",
        items: [
          "All notes, Bookmarks, Drafts, Archive, Trash, Templates, a folder and a tag show Filter notes, always in sight",
          "It narrows the list by title or text as you type, and the count says how many match, such as “2 of 19 notes”",
          "On the web, Escape clears it",
          "The iPad’s lists have it too",
        ],
      },
    ],
  },
  {
    version: "1.5.51",
    name: "A calmer iPhone, and a steadier editor",
    date: "2026-11-19",
    label: "November 19, 2026",
    intro: "Fixes from the first day with the new iPhone look, and a long pass over the note editor on every platform.",
    groups: [
      {
        title: "iPhone",
        items: [
          "Each tab’s first screen has + in its top bar, beside Foli AI when it’s on, and nothing sits over the tab bar",
          "All folders and Foli DNA are rows on Home",
          "Search’s close button takes you back to where you opened it",
          "The account button has no glass around it",
        ],
      },
      {
        title: "Every platform",
        items: [
          "Fields that narrow a list read Filter notes, Filter folders or Filter tags, and on the iPhone they stay in sight at the top of the list",
        ],
      },
      {
        title: "The editor",
        items: [
          "Enter, Backspace and Tab stay fast in long notes, and a long paste saves at once",
          "A note changed on another device opens with the newer text, and an edit never replaces it unseen",
          "On iPhone and iPad, the line you’re writing stays above the keyboard, and typing is saved when you leave the app",
          "On iPhone and iPad, Return in a to-do or a toggle keeps the words after the caret",
          "Fixes for paste, copy and cut, tables, pictures, recordings, code and columns",
        ],
      },
    ],
  },
  {
    version: "1.5.50",
    name: "Folevi for iPhone and iPad, native to iOS 26",
    date: "2026-11-19",
    label: "November 19, 2026",
    intro: "The iPhone app takes on iOS 26’s own look, and the iPad’s wide layout becomes the Mac app’s. Notes and note cards keep Folevi’s fonts.",
    groups: [
      {
        title: "iPhone",
        items: [
          "iOS 26’s tab bar in Liquid Glass, with Home, Tasks and Calendar, and Search as a tab of its own",
          "Large titles, Back with the edge swipe, and iOS’s own menus, context menus and sheets",
          "Interface text in the system font, following your text size",
          "On iOS 18, the tab bar stays as it was",
        ],
      },
      {
        title: "iPad",
        items: [
          "The wide layout is the Mac app’s: tabs along the top, the sidebar, and the list or note in its card with glass controls",
          "Settings opens as the Mac’s Settings, in a sheet",
        ],
      },
      {
        title: "Everywhere",
        items: ["In dark mode, a switch that’s on is graphite, so its white knob shows", "No lines between the rows of a list"],
      },
    ],
  },
  {
    version: "0.4",
    name: "Folevi for Mac runs the web app",
    date: "2026-10-09",
    label: "October 9, 2026",
    intro: "Folevi for Mac now runs the same app as the web, so every feature reaches the Mac the day it ships. It isn't available to download yet.",
    groups: [
      {
        title: "Folevi for Mac",
        items: [
          "Quick Add from any app with ⌥Space (you can change the shortcut)",
          "A menu bar icon with Quick Add, a new note, recent notes and the save state",
          "Mac notifications for comments, mentions and reminders, and the unread count on the Dock icon",
          "A window with no title bar, ⌘N for a new note, and opening at login",
          "Requires macOS 13 or later on Apple silicon",
        ],
      },
    ],
  },
  {
    version: "0.3",
    name: "New plans and AI credits",
    date: "2026-09-30",
    label: "September 30, 2026",
    intro: "Four plans, the same for you and for your team, and AI counted in credits so every plan can say exactly what it includes.",
    groups: [
      {
        title: "Plans",
        items: [
          "Free (1 GB shared with the free workspaces you own, 25 AI credits a month, 2 devices)",
          "Core (20 GB, unlimited devices, and no AI: nothing is sent to an AI model)",
          "Pro (20 GB, 180 AI credits a month, unlimited devices)",
          "Pro AI (50 GB, unlimited AI with fair use: 550 credits a month, unlimited devices)",
          "The same four plans for workspaces, billed per member; guests are free",
          "Basic is now Core, the old Pro is now Pro AI, and workspaces on Team or Business move to Pro or Pro AI",
        ],
      },
      {
        title: "AI credits",
        items: [
          "Every AI request uses credits: a rewrite about 1, Ask AI about 2, a flowchart 3 to 5",
          "Monthly credits reset each billing month (on Free, each calendar month)",
          "Credit packs for Pro and Pro AI: 500 or 1,000 credits, one-time, valid for 12 months",
          "The 7-day trial for new accounts is now Pro AI, with 100 AI credits and no card",
        ],
      },
    ],
  },
  {
    version: "0.2",
    name: "Plans, AI and a new look",
    date: "2026-09-28",
    label: "September 28, 2026",
    intro: "Folevi gets plans, an AI Assistant and a lighter, glassier look. They're on the web now, and the Mac app will follow.",
    groups: [
      {
        title: "Plans",
        items: [
          "Free (1 GB, 2 devices), Basic (20 GB, unlimited devices) and Pro (100 GB, unlimited devices, the AI Assistant)",
          "A 7-day Pro trial for every new account, with no card",
          "Settings → Plan & billing: your plan, storage, devices and history in one place",
          "Settings → Devices: every browser and app signed in, with one-click sign-out",
        ],
      },
      {
        title: "AI Assistant",
        items: [
          "Ask questions of your notes, with links to the notes it used",
          "Write, rewrite, summarize and continue from the slash menu, the selection toolbar or ⌘J",
          "Catch me up: a short brief of your week on Home",
          "Answers appear word by word; turn the assistant off anytime in settings",
        ],
      },
      {
        title: "Look and feel",
        items: [
          "A new logo and app icon",
          "Translucent, glassy chrome with a calmer, neutral palette so your notes carry the color",
          "57 note styles, each coloring text, highlights and blocks from its image, or upload your own",
          "26 built-in templates with their own icons",
          "Folders that show the notes inside them",
        ],
      },
      {
        title: "Account",
        items: ["Two-step verification is now optional: turn it on or off anytime in Settings → Security"],
      },
    ],
  },
  {
    version: "0.1",
    name: "Preview",
    date: "2026-09-25",
    label: "September 25, 2026",
    intro: "The first public preview of Folevi, on the web and (for preview accounts) on the Mac.",
    groups: [
      {
        title: "Writing",
        items: [
          "Block documents: text, headings (three levels), bulleted and numbered lists, checklists, toggles, quotes, callouts, dividers, code, tables, images, files and bookmarks",
          "Slash menu to insert or turn a block into any type, plus keyboard shortcuts for headings and checklists",
          "Drag or use ⌥⇧↑ / ⌥⇧↓ to move blocks; nest blocks to build outlines",
          "Inline formatting, text colors and highlights, links, dates and mentions",
          "Page style: sans, serif or mono type; narrow, default or wide width; paper, plain, tinted or grid backgrounds; five accent colors; color, gradient and 20 artwork covers; icons",
        ],
      },
      {
        title: "Organizing",
        items: [
          "Nested pages, shown as links or cards",
          "Links between pages with [[, and backlinks on the linked page",
          "Drafts for loose notes, folders, tags and starred pages",
          "Templates",
          "Search across titles and text with ⌘K",
        ],
      },
      {
        title: "Tasks",
        items: ["Checklist items with due dates, times and priority", "Today view for due and overdue tasks", "Quick Add into your Inbox page", "Calendar"],
      },
      {
        title: "Sync, offline and sharing",
        items: [
          "Offline editing on the web and the Mac, with a clear status: Saved, Saving, Offline, Syncing, Conflict or Error",
          "Real-time sync between devices, with version snapshots",
          "Private by default; public links with optional expiry and password, revocable at any time",
          "Export any page to Markdown, HTML or PDF, or the whole workspace as a ZIP",
        ],
      },
      {
        title: "Mac app (private preview)",
        items: [
          "Native menus and shortcuts, multiple windows, sidebar and inspector",
          "Quick Look, drag from Finder and menu bar Quick Add",
          "Liquid Glass on macOS 26; supports macOS 15 and later",
        ],
      },
      {
        title: "Account security",
        items: [
          "Email verification before workspace access",
          "Required two-step verification with an authenticator app, plus one-time recovery codes",
          "Account deletion with a 7-day grace period",
        ],
      },
    ],
  },
];

/** The newest release date (YYYY-MM-DD). */
export const LATEST_RELEASE_DATE = RELEASES.reduce((latest, r) => (r.date > latest ? r.date : latest), RELEASES[0]!.date);
