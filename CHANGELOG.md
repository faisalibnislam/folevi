# Changelog

Every Folevi release, newest first, written by `node scripts/version.mjs` from `CHANGELOG.json`.

Versions are MAJOR.UPDATE.PATCH, PATCH at least two digits: a Major release (2.0.00), a Big update (1.1.05 after 1.0.05) or a Small update (1.0.06 after 1.0.05).

## Version 1.15.98: Big update

Released 2026-12-30 12:34:33+06:00 (build 135, tag v1.15.98)

The Vault opens with just your passcode, Touch ID or Face ID.

### Added

- On a Mac with Touch ID, your fingerprint opens the Vault. Folevi asks once after you unlock with the passcode, and the Vault's Settings have a switch.
- A new device opens the Vault with the passcode alone, with no approval, passphrase or recovery key first.
- The REST API connects apps with an Allow button, sets up webhooks, and makes notes from templates.

### Improved

- The Vault opens as soon as you type the last digit of your passcode.

### Fixed

- Changing a workspace's logo or name, or your profile picture, no longer waits forever when the connection drops. It says what went wrong.
- On the web, Float this note works in Chrome again.

## Version 1.14.98: Small update

Released 2026-12-27 08:23:53+06:00 (build 134, tag v1.14.98)

The Mac download opens to a new window, and lists, menus and small screens on the web have a round of fixes.

### Improved

- The Mac download has a new window: the Irises painting, with a note that shows where to drag Folevi.
- On the web, faint text is easier to read, the folder arrow is easier to click, and the week calendar scrolls from the keyboard.

### Fixed

- On the web, All notes and Drafts no longer say they're empty while they load in a new browser.
- On the web, Foli DNA says when your unlinked notes are hidden and lets you show them, where before it said nothing matched your filters.
- On the web, the Saves to list on Home closes with Escape and follows the arrow keys.
- On iPad, All notes, folders and tags fit the screen after their space gets narrower.

## Version 1.14.97: Big update

Released 2026-12-26 15:01:44+06:00 (build 133, tag v1.14.97)

Connected apps like Claude and ChatGPT, and the API, can edit, organize and delete your notes, add files and ask to share.

### Added

- Connected apps and API tokens can edit and rewrite notes, tag, move, archive and duplicate them, and move them to Trash and back.
- They can create, change and delete folders and subfolders, and add pictures and files to a note.
- They can go back to a note's earlier versions, and read, write and resolve comments.
- They can ask to publish a note or invite someone. It always waits in Changes until you accept it.
- Two new permissions, Edit and Share. Apps and tokens you already connected have neither until you connect them again.

### Improved

- With Ask me before changes are made to existing notes on, edits and deletions by apps wait in Changes too.
- Settings on the Mac shows what each connected app and token may do, and what it did.

### Fixed

- An API request sent again with the same Idempotency-Key a day later is made, where before it answered but changed nothing.
- Changes shows an app's lines without a large empty space above them.

## Version 1.13.97: Small update

Released 2026-12-25 03:24:33+06:00 (build 132, tag v1.13.97)

The Mac app has one look on every screen, and a long list of bugs found by using it is fixed.

### Improved

- On the Mac, every page has one typeface, one bar with its title and buttons, and content lined up under it, in windows of every width.
- Dark mode on the Mac: note cards, folder icons and page tops are easy to read.
- Tasks, Calendar, Columns, search, Settings, Foli AI, Foli DNA, the Vault and a note's side panel are reworked on the Mac.
- Times on the Mac follow its 12 or 24 hour setting everywhere.
- The setup key of a Vault item someone shared with you stays hidden until you press Show.

### Fixed

- Dragging works again on macOS 27: notes onto folders and Bookmarks, and tasks onto another day or hour.
- Tabs no longer run over the window's buttons or take clicks while they're out of sight.
- Dialogs and menus on the Mac no longer stay on top of other apps.
- Command-F on a list goes to that list's own filter.
- The calendar shows events in the last weeks of short months, and a link to a day opens that day.
- Two windows typing in the same line keep both versions in a library on this device.
- Unsent changes are kept when a session ends by itself or the device can't save for a moment.
- Seventeen writing fixes, among them Chinese and Japanese at the start of a bullet, arrow keys around columns, and right-to-left lines.

## Version 1.13.96: Big update

Released 2026-12-23 21:26:43+06:00 (build 131, tag v1.13.96)

The Mac app gets the web features it was missing, starting with workspace logos.

### Added

- On the Mac, upload, change or remove a workspace's logo in Settings, General.
- On the Mac, a workspace's plan and storage, billing details, member and guest tools, and encryption settings.
- On the Mac, change your password, set up two-step verification, manage passkeys and sign-in methods, and send support requests.
- On the Mac, Foli AI routines, a takeout file of your notes, and Keep my notes on this Mac.
- On the Mac, bulk actions and shared folders in Columns, search in all places, and Undo this change.
- On the Mac, Foli AI can write in a note, read attached files, translate a whole note, and make quizzes and flashcards.
- On the Mac, import and export for the Vault, and items other people shared with you.

### Improved

- Security updates for signing in.

### Fixed

- Delete workspace and Delete account work again on the Mac.
- Saving a Vault note on the Mac keeps its formatting.
- First-run setup on the Mac shows its choices again.
- Webhooks set up on the Mac show their signing secret and can send more than one event.
- Long Foli AI and Vault actions no longer show an error while they're still running.

## Version 1.12.96: Small update

Released 2026-12-22 04:25:39+06:00 (build 130, tag v1.12.96)

Move or copy notes works in big libraries.

### Improved

- On the Mac, Move or copy notes says when there's no other place to move to.

### Fixed

- Move or copy notes in the account menu opens right away. In a big library it said Folevi was taking too long to answer.
- A long move or copy no longer shows an error while it's still running, on the Mac, iPhone and iPad.

## Version 1.12.95: Big update

Released 2026-12-22 03:39:18+06:00 (build 129, tag v1.12.95)

Move or copy notes and folders between workspaces.

### Added

- Move or copy to workspace: move or copy a note, a folder or several selected notes from Personal to a workspace, between workspaces, or back. A moved note keeps its links, comments, history and sub-pages.

### Improved

- Big folders move and copy in the background, and a notification says if some notes couldn't go.

## Version 1.11.95: Small update

Released 2026-12-21 04:35:46+06:00 (build 128, tag v1.11.95)

Folevi's own tooltips on Mac, and covers that redraw faster.

### Improved

- Every button in the Mac window now shows Folevi's own tooltip.
- Built-in covers stay ready in memory, so the Mac redraws faster when it switches between light and dark.
- Shorter, plainer wording across the app.

### Fixed

- Setting up the Vault for the first time no longer empties the form partway through.

## Version 1.11.94: Small update

Released 2026-12-15 15:07:35+06:00 (build 127, tag v1.11.94)

A smoother Home screen on Mac, and Folevi Server marked Coming soon.

### Improved

- Home on Mac draws its background dots faster, which fixes a hang some people saw when opening Home.
- Folevi Server is paused for now, so the sign-in screen shows it as Coming soon.

### Fixed

- Fewer background errors while signing in on the web, and sign-in limits now count correctly when several requests arrive at once.

## Version 1.11.93: Big update

Released 2026-12-12 14:45:32+06:00 (build 126, tag v1.11.93)

Adds the 3-pane Columns layout for Mac, closes Web and Mac feature parity gaps, and redesigns Floating Notes with a full-bleed Liquid Glass top bar.

### Added

- 3-pane Columns layout on Mac (sidebar, date-grouped note list column, and note editor) with sidebar popover switch, View menu toggle, and Settings > Appearance > Note lists preference.
- Full Note Inspector modes on Mac: Related (backlinks, outgoing links, graph), Write (style and format controls), Ask (Foli AI), Study (flashcards), and Info.
- Float This Note action across the note menu, note card context menus, and Command Palette.

### Improved

- Floating Notes now use a full-bleed window with a translucent Liquid Glass top bar integrating traffic lights, title, and pin control directly over the note surface.
- Mac Home screen now shows live Shared with Me, Templates, and Pinned sections; Tasks groups items by Overdue, Today, Upcoming, No due date, and Completed.
- Sidebar and account menu parity with the web app, including Inbox routing, workspace invites, and Sync status popover.

## Version 1.10.93: Big update

Released 2026-12-06 09:39:11+06:00 (build 125, tag v1.10.93)

Folevi for Mac is rebuilt as a native macOS 26 app: a Liquid Glass title bar with tabs, a native sidebar, note inspector, search and Settings, with the same notes and the same editor.

### Added

- On the Mac, a native title bar with tabs you can drag to reorder, a pinned Home tab and previews when you hover over a tab.
- On the Mac, Show All Tabs, a ⌘K search window with a live preview of each note, and a native Settings window.
- On the Mac, a note inspector beside the note for its style, format, inserts, Foli AI and outline. On narrow windows it floats over the note.
- On the Mac, floating notes and a native sidebar you can resize by dragging its edge.

### Improved

- The Mac app uses less memory when it sits in the background or a window is hidden.

### Fixed

- Dialogs stay open when the window switches between the phone and desktop layouts, and switches that are off read as off in dark mode.

## Version 1.9.93: Small update

Released 2026-12-03 12:25:44+06:00 (build 124, tag v1.9.93)

The iPad app is tidier: page titles, tabs, list rows, Foli AI, search and the note tools all fit the screen, with or without the on-screen keyboard.

### Fixed

- On the iPad, the tabs, Foli AI and New note no longer hide in the "…" menu after launch.
- On the iPad, a folder, All notes, Folders and Tags show their title row the same way as on the web, with every control in one style.
- On the iPad, the open tab keeps its whole title and the other tabs get narrower first.
- In note lists, the folder badge no longer shows a tick, and it lines up after the tags. On the Mac, iPhone and iPad.
- On the iPad, Foli AI and the sidebar no longer squeeze when the on-screen keyboard is up, and search fits above the keyboard.
- On the iPad, the note tools show the text styles in a grid, and a note's last lines scroll clear of the floating tools.

## Version 1.9.92: Small update

Released 2026-12-03 03:32:15+06:00 (build 123, tag v1.9.92)

Signing in to your own Folevi Server is easier: the apps now list the servers they find on your network. The Mac sidebar scrolls properly over your folders, and the Mac download has a new installer window.

### Added

- On the Your own server sign-in, an On this network list shows the Folevi servers the app finds at home. Pick one to sign in without typing its address. On the Mac, iPhone and iPad.
- A new installer window for Folevi for Mac, in the same look as folevi.com.

### Fixed

- In the Mac app, the sidebar scrolls when the pointer is over your folders, so the last folders are always in reach.
- While you drag a subfolder, Move to the top level stays in view at the bottom of the sidebar.

## Version 1.9.91: Small update

Released 2026-12-01 07:03:37+06:00 (build 122, tag v1.9.91)

Folevi now sends crash and error reports so we can find and fix problems faster. They never include your notes, titles, file names or searches, and you can turn them off.

### Added

- Crash and error reports on the web, Mac, iPhone and iPad. Turn them off on each device with Send crash reports in Settings > About (on the web, Settings > Privacy).

## Version 1.9.90: Small update

Released 2026-11-29 08:22:10+06:00 (build 121, tag v1.9.90)

The menu bar note on Mac picks the right window for a screenshot, and the screenshot overlay looks like the one in macOS.

### Improved

- Menu bar note on Mac: the screenshot overlay no longer dims the screen. The window under the pointer gets a blue rounded highlight, and the pointer is a camera.

### Fixed

- Menu bar note on Mac: a window screenshot takes the window on top. Before, a window behind one of Folevi's own windows could light up instead.

## Version 1.9.89: Small update

Released 2026-11-29 07:05:37+06:00 (build 120, tag v1.9.89)

Pictures are compressed on your device before they upload, Home's Foli DNA card is a live map of your week, and on iPhone the hide-keyboard button floats above the keyboard.

### Added

- Home's Foli DNA card shows this week's notes and their links as a small live map. Hover or tap a dot to light it and its links, and click or tap again to open the note.
- Menu bar note on Mac: drag a screenshot out to Finder or any app as a full-size PNG, click it for Quick Look, or right-click to copy, save or remove it.

### Improved

- Pictures are compressed to WebP on your device before they upload, so notes take less space. PNGs and GIFs keep every pixel, and photos look the same.
- Menu bar note on Mac: one screenshot mode. Click a window, drag an area, or press Return for the whole display.

### Fixed

- iPhone: the hide-keyboard button is now a round button above the keyboard, where it no longer blends into the keys.
- iPhone: the tab bar at the bottom no longer disappears.

## Version 1.9.88: Small update

Released 2026-11-29 04:50:20+06:00 (build 119, tag v1.9.88)

Folevi for Mac, iPhone and iPad does less work in the background and keeps less in memory.

### Improved

- On the Mac, the quick note under the menu bar icon rests when you aren't using it and closes its hidden page a minute after you put it away. Folevi also checks for unread items less often while it is behind other apps.
- Lists of notes and tasks redo less work when something changes. Typing in the Tasks filter waits a moment before it filters.
- Spinners and loading pulses stop animating when they are off screen, and scrolling on iPhone redraws fewer parts of the screen.
- Folevi holds fewer open note pages and tab pictures in memory, and lets go of pictures when the system runs low.
- On iPhone and iPad, a library kept on the device is watched for changes, so Folevi scans it less often.

## Version 1.9.87: Small update

Released 2026-11-28 23:21:52+06:00 (build 118, tag v1.9.87)

Importing from Apple Notes on the Mac brings in every picture and attachment, and importing again makes no duplicates.

### Improved

- Apple Notes import shows its progress: how many notes are done, the folder it is on and about how long is left.
- Importing the same Apple Notes library again skips notes that haven't changed and updates the ones you changed in Notes, keeping the old page in its history. A page you edited in Folevi keeps its text and only gets the attachments it was missing.
- Large attachments come in. The Mac no longer caps their size, and very large pictures are scaled down.

### Fixed

- Pictures imported from Apple Notes could show as links that went nowhere, most often in a large library. They import as pictures now, and importing again repairs the pages that already have those links.
- Attachments inside a list, a table or a line of text in Apple Notes are no longer left out.

## Version 1.9.86: Small update

Released 2026-11-28 22:32:22+06:00 (build 117, tag v1.9.86)

On iPhone, Templates shows the built-in templates, the tab bar always stays in view, and the screen titles match Tasks.

### Improved

- iPhone titles match Tasks. Home drops the workspace line and its title lines up with the other screens. Foli DNA and the other screens get a large title on the left, with no empty band above it.
- The tab bar on iPhone always shows. It no longer shrinks when you scroll.
- Catch me up on the iPhone Home fills the width of the screen.
- Translate in a note's Foli AI sheet is a full-width button.

### Fixed

- The iPhone Templates screen showed none of the built-in templates. It lists them now, and tapping one starts a note in Drafts.
- Customize on the iPhone Home did not respond to taps. It is in the top bar now and opens.
- Help and Reviews did not fit the iPhone screen. They do now.

## Version 1.9.85: Small update

Released 2026-11-28 21:52:38+06:00 (build 116, tag v1.9.85)

On iPhone and iPad the keyboard can always be put away.

### Fixed

- On iPhone and iPad the keyboard could stay up with no way to hide it. Done above the keyboard hides it now, and so does scrolling or tapping an empty part of Home.
- Home's quick note on iPhone no longer leaves an empty space where its Save arrow goes.

## Version 1.9.84: Small update

Released 2026-11-28 20:44:33+06:00 (build 115, tag v1.9.84)

Home on iPhone is tidier, and the Foli DNA card stays inside its edges on a phone.

### Improved

- iPhone Home: Customize is a small pencil beside the title, the date sits right above the greeting, and Catch me up has an arrow. The search field under the title is gone; Search in the bar at the bottom opens it.
- On iPhone, Save in Home's quick note is a round arrow that shows once you've typed something.

### Fixed

- Foli DNA on Home: on a phone, note names ran past the card's edge and the bottom one sat on the caption. They now keep inside the card, and a long name ends in an ellipsis. This is fixed on the web and in the apps.

## Version 1.9.83: Small update

Released 2026-11-28 18:58:28+06:00 (build 114, tag v1.9.83)

The quick note in the Mac menu bar saves reliably, and choosing where it goes is quicker.

### Improved

- Saves to in the quick note is a small picker you can search. It shows your spaces as tabs, the places you picked recently, and the space's Drafts and folders. Typing searches the folders in every space. Up and Down move, Return picks, Esc closes.

### Fixed

- The quick note in the Mac menu bar could stay on Save and never finish, most often on the first save after opening Folevi. It saves in a second or two now, with a screenshot too.

## Version 1.9.82: Small update

Released 2026-11-28 17:40:25+06:00 (build 113, tag v1.9.82)

A new Home and a search in Settings on the web, Mac, iPad and iPhone, and a quick note in the Mac menu bar.

### Added

- Home is redesigned. It has At a glance, Today, My tasks, Foli DNA and Catch me up, and Customize lets you arrange the sections or reset them. iPhone shows it in one column.
- Settings has a search. Type what you're looking for, or ask Foli AI to find the setting.
- Quick note in the Mac menu bar: the menu bar icon or ⌥Space opens it from any app. Write, then Save (⌘Return) makes a note in Drafts or the folder you pick, with its first line as the title. Open and Undo follow the save. It replaces the note panel from 1.9.81.
- From the quick note you can add the text as a task (⇧⌘Return), save a screenshot with the note (⇧⌘5), pin it on top, or open it as a window.

### Improved

- Folder cards show the notes inside as their real note cards.
- Note and folder cards have a softer shadow and gradient, a wider spine with round holes, and bigger subfolder cards. A card's date no longer says "Edited".
- Shadows follow one set of levels on the web, Mac, iPad and iPhone.
- Settings splits "You" into Account, Security, App and Data.
- The sidebar fills the selected item's icon, and More opens by itself when you go to a page under it.
- Lists: a "Notes" heading under a folder's subfolders, two-line rows, and no Sort on an empty list. Task boxes are round, with a flag for priority.

## Version 1.9.81: Small update

Released 2026-11-28 11:48:26+06:00 (build 112, tag v1.9.81)

The Mac app gets a menu bar note: a real Folevi note you open from the menu bar or with ⌥Space.

### Added

- Menu bar note on the Mac: the menu bar icon or ⌥Space opens a small panel with a real note in Folevi's editor. New notes go to Drafts, or to a folder you pick.
- In the panel you can send the note to the main window (⌘Return), paste in a screenshot (⇧⌘5), pin the panel on top, or open it as a window.

### Improved

- Settings > General on the Mac calls the shortcut Menu bar note. Right-click the menu bar icon for the menu it had before.

## Version 1.9.80: Big update

Released 2026-11-28 06:10:42+06:00 (build 111, tag v1.9.80)

Every Folevi app is free now, with new Folevi Cloud plans, and Foli AI works on your own AI key.

### Added

- New plans: every app is free, and you pay only for Folevi Cloud. Free, Core ($2 a month), Pro ($4) and Pro AI ($10), with no device limit on any plan and credit packs on every plan.
- Foli AI on your own Anthropic, OpenAI or Google Gemini key, on every plan, with no credits used.
- A switch to turn Foli AI off for a whole workspace, in Settings > Workspace > Privacy.

### Improved

- Core no longer blocks Foli AI: turning it off is a setting, for yourself or for a workspace.
- About, sign-up and emails name Folevi's operator, Space Cherries LLC.
- On a public or shared computer, your AI key is never saved to disk.

## Version 1.8.80: Small update

Released 2026-11-27 09:48:23+06:00 (build 110, tag v1.8.80)

The sidebar gets a More section and Customize sidebar, on the web and in the Mac app.

### Added

- A More section in the sidebar holds Shared with Me, Changes and Templates until you need them.
- Customize sidebar: choose which items stay on the sidebar and which sit under More, reorder them, and reset to default. Right-click an item to move it.

### Improved

- iPhone Home shows two lines of tags.

## Version 1.8.79: Small update

Released 2026-11-26 19:33:04+06:00 (build 109, tag v1.8.79)

Spell check stops mistaking English lines for another language, and the Mac, iPad and iPhone apps get a Writing section in Settings.

### Added

- Settings > Writing in the Mac, iPad and iPhone apps: turn spell check and next-word prediction on or off, choose American or British English, and manage your dictionary and ignored words.

### Improved

- Spell check reads long notes faster.

### Fixed

- English headings and short lines are no longer checked as Portuguese or another language, which underlined correct words and offered wrong suggestions.

## Version 1.8.78: Big update

Released 2026-11-26 14:14:27+06:00 (build 108, tag v1.8.78)

Built-in spell check with suggestions and next-word prediction on Tab, a fuller Apple Notes import, and a cleaner, more consistent interface everywhere.

### Added

- Spell check in every app, with suggestions in the right-click menu, on a click and above the phone keyboard, in nine languages.
- Next-word prediction: press Tab to take the suggested word, and again for the next.
- Beta labels for Folevi for Linux and Folevi Server.

### Improved

- Apple Notes import brings every attachment, tags, empty folders and the original dates.
- Every button, field and menu follows one size and spacing system.
- Menus have one clear separator style, matching rows and no empty space before the icons.
- Home always stays in view in the tab strip.
- Floating notes show the note's colour from edge to edge.
- Clicks show at once and signing in takes one round trip less, on the web and the Mac.
- Folevi Server keeps accounts when its address changes, and Windows reaches home servers over plain http.
- Security fixes across the backend, the web app, the apps and Folevi Server.

### Fixed

- Pickers such as Move to folder no longer cut off their last row on a short window.
- Version history's top bar no longer sits under the window's buttons.
- The typing cursor shows in the Vault's passcode field and every other dark field.
- Desktop library: two writes to the same file can no longer both win.

## Version 1.7.78: Big update

Released 2026-11-26 00:24:24+06:00 (build 107, tag v1.7.78)

Float any note in its own always-on-top window, automatic updates and much more for Windows and Linux, and smoother tabs.

### Added

- Float this note: open a note in a small floating window that stays on top, from a tab or a note's right-click menu, on Mac, Windows and in Chrome or Edge
- Windows and Linux: automatic updates, Your own server, app lock with Windows Hello, background sync, Jump List, Dropbox and Google Drive, notification actions, call recording, window restore, Windows Share and text in images

### Improved

- Joined notes stay in their own tab group when you switch between them
- The pin on a long tab name stays visible when you hover it, and the New note button has room on the right
- The Windows and Linux apps call themselves by their own names, not the Mac or a browser

### Fixed

- Table text no longer rewraps when you click into a note

## Version 1.6.78: Big update

Released 2026-11-25 13:33:54+06:00 (build 102, tag v1.6.78)

Every Folevi app can now sign in to a Folevi Server, the self-hosted Folevi for a NAS or a Linux server. The web app and the Mac app are faster, and Foli AI can run on OpenAI and Anthropic models as well as Google Gemini.

### Added

- "Your own server" sign-in on the web, Mac, iPhone, iPad, Android, Windows and Linux, by address, QR code or on your home network.
- A Downloads page with every Folevi download in one place.
- Linux: apt and dnf repositories, and the .deb and .rpm add the repository when installed, so Folevi updates with the rest of the system.
- Foli AI: an administrator can pick Google Gemini, OpenAI or Anthropic for each feature.

### Improved

- All notes and Home answer a click in under a fifth of a second on the web.
- Lists, search and long notes load less data, so they open sooner.
- Folevi for Mac starts faster and uses less energy in the background.
- Mac: Home scrolls smoothly, folders are less round, and Show all tabs has a new look.
- Dialogs and the command palette fade out when they close instead of vanishing.

### Fixed

- On iPhone and iPad, a sign-in that was waiting is still there after the app restarts.

## Version 1.5.78: Small update

Released 2026-11-25 06:39:59+06:00 (build 101, tag v1.5.78)

Folevi for iPhone and iPad gets its widgets, Siri and Shortcuts back, a clearer sync sheet, and iPhone Duo keeps clear of the fold.

### Added

- Widgets, the Control Center control, Siri and Shortcuts, and Spotlight search on iPhone and iPad.

### Improved

- The sync sheet on iPhone shows a clear status, when it last synced and what is waiting, on one card.
- Sync status uses the same words on every screen.
- Lists that fail to load show it and try again instead of taking the page down.
- The starter note reads right on phones, tablets and computers.
- On iPhone, the top bar has more room around its buttons, and what scrolls under it fades out softly instead of being cut off by a hard line.
- iPhone screens show their last-known counts and lists right away instead of filling in a moment later.
- On iPhone, notes, tasks, pictures and pages you have seen before show at once when you come back, pages slide in complete, and pressing a card no longer flashes while you scroll.
- On iPhone, finished tasks and swiped-away notes slide and fold out instead of vanishing, scrolling a list starts at once, the month opens smoothly, the tab bar moves with the screen, and notes open sooner.
- On iPad, the sidebar slides in and out with the page, Home and the sidebar show their counts and lists at once, tabs keep their titles, taps on the sidebar and tabs show, the note's tool bar rides up with the keyboard, and menus and panels open and close on one quick motion.
- On iPhone Duo, folding and unfolding keeps the open note, where you were typing and the keyboard; the sidebar no longer slides in on top of the unfold and follows the hinge; dialogs, menus, toasts and the note's tool bar stay clear of the fold and of the status bar on the side.

### Fixed

- On iPhone Duo partly open, the sidebar keeps to its side of the fold and nothing sits in the crease.
- Links from widgets and Shortcuts, and returning to the app, now reach the page.
- A note's small title no longer sits over the Back button.
- Foli AI's message box stays above the keyboard on iPhone, and the sheet opens without jumping.
- Closing Foli AI or tapping Done on iPhone, the keyboard leaves with it and nothing under it shows blank.

## Version 1.5.77: Small update

Released 2026-11-25 04:56:22+06:00 (build 92, tag v1.5.77)

Folevi for Windows uses less memory: Quick Add opens its window when first used, and the app's pages are installed as files.

### Improved

- Windows: Folevi uses about a quarter less memory than before (Quick Add's window opens when you first use it, and the app's pages are installed beside it instead of inside it).

## Version 1.5.76: Small update

Released 2026-11-25 00:45:13+06:00 (build 91, tag v1.5.76)

Folevi on iPhone no longer builds up memory as you open notes.

### Fixed

- On iPhone, each note you opened and closed stayed in memory; now it's let go.

## Version 1.5.75: Small update

Released 2026-11-24 21:30:14+06:00 (build 90, tag v1.5.75)

Folevi on iPhone uses less memory as you open and close notes.

### Improved

- Moving between screens on iPhone keeps less in memory afterwards.

## Version 1.5.74: Small update

Released 2026-11-24 19:58:58+06:00 (build 89, tag v1.5.74)

A tidier, steadier Folevi on iPhone and iPad.

### Improved

- Calendar's month handle, a note's folder chip and Foli AI's Add button are easier to tap.
- Keep notes on my devices blocks Folevi's servers from the moment the app opens.

## Version 1.5.73: Small update

Released 2026-11-24 19:03:37+06:00 (build 88, tag v1.5.73)

Folevi for Mac is the web app in a Mac window again, smaller and lighter, and Folevi for Windows arrives as a test build for Arm and Intel/AMD PCs.

### Added

- Folevi for Windows: a test build for Arm and for Intel and AMD PCs, each native, from folevi.com/download/windows. It is unsigned for now, so Windows asks you to confirm it, and it does not update itself yet.

### Improved

- Mac: the window shows Folevi's own sidebar, tabs and top bar, the same as on the web, Windows and Linux.
- Mac: Settings opens in the main window.
- Mac: the menu bar, Quick Add from any app, the menu bar icon, Spotlight, Shortcuts, Share and Services stay.

### Breaking changes

- Mac: floating note windows are gone. Notes open in tabs.

## Version 1.5.72: Small update

Released 2026-11-24 18:18:21+06:00 (build 87, tag v1.5.72)

Folevi for iPhone, iPad and Android is now one app, built from the same web app as everywhere else.

### Added

- One app for iPhone, iPad, iPhone Duo and Android, with the web app's own screens and layouts.

### Improved

- The iPhone and iPad app is about half the size.

## Version 1.5.71: Small update

Released 2026-11-24 13:21:54+06:00 (build 86, tag v1.5.71)

Folevi for Mac opens pages in tabs like the web app and feels more at home on the Mac.

### Improved

- Mac: notes, folders and lists open in a new tab exactly as they do on the web, and Back and Forward move inside a tab.
- Mac: Ask Foli AI sits in the toolbar.
- Mac: New Folder is ⇧⌘N.
- Mac: "Star" is now "Bookmark", as on the web.
- Mac: calmer motion with no bounce, plus menu and speed fixes.

## Version 1.5.70: Small update

Released 2026-11-24 13:07:28+06:00 (build 85, tag v1.5.70)

iPhone and iPad built from the same code as Folevi's other apps.

### Improved

- iPhone and iPad: the redesign and the iPhone Duo window now come from the same code as Folevi for Mac and Android.

## Version 1.5.69: Small update

Released 2026-11-24 09:17:46+06:00 (build 84, tag v1.5.69)

Folevi on iPhone Duo: the iPad's window when open, the iPhone's when closed.

### Added

- iPhone Duo: open, Folevi shows the iPad's window, with the toolbar and the note's tools in the column at the side, as when the phone is closed.

### Improved

- iPhone Duo: the sidebar stays beside your note, and partly folded it reaches the fold, so the list and the note each have a side.
- iPhone Duo: fold or unfold while you type, and the note, your text, the cursor and the keyboard come along.

### Fixed

- iPhone Duo: the sidebar no longer stays hidden after you fold and unfold the phone.

## Version 1.5.68: Small update

Released 2026-11-24 07:43:25+06:00 (build 83, tag v1.5.68)

Folevi for Mac opens signed-in accounts again.

### Fixed

- Mac: after updating to 1.5.66, a Mac signed in to a Folevi account stayed on the loading screen. It opens again.

## Version 1.5.67: Small update

Released 2026-11-24 07:30:13+06:00 (build 82, tag v1.5.67)

iPhone and iPad, built the native way like Folevi for Mac.

### Improved

- iPad: a native window with the system sidebar, the system toolbar with New note and search, and your tabs in a row under it, as Safari has them.
- iPad: a note's Style, Format, Insert and Foli AI open in the side panel.
- iPhone: Settings, Tasks, Calendar, Search, Tags and note and folder lists use the system's own lists and swipe actions.

## Version 1.5.66: Small update

Released 2026-11-24 06:37:46+06:00 (build 81, tag v1.5.66)

Folevi for Mac is rebuilt with the Mac's own window, sidebar, toolbar and inspector.

### Improved

- Mac: the app's screens are rebuilt with the Mac's own controls. Your notes, settings, sign-in and encryption keys carry over as it updates.
- Mac: hide the sidebar, search from the toolbar, and open a note's tools in a panel beside it.
- Mac: each screen's actions sit in the toolbar next to New Note, with Back and Forward at its start.
- Mac: view choices such as list or grid use the standard segmented control.
- iPhone and iPad: the + button uses the system's prominent glass, the search button has a title, and tag chips and iPad's Back and Forward are easier to tap.

## Version 1.5.65: Small update

Released 2026-11-23 22:09:59+06:00 (build 80, tag v1.5.65)

A new look for iPhone and iPad, in step with Folevi for Mac.

### Improved

- iPhone: every screen sits on a soft grey, its lists on rounded cards, with no lines between rows.
- iPhone: each top bar ends the same way, with the screen's actions, a black + for something new and a search button.
- iPhone: Home starts with your places and Catch me up, then Recent, Bookmarks, Folders and tags you can tap.
- iPhone: Tasks and Calendar keep each day's tasks together on a card.
- iPad: each screen has its own top bar inside the page, with Back, Forward, New note and search.
- iPad: a note's tools sit in a flat panel beside it, and the sidebar is slimmer.

### Fixed

- iPhone: Home no longer slides to one side while it loads.

## Version 1.5.64: Small update

Released 2026-11-22 08:28:24+06:00 (build 79, tag v1.5.64)

Smoother scrolling through folders and notes on the Mac, and All folders on the iPhone opens the right screen.

### Improved

- Folder cards scroll from a picture, so a large folder grid and Home scroll with far fewer dropped frames on the Mac.
- Note card shadows are drawn once and shared, so All Notes on the Mac drops about half as many frames while scrolling.

### Fixed

- On the iPhone, Home's Folders menu > All Folders opens the folders grid instead of All Notes.

## Version 1.5.63: Small update

Released 2026-11-21 15:28:49+06:00 (build 78, tag v1.5.63)

Search moves to the bottom of the iPhone above the keyboard, motion feels smoother across the apps, and card shadows are never cut off.

### Improved

- iPhone search: the search field and its close button sit at the bottom of the screen and rise with the keyboard, with the filters just above, as iOS 26 does.
- Smoother motion on the Mac, iPhone and iPad: glass appears and leaves with a soft materialize, presses spring back without wobble, swipe rows follow a quick flick, and the Mac's card search grows into the field.
- Quick add on iPhone and iPad: the Task and Note switch matches the one in Foli AI and runs across the sheet.

### Fixed

- Card shadows on the iPhone, iPad and Mac Home rows fade out naturally instead of being cut off in a straight line.
- The iPhone's toast and the graph's camera move now respect Reduce Motion.

## Version 1.5.62: Small update

Released 2026-11-21 10:46:15+06:00 (build 77, tag v1.5.62)

Folder cards fit their words on iPhone, Back always takes you back, and Home's picture in Show All Tabs is drawn properly with room to breathe.

### Improved

- iPhone Home: bigger note and folder cards, evenly spaced, with the next one peeking in.
- Show All Tabs on the web, Mac and iPad: Home is drawn as your latest notes and folders, with room between the rows, and other tabs' pictures fit without being cut off.

### Fixed

- iPhone and iPad folder cards: a long folder name no longer pushes the last-edited date off the card.
- Back now works in a tab you opened from a page, like Home's See all, a folder or a note in a list: it closes that tab and takes you back to where you were, on the web, Mac and iPad.

## Version 1.5.61: Small update

Released 2026-11-21 10:25:19+06:00 (build 76, tag v1.5.61)

Folder cards fit their words on iPhone, and Home's picture in Show All Tabs has room to breathe.

### Improved

- iPhone Home: bigger note and folder cards, evenly spaced, with the next one peeking in.
- Show All Tabs: Home is drawn with its latest notes and folders on the web too, with more room between the rows.

### Fixed

- iPhone and iPad folder cards: a long folder name no longer pushes the last-edited date off the card.

## Version 1.5.60: Small update

Released 2026-11-21 10:02:53+06:00 (build 75, tag v1.5.60)

Back always takes you back, and Show All Tabs pictures Home properly.

### Improved

- Show All Tabs on the Mac and iPad: Home is drawn as your latest notes and folders, whole, and other tabs' pictures fit without being cut off.

### Fixed

- Back now works in a tab you opened from a page, like Home's See all, a folder or a note in a list: it closes that tab and takes you back to where you were, on the web, Mac and iPad.

## Version 1.5.59: Small update

Released 2026-11-21 09:35:05+06:00 (build 74, tag v1.5.59)

Folder cards look cleaner: corners that line up, a fully frosted front so names read clearly, and tighter rows on Home.

### Improved

- Folder cards on the web, Mac, iPad and iPhone: the front is fully frosted, so a folder's name, counts and last change read clearly over the notes inside.
- Home on the Mac and the web: less space between a section's title and its cards, and between sections.

### Fixed

- Folder cards: the folder's back no longer peeks out past the front's bottom corners, and a subfolder's outline no longer shows through the folder.

## Version 1.5.58: Small update

Released 2026-11-20 17:43:36+06:00 (build 73, tag v1.5.58)

Folders get a new look: frosted fronts with the notes inside, subfolders stacked behind, and smaller cards on the web and the Mac.

### Improved

- Folder cards on the web, Mac, iPad and iPhone: up to five notes inside drawn as note cards, up to two subfolders stacked behind, and a see-through front with the name, counts and last change.
- Folder and note cards are 25% smaller on the web and the Mac, so more fit in a row.
- The folder icon in the sidebar shows a page inside, or a stack when the folder has subfolders.

## Version 1.5.57: Small update

Released 2026-11-20 11:04:41+06:00 (build 72, tag v1.5.57)

Offline & sync works properly again, Catch me up explains itself, and the iPhone gets a round of polish.

### Improved

- Catch me up: one clear page with Foli AI's flower, what it reads and what the brief holds, and a Write my brief button
- iPhone: the sync details show each state with its own mark and a tidy list, and a button only when there's something to do
- iPhone: Foli AI's message box sits on its own card, apart from the replies, and Send shows once you've typed
- iPhone and iPad: Quick add has a full-width Task / Note switch, and its add button shows once you've typed
- iPhone: a sheet's round buttons have room between them, and Home's counts are quieter badges
- Settings: App lock (Face ID or passcode) is named for what it is and sits with Security; Devices is Signed-in devices

### Fixed

- Offline & sync: Notes kept and Space used show again on iPhone, iPad and Mac, and Download everything now shows its progress

## Version 1.5.56: Small update

Released 2026-11-20 08:47:32+06:00 (build 71, tag v1.5.56)

On iPhone, a note's own bars are back, and they now trade places smoothly with the tab bar.

### Improved

- iPhone: a note's bars are Folevi's again (the place at the top, the tools, Foli AI and + at the bottom)
- iPhone: opening or closing a note swaps the tab bar and the note's bars in place, instead of the bars sliding in and out with the page

## Version 1.5.55: Small update

Released 2026-11-20 08:01:46+06:00 (build 70, tag v1.5.55)

On iPhone, a note now uses iOS's own bars, so moving between your lists and a note feels smooth.

### Improved

- iPhone: opening or closing a note turns the tab bar into the note's toolbar in place, instead of the note's buttons sliding in and out with the page
- iPhone: a note's Back, place, Share and menu sit in iOS's own top bar, and its tools in iOS's own bottom bar

## Version 1.5.54: Small update

Released 2026-11-19 22:59:23+06:00 (build 69, tag v1.5.54)

New note moves to the top bar on Mac and iPad, the iPhone shows whether your notes are synced, and the iPad gets a round of fixes.

### Added

- iPhone: a cloud beside the bell on Home shows whether everything is synced. Tap it for the details and Retry

### Improved

- Mac and iPad: New note is a black button in the top bar, right after your tabs, and no longer in the sidebar
- iPad: your account sits in the top left corner, and the sidebar starts with the page you're on
- iPad: the menu button on note and folder cards is lighter
- iPad: smoother on big libraries: card pictures load in the background, and the window redraws less
- iPhone Duo: with the phone open, the note beside the list is the last one you opened, and card titles no longer break mid-word

### Fixed

- iPad: tapping the cloud now shows the sync details, and no longer blocks your next tap
- iPad: closing a note's Style or Format panel no longer leaves a ring or a tooltip behind
- Phones: the first-launch screens no longer slide sideways
- Notes: closing the tools panel keeps your cursor where you were typing

## Version 1.5.53: Small update

Released 2026-11-19 19:37:45+06:00 (build 68, tag v1.5.53)

Foli AI is in the iPhone's tab bar, Folevi works on iPhone Duo, and the first screens say less.

### Added

- iPhone Duo: open, the tabs become a sidebar and a note opens beside its list; closed, the note's buttons sit in iOS's side bars. Folding or unfolding keeps the note open, with your text and the keyboard where they were

### Improved

- iPhone: Foli AI is a tab, after Calendar, for people who have it, and opens over the screen you're on. The + button sits on its own at the top
- Every platform: the first-launch screens have much less small print
- Website: the product pages show what changed in 1.5.50 to 1.5.52

## Version 1.5.52: Small update

Released 2026-11-19 17:43:27+06:00 (build 67, tag v1.5.52)

Note lists on the Mac, iPad and web have a Filter notes field you can always see.

### Added

- Mac, iPad and web: All notes, Bookmarks, Drafts, Archive, Trash, Templates, folders and tags have a Filter notes field with a filter icon. It narrows the list by title or text, and Escape clears it

## Version 1.5.51: Small update

Released 2026-11-19 15:26:19+06:00 (build 66, tag v1.5.51)

A calmer iPhone Home and top bar, a list filter you can always see, and a long round of note editor fixes on every platform.

### Improved

- iPhone: no bar over the tab bar. Foli AI and + sit together in the top bar, and the flower shows only where Foli AI is on
- iPhone: the account button has no glass circle, and a workspace's logo shows your picture small on its corner
- iPhone: All folders and Foli DNA are on Home instead of in a menu
- iPhone: Notifications has no settings button, and Unread shows its count in full
- Every platform: the field that filters a list says Filter notes, Filter folders or Filter tags, with a filter icon. On iPhone it's always at the top of the list, with no pull needed
- Editor: Enter, Backspace and Tab stay fast in a long note, moving between lines no longer redraws the page, and long notes save with less work
- Editor: paste, copy and cut, pictures, recordings, code, columns, tables and databases, from the audit of 19 November
- Canvases: undo keeps what others drew, nothing is lost at the size limit, and touch behaves
- iPhone and iPad: the line you're writing stays above the keyboard

### Fixed

- iPhone: closing Search takes you back to where you opened it
- iPhone and iPad: Return in a to-do or a toggle keeps the words after the caret
- iPhone and iPad: typing is saved as the app goes to the background
- Editor: a note changed on another device opens with the newer text, and an edit never replaces it unseen
- Sync: a resent edit never replaces another device's change, and a long queue of edits drains
- Editor: a field being typed in inside a block is saved as you go, and a Vault note asks before discarding
- Editor: a new note's title keeps the caret when the tools panel opens
- Touch: a block dragged with a finger always lands or goes back, and a long press while writing is iOS's own

## Version 1.5.50: Big update

Released 2026-11-19 14:17:51+06:00 (build 65, tag v1.5.50)

iPhone and iPad: Folevi looks like an iOS 26 app now. The iPhone uses the system tab bar, bars, menus and sheets, and the iPad's wide layout is laid out like Folevi for Mac. Notes keep their own fonts.

### Added

- iPhone: Search is its own tab, next to Home, Tasks and Calendar
- iPhone: Ask Foli AI and the + button sit in a bar just above the tab bar
- iPhone: Settings has a search field, and Appearance shows the theme as three pictures of the iPhone
- iPad: in the wide layout, tabs along the top, the sidebar, and each screen in a rounded card with its controls floating in glass, as on the Mac
- iPad: Settings opens in a sheet with a list of categories on the left and a working search field

### Improved

- iPhone: large titles that shrink as you scroll, the system Back button and edge swipe, and glass buttons in the bars
- iPhone: the system's menus, with Folevi's icons, for "…" buttons, the Create menu and a long press on a note or row
- iPhone: sheets are the system's glass sheets, with a drag handle and a round close button
- iPhone: interface text is SF Pro at Apple's text sizes and follows your text size setting; notes, note cards and the editor keep Instrument Sans and Spectral
- iPhone: a task's status is a segmented control, and its priority and assignee are menus
- iPhone: the Vault shows its state under its title, with Lock and "…" in the bar
- iPhone and iPad: no lines between the rows of a list, with the same spacing
- iPad: Home, the lists, folders, Tasks, Calendar, the Vault, a note's tools, notifications and Help use the Mac's native screens
- iPad: dialogs open as sheets, the bell opens a popover, and confirmations are system alerts
- iPhone and iPad: Folevi lets go of note covers and card text when the device runs low on memory, and lists scroll more smoothly

### Fixed

- iPhone and iPad: in dark mode a switch that was on was hard to see; it's now graphite, so the white knob shows

## Version 1.4.50: Small update

Released 2026-11-19 11:15:21+06:00 (build 64, tag v1.4.50)

Mac: smoother scrolling in lists, cleaner lists with no lines between rows, and a tab's close button always at the tab's left edge.

### Improved

- Mac: lists scroll more smoothly with the pointer over them (Home, notes, folders, tasks); rows show no hover while a list is moving
- Mac: no lines between the rows of a list (tasks, notes and folders in list view, the Vault's passwords, calendars, Help's shortcuts), with the same spacing
- Mac: a tab's close button is always at the tab's left edge, whatever the tab's width
- Mac: no blur at the bottom of the Foli AI panel
- Mac: Folevi lets go of more memory when the Mac runs low
- Web: the Vault, the theme picker, text fields, Tasks and Calendar take the polish the Mac got in 1.4.49

### Fixed

- Mac: the date picker, the list of times and the time zone list stayed in memory after they closed
- Mac: with more than one window, note covers and card text could stop loading after the first window was closed
- Mac: the title bar's tabs were drawn again at every move of the caret in a note

## Version 1.4.49: Small update

Released 2026-11-19 08:03:11+06:00 (build 63, tag v1.4.49)

Mac: a calmer, more consistent look across menus, fields, shadows, the Vault, Tasks and Calendar, and task dialogs that show their panel again.

### Improved

- Mac: menus, popovers and the bar over a note are glass, and every menu has taller rows with icons
- Mac: one text field everywhere, taller, with a visible edge and a clear active state
- Mac: one segmented control, the pill, at one size
- Mac: lighter shadows, the same everywhere
- Mac: Settings shows the theme as three pictures of the window
- Mac: the Vault's Add dialog and its settings are redesigned, with named groups and one control per row
- Mac: the month in Calendar fits the window, and its side list scrolls on its own
- Mac: Tasks has a magnifier in its filter, even spacing between a task's details and matching day headings
- Mac: the task dialogs use one kind of control, and calendar colors are a row of dots

### Fixed

- Mac: Edit task, Move task, Quick add and Subscribe opened with no panel behind their fields
- Mac: a done task's checkbox was invisible in Completed, the Calendar's day list and Agenda
- Mac: the list of times in a task dialog was see-through
- Mac: a note's panel covered the note's words in windows narrower than about 1490 points
- Mac: the open tab could end up under the arrows when the tabs first overflowed
- Mac: Notes was cut off in the Vault's Add dialog
- Mac: words in the Style panel sat against the edge of their highlight
- Mac: every day heading in Agenda was red; now only Overdue is

## Version 1.4.48: Small update

Released 2026-11-18 21:48:57+06:00 (build 62, tag v1.4.48)

iPhone and iPad: plain notes with page breaks show each page as a card, as on the web and Mac.

### Improved

- iPhone: a plain note with page breaks shows its pages as cards on a light grey background with a soft shadow

### Fixed

- iPhone and iPad: in dark mode, page cards stand out from the background

## Version 1.4.47: Small update

Released 2026-11-18 21:29:47+06:00 (build 61, tag v1.4.47)

Notes open with Foli AI ready beside them, tab thumbnails show each note's real card, and the Mac's two sidebars match.

### Improved

- Every note opens with Foli AI on the right, or Insert when Foli AI is off; close it and it stays closed until you open a panel again
- Mac: Show All Tabs and the tab preview show each note as its card, with its colors, cover, title and folder, never cut off
- Mac: the left sidebar and the right panel are the same width
- A lighter, softer shadow under the note's bottom bar

### Fixed

- Mac: the tab preview sometimes didn't show when moving from one tab to the next
- Mac: the bottom of the right panel looked cut off

## Version 1.4.46: Small update

Released 2026-11-18 20:55:50+06:00 (build 60, tag v1.4.46)

Notes look cleaner and the Mac works more like the web: a plain note is one flat page, every tab is the same width, and the note's tools sit in the sidebar.

### Improved

- A note with no style is one flat page with no card around it; with page breaks, its pages become cards on a light grey background
- Softer shadows under note pages
- The space around a note grows and shrinks smoothly with the window
- Mac: every tab in the title bar is the same width, and together they fill the bar
- Mac: Show All Tabs shows each tab as you last saw it, notes in their colors and folders with their notes
- Mac: on a note the sidebar shows its contents, comments, tasks, attachments and find, with a switch back to your folders beside the sidebar button; Style, Format, Insert and Foli AI stay on the right
- Mac: Sort comes before the view switch on folder pages, as on the web

### Fixed

- Mac: the sync status opened its details far below its button
- Mac: the view switch, Sort and More buttons on folder pages did nothing when clicked

## Version 1.4.45: Small update

Released 2026-11-18 18:36:09+06:00 (build 59, tag v1.4.45)

Folevi for Mac uses less memory and battery, keeps tabs tidy and fixes a few rare glitches.

### Improved

- Short tabs are only as wide as their title
- Show All Tabs sits right after Home
- Closed tabs and windows give their memory back
- Less battery use while Folevi sits idle or in the background
- Foli DNA stays smooth while you pan and hover over large maps
- Smoother scrolling through Home's cards

### Fixed

- A note could stay covered, or Folevi could keep connecting, after one unreadable update from the editor
- Switching tabs quickly while the editor reloaded could show the wrong note
- Pressing the Quick Add shortcut twice quickly made the panel disappear

## Version 1.4.44: Big update

Released 2026-11-18 13:23:31+06:00 (build 58, tag v1.4.44)

Folevi for Mac looks and feels like a native macOS app: tabs in the title bar like Finder, Liquid Glass controls, a roomier sidebar, a new Settings window and the system font throughout, with notes keeping their own fonts.

### Added

- Tabs in the title bar like Finder's, the open tab in Liquid Glass, with Back, Forward and Show All Tabs beside them
- A Settings window of its own, with a category list and search
- The sync status in the title bar, beside notifications

### Improved

- A roomier sidebar with taller rows and clearer sections
- One button size and the system font across the app; notes and folders keep their own fonts
- Folevi's own icons throughout, and the Foli AI flower for Foli AI
- The floating Foli AI chat on Liquid Glass, with answers easier to read
- Nothing floats over a note, so the page starts right at the top
- Quieter title bar while switching tabs

### Fixed

- The open tab's shadow was cut off
- Lines of a Foli AI answer could be drawn over each other
- The Stop button was cut off while Foli AI was writing
- The Vault showed a light band across its top

### Breaking changes

- Folevi for Mac now needs macOS 26 or later; Macs on earlier versions keep Folevi 1.3.44

## Version 1.3.44: Small update

Released 2026-11-17 14:51:01+06:00 (build 57, tag v1.3.44)

iPhone and iPad catch up with the web and Mac: the note menu, tags, sharing, the iPad menu bar, a calmer Home and note bars that match the page

### Added

- iPhone: the Vault is on Home, in the card with Templates, Archive and Trash, once you have one
- iPhone: a note's menu has everything the web's has, including Info, Related notes, Save as template, Move to the Vault, Review this note, Show editors and Print
- iPhone: add tags to notes from Info or by selecting notes, and rename, recolour or delete a tag by holding it on Home
- iPhone: a Tags page, and folders shared with you in Shared with Me
- iPhone: Share and Invite people in a folder's menu, and moving notes or folders to another place
- iPhone: Foli DNA's saved views in Home's menu
- iPad: the menu bar, with the Mac's menus and keyboard shortcuts, including New Tab, New Folder, Move to, Copy Link, Find and Print
- iPad: Settings > This device, for the Face ID lock, in the wide layout
- iPad: a right-click menu on empty space, ⌘-click or middle-click a folder to open it in a background tab, and box select and scroll zoom in Foli DNA

### Improved

- iPhone and iPad: a note's top and bottom bars take the page's own colour, light or dark, instead of a dark band over light notes
- iPhone: Home is calmer, with no lines inside its cards and a lighter grey
- iPad: your tabs and the open page come back after the app restarts
- iPad: downloads from a notification can be saved to Files

### Fixed

- iPad: Import, profile photo, Vault upload and download, saving the Vault recovery key and Foli AI's Download Markdown now work in the wide layout
- iPhone: Move to Trash moves a note to Trash, with Undo, instead of asking to delete it permanently
- iPhone: a note in Trash offers Restore and Delete permanently
- iPhone and iPad: Reviews opened from a note or Foli AI, Create a workspace, the Inbox link and Foli DNA links from a note open the right page
- iPhone: Help from the account sheet opens in the app

## Version 1.3.43: Small update

Released 2026-11-16 09:19:04+06:00 (build 56, tag v1.3.43)

A new iPhone Home with tiles and rounded cards, the folder menu in each card's corner, and a polish pass on every platform

### Improved

- iPhone Home: Catch me up is its own card, All notes, Drafts, Shared with Me and Changes are tiles, and Bookmarks, Tags and the rest sit in rounded cards without long hairline lists
- Folder cards on the web, Mac and iPad: the "..." button sits in the front pocket's top-right corner, clear of the folder name
- iPhone and iPad: Reduce Motion is respected everywhere, including Foli AI answers, which appear whole
- Every platform: buttons press the same gentle way, numbers that change (counts, timers, task times) no longer shift their neighbours, and small buttons are easier to tap
- iPad: icon buttons are full 44-point targets, and note and folder card menus stay clear of their titles
- Menus and popovers open faster on the web and Mac, and close with a short fade on iPhone
- Pictures, avatars and workspace logos get a soft outline that works in light and dark
- Toasts fade out gently, and the selection bar leaves with a fade instead of sliding off
- Mac: Ask Foli AI and Catch me up no longer lift on hover

### Fixed

- PDF text is searchable on the web again
- Full-screen canvases at phone width: tools fold into More instead of scrolling sideways
- Switching to a recent tab after a reload shows its note right away instead of a loading placeholder

## Version 1.3.42: Small update

Released 2026-11-16 05:27:29+06:00 (build 55, tag v1.3.42)

Steadier Foli AI and Quick Add: replies stay in their own chat, failed sends keep your words, and late saves never clear newer typing

### Fixed

- Foli AI on iPhone, iPad and Mac: an answer that arrives after you open another chat stays in its own conversation
- Foli AI: a question or edit that fails to send is put back in the box, ready to try again
- Quick Add: a save that finishes late no longer closes or clears what you typed after it
- Quick Add on iPhone, iPad and Mac: if a capture can't be kept on the device, it says so and keeps your draft
- Mac: Foli AI keeps following a long answer to its end while it streams
- iPhone and iPad: less scrolling work while a Foli AI answer streams

## Version 1.3.41: Small update

Released 2026-11-15 18:17:40+06:00 (build 54, tag v1.3.41)

Shared folder invitations on iPhone and iPad, and encrypted notes that keep their card's look

### Fixed

- iPhone and iPad: an invitation to a shared folder can be accepted or declined from Notifications, and accepting opens it under Shared with Me
- End-to-end encrypted notes keep their card's look on every device

## Version 1.3.40: Small update

Released 2026-11-15 13:47:35+06:00 (build 53, tag v1.3.40)

Steadier capture, sharing and Foli AI on iPhone and iPad, and interrupted gestures that no longer act on their own

### Improved

- Foli AI: long answers stream with less work per word, and the chat follows new text at the end but keeps your place when you scroll up to read
- iPad: the open screen stays when Split View or Stage Manager moves the window between the narrow and wide layouts
- iPhone tables: the add-row and add-column buttons are a full finger's size

### Fixed

- iPhone and iPad: New folder and Quick task in the Create menu work, and Quick Add from a widget, the control, a link or Cmd+Shift+A opens the capture sheet
- iPhone: Share on a note opens sharing instead of a placeholder
- iPhone: going back to a note's tab shows that note again
- Quick capture keeps words typed while a task is saving, and an item saved on the device for later is sent only once
- Website: pressing Add twice quickly makes one task
- Tasks: tapping a task again while it is being checked off leaves it open
- Tasks you can only view can no longer be marked done from the task sheet
- Swipe rows and sheets: an interrupted swipe or drag, or a second finger, no longer runs the swipe action or closes the sheet with your typing
- iPad: a floating keyboard, or one in another window, no longer pushes the note up
- Mac: reopening Quick Add brings back what you had started typing

## Version 1.3.39: Big update

Released 2026-11-13 07:01:29+06:00 (build 52, tag v1.3.39)

A sturdier note editor: nothing typed or drawn is lost, one undo, tables that work like a grid, and spell check

### Added

- Spell check in notes: misspelt words are underlined, with guesses, Learn and Ignore in the text menu (on from the start on the Mac; English on the website)
- Tables: select a range of cells, copy and paste with spreadsheets, drag a column's edge to resize it, and drag rows and columns to a new place
- Flowcharts: copy, cut and paste shapes, pinch to zoom on a trackpad, and the canvas follows when you drag to its edge
- Images resize by dragging their edges
- The arrow keys move into and out of a synced block

### Improved

- Undo: a flowchart, mind map or wireframe shares one undo with its note, Cmd+Z in a label takes back the typing first, and undo still works after switching tabs or notes
- Pasted text joins the line you are on, and Cmd+Shift+V pastes plain text
- The / and @ menus open only when typed and close when nothing matches
- Mac: Edit > Undo and Redo use the note's own history, the keyboard returns to the note with the caret where it was after the Cmd+K palette or a dialog, and Paste from the right-click menu keeps files and Folevi blocks

### Fixed

- Mac: what you just typed or drew is saved before the app quits or a window closes
- Text being typed in a flowchart, mind map, sticky note or wireframe is saved as you type and when you leave
- Changes to a canvas from another device merge with yours instead of replacing them
- A recording is kept when you leave its note
- Table rows no longer jump or vanish while you type under a sort or filter
- Format shortcuts no longer change the note while you are working in a canvas or another field
- Tab in a code block no longer deletes a selection, and Turn into To-do keeps a task's details

## Version 1.2.39: Small update

Released 2026-11-08 17:50:18+06:00 (build 51, tag v1.2.39)

Less work while scrolling on iPhone and iPad

### Improved

- iPhone and iPad: less work while scrolling notes, cards and long notes, and the app now rests when the keyboard is up and nothing is moving

## Version 1.2.38: Small update

Released 2026-11-08 12:53:34+06:00 (build 50, tag v1.2.38)

Folders look like real folders, and folevi.com shows the real app

### Improved

- Folder cards on the web, Mac, iPhone and iPad look like a folder: a tab with a sloped shoulder, softer colour, and the name with how many notes and when it last changed under it
- Home: the AI credits note under Catch me up runs the full width
- folevi.com: a new home page with the Mac and iPhone apps playing in the hero, plus updated features, pricing, apps and compare pages

## Version 1.2.37: Small update

Released 2026-11-06 11:08:28+06:00 (build 49, tag v1.2.37)

A shorter Share dialog with real folevi.com links, a polished Foli DNA with a floating card and a time-lapse bar, folder paths like Finder, and a hover on every button.

### Added

- Foli DNA plays how your notes grew with a time-lapse bar: play and pause, drag to any date, and see how many notes existed then.
- In a subfolder, a path button lists the folders above it, as Finder does, and opens any of them.

### Improved

- The Share dialog is about half as tall: access is one dropdown, the public link is a switch, and its settings fold away.
- Foli DNA shows connections and Insights in one floating card grouped by reason, with zoom controls in a small bar.
- List pages have more room at the top, and their controls sit in one quiet tray.
- Every button and control shows a hover effect.

### Fixed

- Public links are always folevi.com addresses, including links copied in the Mac app.
- Insights in Foli DNA did nothing while the map was centred on a note.
- Pointing at a note in Foli DNA no longer hides the names of the notes around it, and its card no longer covers the dot.
- Notes no longer offer Open in new tab, since they always open in a tab of their own.

## Version 1.2.36: Small update

Released 2026-11-06 06:28:32+06:00 (build 48, tag v1.2.36)

Finder-style folders and multi-select, a note-centred Foli DNA map, a compact one-row list header, a tidier note menu, and fixes from a full review of the Mac, web, iPad and iPhone apps.

### Added

- Folder tabs work like Finder: opening a folder reuses its tab or switches to one already open, and each tab keeps its own back and forward.
- Select several notes or folders with Command-click or Shift-click, then move, copy, archive, trash, bookmark, colour, tag or open them in new tabs together.
- Foli DNA opens centred on the note you are reading, with a legend, a short tour and a panel that explains why notes are connected.

### Improved

- List pages use one compact header row with the sort and view controls beside the title.
- The note menu groups its items into Connections, History, Move and copy, Share and export, and Note settings.
- Move and copy dialogs can create a folder and use Folevi's own dropdowns.
- Settings and Foli AI fit tablet widths, dialogs dim the page behind them, and the sidebar starts folded on narrow windows.
- Mac switches, sliders, checkboxes and dialogs match the rest of Folevi, and the first click in a window works.
- On the iPad, the note dock appears in the wide layout and row actions are easier to reach by touch.

### Fixed

- Clicking anywhere on a tab now opens it.
- Foli DNA no longer opens empty or on the wrong notes.
- Foli AI no longer always says a message was sent to Google.
- The Tasks view switcher no longer overflows on narrow screens.
- Popovers no longer cover the line you are typing.

## Version 1.2.35: Small update

Released 2026-11-06 02:47:02+06:00 (build 47, tag v1.2.35)

Folder page headers, a sidebar order of your own, folders in new tabs, a new Mac Settings window and Spotlight fixes

### Added

- Folder pages show the folder's name, note count and last edit at the top, with Share, a menu and New note beside it; nested folders show their path.
- The sidebar keeps its own folder order, synced with your account: drag folders there to arrange them without changing the Folders page.
- Open in new tab in a folder's menu, and Cmd-click or middle-click a folder, to open it in a tab behind the one you're on.

### Improved

- Mac Settings lists its sections down the left and always fits the screen.
- The Folders page has a title with the folder count; subfolders sit under their own heading.

### Fixed

- Mac: Spotlight results open the right note even when Folevi was closed or the note is in another account, and locked or trashed notes leave Spotlight at once.
- Mac: Undo in a toast is no longer cut off.
- The theme gallery's search field is as tall as the buttons beside it, and the note toolbar's divider is light in dark mode.

## Version 1.2.34: Small update

Released 2026-11-06 00:32:50+06:00 (build 46, tag v1.2.34)

Folders on iPhone scroll again

### Fixed

- On iPhone, the Folders list scrolls again when you swipe on the folder cards. Hold a card still to move it.

## Version 1.2.33: Small update

Released 2026-11-05 14:20:04+06:00 (build 45, tag v1.2.33)

Foli DNA works properly on every device, folders are easier to organise, and 22 fixes from a full QA audit.

### Added

- Folders page sort: Manual, Name or Recent, with Home Screen style dragging to put folders in order
- Sidebar folders show the first five with Show more, and have their own sort

### Improved

- Foli DNA: the map fits the window, labels every note with room, and no longer shows another note behind it
- Lighter folder cards with a clearer page count, and a brighter bookmark ribbon in dark mode
- Accessibility: search results, calendar days, row menus and dark checkboxes work properly with VoiceOver
- Joined notes stay readable with Format, Style or Info open, and the editor toolbar always fits

### Fixed

- Typing straight after Command K no longer loses letters
- A workspace note no longer briefly shows as private
- Empty template checkboxes no longer become Untitled tasks
- HTML export keeps task due dates
- File > Import on the Mac opens Import and Export
- Offline storage figures no longer stay at ...

## Version 1.2.32: Small update

Released 2026-11-05 11:27:09+06:00 (build 44, tag v1.2.32)

Graph is now Foli DNA, on the web, Mac, iPhone and iPad, with a view around one note, filters, colours, saved views and more.

### Added

- Foli DNA of one note, from the note's menu and the Inspector, with a live panel that follows the open note
- Filters by folder, tag and date edited, colours by folder or tag, and saved views in the sidebar
- Foli DNA on published pages, off until turned on per link

### Improved

- Graph is renamed Foli DNA everywhere, with Go to Foli DNA in the command palette and the Mac's Go menu
- Bigger spaces draw smoothly, up to 500 notes

## Version 1.2.31: Small update

Released 2026-11-05 09:47:07+06:00 (build 43, tag v1.2.31)

Every note in Spotlight on the Mac, and a polish pass

### Improved

- On the Mac, Spotlight finds every note, archived ones too, by any word in it (Settings has a switch to turn it off)
- Note cards have lighter shadows and less rounded corners, and folders are flat
- Menus highlight the row under the pointer on the Mac and iPad, and dialogs open in the middle of the window
- New folder is in the right-click menu on folder pages, and the note and folder … buttons look the same

### Fixed

- Dragging a note or folder onto a folder didn't move it on the Mac and iPad
- The … on a note card opened the note instead of its menu

## Version 1.2.30: Small update

Released 2026-11-04 12:12:30+06:00 (build 42, tag v1.2.30)

Docked is now Bookmarks

### Improved

- Docked is now Bookmarks, with Bookmark and Remove bookmark in menus, a bookmark icon, and a ribbon on bookmarked cards

### Fixed

- Dropping a note on a folder card didn't move it on the Mac and iPad

## Version 1.2.29: Small update

Released 2026-11-04 07:30:05+06:00 (build 41, tag v1.2.29)

Folders work like Finder

### Improved

- Drag a folder onto another folder to put it inside, on the Mac and iPad as on the web
- The Folders page shows only top-level folders; search still finds folders inside others and says where they are
- New folder sits next to New note on the Folders page and on every folder's page

## Version 1.2.28: Small update

Released 2026-11-03 20:27:49+06:00 (build 40, tag v1.2.28)

Starred is now Docked, with a foldback clip icon

### Improved

- Starred is now called Docked everywhere, with Dock and Undock in menus and a new foldback clip icon
- On iPhone a note's colour runs all the way to the bottom of the screen
- Foli AI's message box has matching rounded corners top and bottom

### Fixed

- A table's Header row, Totals row and Foli AI buttons were cut off at the bottom

## Version 1.2.27: Small update

Released 2026-11-03 17:40:15+06:00 (build 39, tag v1.2.27)

A smoother editor: leaving columns, canvases in narrow columns, and clearer insert names

### Improved

- Enter on an empty last line of the last column moves below the columns; Insert below columns in the block menu
- Flowcharts, mind maps, whiteboards and wireframes in narrow columns show a preview with Open canvas
- New flowchart shapes go beside the selected shape instead of on top of it
- Table is now Database and Quick table is Simple table, each with a short description
- New gallery, board, table and calendar cards start with the cursor in their title
- The recorder asks you to allow the microphone, and explains how to turn it back on
- Screen readers hear bullets as lists, and images get a Description separate from the caption

### Fixed

- The bottom note bar no longer covers the line or table cell you're typing in
- Image from Unsplash no longer shows when photo search isn't available

## Version 1.2.26: Small update

Released 2026-11-03 14:10:29+06:00 (build 38, tag v1.2.26)

New workspaces from the apps, and tabs for each workspace

### Added

- New workspace on the Mac, iPad and iPhone asks for a name, makes the workspace and opens it

### Improved

- Mac and iPad: each workspace keeps its own tabs, which come back when you switch back and after a relaunch
- Shared links that anyone can open show the note's title, first lines and card in link previews

## Version 1.2.25: Small update

Released 2026-11-03 12:27:19+06:00 (build 37, tag v1.2.25)

Sheets that match your iPhone's corners

### Improved

- Sheets on iPhone round their corners with the screen's, so their foot follows its curve; Foli AI's box inside matches

## Version 1.2.24: Small update

Released 2026-11-03 10:03:29+06:00 (build 36, tag v1.2.24)

Smoother iPhone and iPad, and Foli AI everywhere

### Improved

- Scrolling and animations are smoother: a hidden screen no longer keeps the app busy while nothing moves
- Foli AI's own flower and name wherever the assistant appears
- A note's suggestions and links sit on the note's own page; roomier Account sheet; more room under the top bar

### Fixed

- A table cell saved as plain text no longer stops its note from opening

## Version 1.2.23: Small update

Released 2026-11-03 07:40:43+06:00 (build 35, tag v1.2.23)

Float a note above every other window

### Added

- Mac: Float note, in a note tab's menu and Window > Float Note, pops the note into its own small window that stays on top of other apps until you turn its pin off; several notes can float at once and they come back after a relaunch

## Version 1.2.22: Small update

Released 2026-11-03 06:13:58+06:00 (build 34, tag v1.2.22)

Note cards take a look from what the note is

### Improved

- Note cards take a stationery look from what the note is: a binder clip when starred, fanned sheets with pages inside, a tab divider, a pocket for attachments, graph paper for canvases, an index card for lists, a typed memo for templates, and a spiral page otherwise

## Version 1.2.21: Small update

Released 2026-11-02 10:31:44+06:00 (build 33, tag v1.2.21)

Softer sheets on iPhone

### Improved

- Sheets have gentler corners at the top
- Foli AI's message box and its buttons have matching corners

### Fixed

- The Notifications list reaches the bottom of its sheet, with no grey band

## Version 1.2.20: Small update

Released 2026-11-02 09:57:35+06:00 (build 32, tag v1.2.20)

Rearrange notes from any sort

### Improved

- Rearrange in a note's menu works in any sort, and Done switches the list to Manual order

## Version 1.2.19: Small update

Released 2026-11-02 09:50:28+06:00 (build 31, tag v1.2.19)

Smoother iPhone notes and sheets

### Added

- Arrange notes in a note's menu lets you drag your notes into place in Manual order

### Improved

- The note's top bar blurs what scrolls under it
- More room between the note and the buttons above it
- Sheet buttons sit further in from the rounded corners
- The Insert sheet's tiles are all grey, with tidier names
- A note theme shows it's loading as soon as you tap it
- The keyboard toolbar fades out before the hide-keyboard button

### Fixed

- Swiping from the left edge goes back again in Manual order
- The folder above a note opens on the first tap

## Version 1.2.18: Small update

Released 2026-11-02 08:46:16+06:00 (build 30, tag v1.2.18)

Arrange your notes like your Home Screen

### Added

- In Manual order on iPhone, hold a note and drag it into place; the others make room until you tap Done

### Improved

- Sheets on iPhone follow the screen's rounded corners
- The Foli AI sheet's message box sits at the bottom of the sheet

## Version 1.2.17: Small update

Released 2026-11-02 06:30:40+06:00 (build 29, tag v1.2.17)

Note cards that work everywhere

### Improved

- The whiteboard fills the screen in full screen on iPhone, with its tools in two rows
- A full-screen chart sits between its tools and Done

### Fixed

- YouTube and other videos play inside notes in the app
- A note with a missing collection opens, and that card says the collection is unavailable
- Done on a full-screen card no longer brings up the keyboard
- A mind map opens centred in its card on iPad
- Show all tabs opens the tab overview again on iPad

## Version 1.2.16: Small update

Released 2026-11-02 05:42:18+06:00 (build 28, tag v1.2.16)

iPhone polish: calendar views, toggles, gestures and full-screen canvases

### Improved

- The Chat and Research switch has room and slides between its two sides
- Long folder names that are one word stay on one line with an ellipsis
- Long-press a note on Home for its menu, like folder cards
- Swipe from the left edge to go back
- The top-left button shows your workspace's logo with your photo in its corner
- Swipe up or down on a sheet's list to resize it
- Every toggle matches the web and Mac's rounded switch
- The month view lines each date up under its weekday
- A redesigned week view on iPhone, iPad, Mac and the web
- The calendar menu has Subscribe, with one-tap Add to Apple Calendar and Add to Google, and Calendars
- Full-screen canvases use the whole screen, with Done and the zoom clear of the edges

## Version 1.2.15: Small update

Released 2026-11-01 12:59:10+06:00 (build 27, tag v1.2.15)

Playful motion

### Improved

- Sheets and menus grow from the button you tapped, the tab selection slides, search rises to the top, and buttons and cards press like real ones; with Reduce Motion on, everything simply fades

## Version 1.2.14: Small update

Released 2026-11-01 10:49:08+06:00 (build 26, tag v1.2.14)

iPad polish and About

### Added

- Drag notes and folders onto folders in the iPad sidebar
- Settings > About with the version and Folevi's policies, on every platform

### Improved

- iPad: the Mac's tab rules, tab names up to the close button, no white band behind the tab bar, shadows that aren't cut off, and bigger fields and buttons

## Version 1.2.13: Small update

Released 2026-11-01 10:21:27+06:00 (build 25, tag v1.2.13)

A better iPad

### Improved

- iPad in portrait and Split View: the sidebar slides over the content instead of squeezing it
- Writing on iPad: the note scrolls to keep what you type above the keyboard, with a formatting bar on the keyboard
- The iPad's Home tab, note page and wording fit the iPad, with the Mac's keyboard shortcuts for tabs and Settings

## Version 1.2.12: Small update

Released 2026-11-01 05:24:39+06:00 (build 24, tag v1.2.12)

Copy code in one tap

### Added

- A Copy button in the corner of every code block: always shown on iPhone and iPad, on hover on web and Mac

## Version 1.2.11: Small update

Released 2026-10-31 23:11:14+06:00 (build 23, tag v1.2.11)

Notes look like themselves, and a better iPhone editor

### Improved

- On iPhone, charts, mind maps, flowcharts, sticky notes, wireframes and whiteboards show as preview cards that open full screen
- Tables on iPhone are easier to read, with even rows and columns that fit their text
- The / menu on iPhone spans the screen and stays clear of the keyboard
- The notes peeking out of folders on Mac show more of their text, as on the web

### Fixed

- On Mac, iPhone and iPad, notes with a style show it on their cards and in folders: the style's image down the side, and its page and text colours
- Notes with your own style image show that image and its colours on their cards

## Version 1.2.10: Small update

Released 2026-10-31 21:03:47+06:00 (build 22, tag v1.2.10)

Gentle motion on Mac

### Improved

- Dialogs and popovers on Mac slide in gently, and menus, popovers and dialogs fade as they close
- Sections and folders in the sidebar open and close smoothly, with their arrow turning
- Switching between Grid, Compact and List, or between Month, Week and Agenda, crossfades
- Tabs ease into place as you open, close or move them
- A task's check mark settles in when you tick it, and Quick Add fades in like Spotlight
- With Reduce Motion on, everything simply fades

## Version 1.2.09: Small update

Released 2026-10-31 20:21:47+06:00 (build 21, tag v1.2.09)

Roomier menus and a cleaner Mac

### Improved

- Menus on Mac have more room: taller rows and more space around their icons and separators
- Editor text size in Settings is a slider, as on the web
- Text in cards, dialogs, empty pages and tasks breaks onto lines where the web breaks it
- The sidebar shows where you are on every view of a page: Tasks on any list, the Calendar on any day, the Vault on any section, and Folders or Tags while their page is open

### Fixed

- Move folder and other dialogs with a long description no longer cut off what's inside them
- A tab's preview shows under its tab, not beside it
- The Vault's Add dialog shows every field with room to type, and its kind picker spans the dialog
- Dialogs on Mac have a Close button
- Help, Graph, Reviews, Shared with Me and Changes have the white background they have on the web
- Tags show their full page count

## Version 1.2.08: Small update

Released 2026-10-31 15:15:16+06:00 (build 20, tag v1.2.08)

Menus on Mac match the web

### Added

- Right-click anywhere on Mac for New note, Search, Ask Foli AI, Back, Forward and Reload; text fields get Cut, Copy, Paste, spelling suggestions and Look Up
- Edit, recolour and delete tags from the Mac sidebar, and sort the Tags page
- Share Foli AI conversations with your workspace and export them as Markdown on Mac

### Improved

- Right-click and button menus on Mac look and work like the web's: their size, placement, checkmarks, icons and blurred background
- Home and Folders scroll more smoothly on Mac

### Fixed

- Ask Foli AI about this folder opens the chat about that folder on Mac
- Folder dialogs on Mac are Folevi's own instead of the system's alerts

## Version 1.2.07: Small update

Released 2026-10-30 22:06:26+06:00 (build 18, tag v1.2.07)

Scrolling on Mac is smooth

### Improved

- Home and Folders scroll smoothly on Mac, without dropped frames

### Fixed

- Note cards on Mac have soft shadows like the web

## Version 1.2.06: Small update

Released 2026-10-30 17:49:25+06:00 (build 17, tag v1.2.06)

Folevi for Mac feels quicker: notes open without a blank page, typing is smoother, and Home stays at the start of the tabs.

### Improved

- Mac: opening a note keeps what was on screen until the note is drawn, instead of showing a blank page first.
- Typing in long notes is smoother: saving no longer redraws the whole page or the sidebar's outline, tasks and links when nothing they show changed.
- Mac: Home stays at the start of the tab strip; only the tabs after it scroll.

### Fixed

- Mac: a joined tab's preview no longer runs under its name.

## Version 1.2.05: Small update

Released 2026-10-30 10:05:05+06:00 (build 16, tag v1.2.05)

Foli AI on your Mac follows the same safety rules everywhere, notes feel quicker, and two fixes.

### Improved

- Foli AI with Apple Intelligence or your own key follows the same safety rules as Foli AI in your account, and says so plainly when it won't help with something.
- Notes, tabs and joined notes respond faster: a note isn't redrawn on every save, and the block handle follows the pointer without slowing typing.

### Fixed

- Settings shows your time zone when it's UTC (it was empty).
- Encrypted notes no longer stop with "This page couldn't load" while they unlock.

## Version 1.2.04: Big update

Released 2026-10-29 10:21:13+06:00 (build 15, tag v1.2.04)

Tabs that do more, on the web and the Mac: pin tabs, see a tab's page before you open it, see every tab at once, and work on up to three notes side by side.

### Added

- Pinned tabs: pin a tab from its pin or its menu; it stays at the start of the strip, half as wide, and closing other tabs keeps it.
- Tab previews: rest on a tab to see a picture of its page, then move along the strip to see the others at once.
- Tab Overview: every open tab as a picture, with search, close and a new note (the grid button, or Shift-Command-\).
- Joined notes: up to three notes side by side in one tab, resized with snapping, rearranged by their bars, folded into slim spines on narrow windows.
- Mac: editor text in five sizes, from Smaller to Larger.

### Improved

- Home is a single house icon at the start of the tabs.
- Tabs keep the same width whether they're open or not.
- Mac: the tab strip is glass over the page, with thin scroll bars that show only while scrolling.
- Mac: Settings is redesigned, with Folevi's own icons, each pane as tall as it needs and the version shown once.
- Mac: Vault passwords show the list and the open item side by side on wide windows.
- Tooltips are Folevi's own everywhere and never repeat what a button already says.
- Mac: Focus Mode is now Option-Command-\ (Shift-Command-\ shows all tabs).

## Version 1.1.04: Small update

Released 2026-10-29 06:18:23+06:00 (build 14, tag mac-v1.1.04, commit f6fd7767)

Mac tab strip and note card polish.

### Improved

- Mac tab strip: Home is pinned after Back and Forward, and only the tabs after it scroll
- Mac tab strip: New note sits as far from the right edge as the Back arrow from the left

### Fixed

- Note cards: the shadow animates with the card, so no pale band shows under a card as the hover ends

## Version 1.1.03: Small update

Released 2026-10-28 23:24:46+06:00 (build 13, tag mac-v1.1.03, commit e60b655f)

The Mac tab strip matches the web's, and the Vault unlocks encryption in place.

### Improved

- Mac tab strip matches the web's: only the tabs scroll, New note 4 pt from the edge
- The Vault unlocks encryption in place: one card, the ways to unlock, then the passcode (web and Mac)

## Version 1.1.02: Small update

Released 2026-10-28 20:40:07+06:00 (build 12, tag mac-v1.1.02, commit 0ebfebf8)

The Mac window and account button follow the web, and the note card star moves to the cover's corner.

### Improved

- Mac: the window follows the place's Settings > Appearance, as its page does
- Note cards: the star's tab sits in the cover's corner, as on the web
- Mac: the account button shows the profile picture or the workspace's logo, as on the web

## Version 1.1.01: Small update

Released 2026-10-28 14:07:22+06:00 (build 11, tag mac-v1.1.01, commit c12e62f4)

Mac tabs open, close and reorder as on the web.

### Improved

- Mac tabs: the whole tab opens it, a middle-click closes it, and tabs drag to reorder, as on the web

## Version 1.1.00: Big update

Released 2026-10-28 13:11:47+06:00 (build 10, tag mac-v1.1.00, commit fd5390b7)

Folevi for Mac rebuilt as a native app that matches the web.

### Added

- Folevi for Mac rebuilt as a native app that matches the web: the window frame, sidebar, top bar, tabs and menus drawn natively from the web's styles
- Native Home, note lists, folders, Tasks, Calendar, Search, Notifications, Settings, sharing, invitations and Quick Add on the Mac
- Every screen before the app (first launch, library setup, sign-in, offline, the Touch ID cover) native on the Mac
- Notes dragged from the Mac's lists to Finder go as Markdown files
- Decline a workspace or page invitation

### Improved

- Foli AI chat streams within its frame budget
- Editor text size applies on every page
- iPhone: 120 Hz on ProMotion iPhones and Folevi's own web view host instead of Capacitor

## Version 1.0.05: Small update

Released 2026-10-27 08:39:35+06:00 (build 9, commit 65af5aed)

The Vault, folder sharing on the web, and security hardening.

### Added

- The Vault: passwords and credentials, Files & Notes, people and roles, sharing items and one-time secret links, Health, notifications, item history, import and export
- Folder sharing on the web: Share in the folder menu and toolbar, shared folder and invitation pages, Shared with Me

### Improved

- A folder page shows its subfolders as folder cards
- The Ask Foli AI flower blooms now and then and while Foli AI works
- Security: patched libraries, Foli AI can't be steered into sending data out, a daily encrypted backup, sessions end after a password reset
- iPhone: sheets reach the screen's bottom edge, and a themed note's cover band has rounded corners

## Version 1.0.04: Small update

Released 2026-10-24 10:53:13+06:00 (build 8, commit f5f00a26)

Every note kept on the device.

### Added

- Every note kept on the device: background fill, instant opening, prefetch on intent, attachments, encrypted copies sealed at rest

### Improved

- A faster device copy feed from the server

## Version 1.0.03: Small update

Released 2026-10-24 10:15:13+06:00 (build 7, commit 5b64098b)

Foli AI for long notes, offline notes everywhere, and faster iPhone and iPad apps.

### Added

- Foli AI handles long notes: an outline, paged reading, batched edits and Continue

### Improved

- Foli AI's Ask chat fills the note's panel, with the composer at the bottom
- Notes written offline show at once everywhere and reach the server after reconnecting
- iPhone and iPad: faster taps and typing, a note zooms out of its card and back, sheets slide in from below, a sync status for touch
- The apps open the last-known folio at once, and their first screen loads 14 % less code

### Fixed

- Big pastes save reliably
- folevi.com opens your notes even without the signed-in hint cookie

## Version 1.0.02: Small update

Released 2026-10-23 13:26:12+06:00 (build 6, commit 5b7fc87d)

Faster sign-in with Google or Apple in the apps.

### Improved

- Sign-in in the apps: Continue with Google or Apple goes straight to that provider's page

## Version 1.0.01: Small update

Released 2026-10-23 10:53:55+06:00 (build 5, commit f94212bd)

Folevi for Mac is native only, uses less memory, and folders drag and drop.

### Added

- Sidebar folders: drag and drop for notes and folders (web, Mac, iPad)

### Improved

- Folevi for Mac is the native app only, downloaded from folevi.com and updated by Sparkle
- Mac memory: background places, Quick Add and hidden windows let go of what they don't need, and memory warnings are answered
- The account menu: places first, the rest in Settings
- First launch: Sign in to Folevi is the suggested choice

### Fixed

- Flowchart connectors: Reverse direction turns the arrow, and lines between close shapes stay straight

## Version 1.0.00: Major release

Released 2026-10-23 06:50:15+06:00 (build 4, tag mac-v1.0.00, commit 3832da01)

One version for every platform, and the first native Folevi for Mac.

### Added

- One version for every platform: the web, Folevi for Mac, iPhone and iPad and Android all show Folevi 1.0.00, never a build number
- The first native Folevi for Mac release
