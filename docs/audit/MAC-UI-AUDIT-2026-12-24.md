# Folevi for Mac: every screen, looked at (2026-12-24)

The owner, 2026-12-24: the Mac app "needs huge UI improvement, alignment improvement, graphics improvement ... a lot of
bug". Every screen, panel, dialog, menu and Settings section was opened in the running Debug app on a scratch library
and photographed (`node apps/mac/scripts/tour.mjs`), light and dark, at 860, 1280 and 1700 pt, beside the web app
drawing the same notes (`tour.mjs --web`). This is what was wrong and who fixes it. Mark each line `[x]` with what was
done, or `[-]` with why not.

## Rules for the fixes

- The web app is the visual standard (type sizes, icons, spacing), the window's chrome is native macOS.
- One typeface: Instrument Sans for interface text (`MacLook.Text`, `WebFont.ui(size, weight)`), Spectral for titles,
  JetBrains Mono for codes (`WebFont.uiMono`). Never `.font(.system(size:))` on words. Never `.weight()` on them.
- One page bar: title, count, filter, Sort, view switch and actions on one line (`CardItems`, `CardGroup.filter`).
  Content and bar share `MacLook.contentInset` (32) on both sides.
- One field look, one button height per role, one icon line width (1.25 pt). No blue links: links take the ink colour.
- Every control has a hover state, a tooltip when it is an icon, an accessibility label.
- Times follow the Mac's own 12 or 24 hour setting everywhere.
- No all caps headings, no em dashes, no "we", US spelling.

## A. Frame, Home, lists (the main session)

- [x] Tabs scrolled out of their strip ran over Back, Home, the sidebar button, the traffic lights and the sync cloud.
- [x] A sliver of a second search button showed at the card's right edge on every screen.
- [x] San Francisco in the card, Instrument Sans round it.
- [x] Two header rows and a tall empty band over every list; the title, the controls and the cards had three different edges.
- [x] Wide windows: the bar ran the window's width and the cards stopped at 1180.
- [x] Built-in templates had no edges.
- [x] Note cards disappear into the page in dark mode; folder icons are too dark there.
- [x] Home: "Good evening, You"; the disabled Save is unreadable.
- [x] Sidebar: the sort arrows are heavier than every other icon; chevrons sit on three different lines; Archive and Trash can be cut by the window's edge.
- [x] The note's sidebar: heading, title and rows start at three different insets.
- [x] Folder page: folder and note cards are different widths.
- [x] Dialogs: two designs (the frame's own and the web-styled sheet), two backdrops.
- [x] Sync popover says "saved to Folevi" in a library kept on this Mac.

Found while using the app:

- [x] Dropping a note on a folder or on Bookmarks did nothing (macOS 27 cancels a provider's load as the drop ends).
- [x] Tabs scrolled out of the strip kept taking clicks meant for the buttons beside it; the active tab could sit under the fade.
- [x] The sidebar button lay under the traffic lights with the sidebar hidden.
- [x] Dialogs floated over every other app's windows; small menus stayed open after switching apps.
- [x] The tick of the chosen item was missing from every Sort menu.
- [x] The band under a page's title took the wallpaper's tint: a lighter stripe over every dark page.
- [x] The field being typed in turned gray in every dialog.
- [x] Find (⌘F) on a list opened the search panel; it goes to the list's own filter now.
- [x] Quick add cut the time off "Due tomorrow 5:00 PM" with room to spare.
- [x] A notice wrapped onto two lines at the card's edge beside Columns.
- [x] Titles of pages without buttons sat 4 pt higher than the rest.
- [x] An item shared from a Vault showed its 2FA setup key at once; it is hidden until Show, on the web too.

## B. Tasks and Calendar

- [x] Calendar writes 15:00 where Tasks writes 3:00 PM. Every time (rows, chips, the week's hours, events, tooltips, toasts, Quick add, the time list) follows the Mac's 12 or 24 hour setting (`PlannerDates.clock`).
- [x] Tasks' filter is a different field from every other filter: it belongs in the page's bar. It is `CardGroup.filter` there now; ⌘F goes to it.
- [x] The priority flag floats far from its task and out of line with the row's own button (the web puts it right after the title). It follows the title's last word, filled, as the web's.
- [x] The calendar's side list wraps its words at half its width. A title has the whole column; Edit sits on the details' line under the pointer.
- [x] Month at 860 pt: task chips are "..." and the side list takes half the window. Under an 860 pt wide page the list goes below the days; a narrow day's chip drops the time before the title.
- [x] Week: the time now ("11:02 PM") is cut at the left edge; the first hour label is cut by the all-day row. A wider hours column; the hours stretch a little so the grid opens, and ends at midnight, on a whole hour (`CalendarFit.hours`).
- [x] Week: the Unscheduled list is cut by the window's edge. The week fills the window and the same side list as the month's stands beside it.
- [x] Edit task: "Open in Inbox" is a blue link. In the ink's color, underlined.
- [x] Tasks' group headings, rows and filter start at different insets. Headings and checks stand on the title's edge (32 pt); a row's hover reaches 12 pt past them.
- [x] My Tasks repeats All in a library with one person. Offered only in a workspace (⌘1 to ⌘5 follow the views shown).

Found while fixing them:

- [x] A task dropped on another day or hour stayed where it was on macOS 27 (the item's load is cancelled as the drop ends): its id is read off the drag's pasteboard at once. Checked by tests, not with a real mouse.
- [x] "+N more" was drawn over the next week's dates: it takes a chip's place.
- [x] A day's tasks were out of order (8:00 under 18:00): all day first, then by the clock.
- [x] Next month left the picked day behind: the side list went on about a day not in the month and said it had no tasks. The day goes along.
- [x] Clicking a day didn't give the days the keyboard, so the arrow keys did nothing; the picked day hardly showed. A click focuses the days, and the picked one has a fill and, with the keyboard, a ring.
- [x] The hours didn't follow the week: paging back to this week kept the old scroll. It opens an hour before now.
- [x] A 11:45 PM task was cut by the end of the grid; three tasks at one hour were three "...".
- [x] Events: the last two weeks of a short month showed none; one that ends at midnight was drawn a quarter of an hour long; one that starts at midnight had no time.
- [x] A link to a day (`/calendar?date=`) opened today's month.
- [x] A task ticked here and reopened on another device stayed ticked in this window: the newer row wins (`TaskEdits.reconcile`; the iPad and iPhone too).
- [x] "Nothing unscheduled" and "No tasks due" flashed before the lists arrived; Tasks loaded for ever when the engine couldn't make the list (it says so now, with Try again).
- [x] A crowded all-day row left the hours no room: five rows, then "+N more".
- [x] Edit task: five controls in five widths, in San Francisco; one width, Instrument Sans. A very long title no longer pushes Save out of the window.
- [x] Late tasks' checks are red-edged, as the web's; the check is 20 pt with Folevi's own tick; headings say how many.
- [x] A double click on a task opens it; a right click on a chip or a block has the task's menu.
- [x] The filter found nothing for "invoice " (a space) or "cafe" (for "café").
- [ ] The focused text field in a dialog is gray, not white: `NativeFieldBox` (FoleviDesign) fills its halo under the field. Shared with the iPad, so left for whoever owns it.

## C. Note inspector, Columns, palette, popovers

- [x] Style: the color rows are cut in half at the panel's edge. (Auto and the seven colors fit on one line; more would wrap, never scroll.)
- [x] Style: Typography, Divider style and Page width are pop-ups of three widths. (Three equal tracks, in the web's order and words: Separator style, Font in its own faces, Page width.)
- [x] Foli AI: the send button is an empty grey circle; the tab's icon is a sparkle, not Foli AI's flower.
- [x] Info: the tag field is a white box unlike every other field. (One field for search, tags, links, the column's filter and the tab search: `PanelField`.)
- [x] Narrow window: the panel covers the note's words. (The sidebar narrows, then steps aside while the inspector is open and comes back with it closed; asking for the sidebar meanwhile closes the inspector. `EonInspectorRoom`.)
- [x] Columns: every folder's chip is green whatever the folder's color; random emoji before titles that show nowhere else; section headings in all caps; the filter uses a magnifier, every other filter a funnel. (Rows drawn as the web's: serif name, time and first line, folder.)
- [x] Columns: the window grows by itself when a narrow one switches to Columns. (Centring the empty toast region outranked the window's own size in Auto Layout: `toastCentrePriority`, FrameViews.swift.)
- [x] Palette: Esc is drawn as a circular arrow.
- [x] Dark: the panel's chosen pill and swatches are hard to see. (`PanelLook`: the chosen thing is raised with a ring, every swatch has an edge.)

Found while fixing these:

- [x] Format: the panel's own order, icons and words; it now has the web's (Text, Groups, marks, lists, indent and alignment, Decorations, Blocks, Link, colors). The link field was empty over an existing link; it follows the caret now. LaTeX and Mermaid were missing from the code languages.
- [x] Insert: "tab" found every block with "database" in it; search matches the start of words, as the web's does. The table picker opened the panel; it's last, as on the web, and its squares take a click in the gaps between them.
- [x] Style: the note's theme wasn't in the panel when it came from All themes; the Plain preview was white in dark mode; an own image had no preview.
- [x] Info: one long scroll with a repeated title and an odd seventh number; now Page info and Actions, as on the web. Tag names are offered as you type.
- [x] Related: "Link" said "Linked" even when linking had failed; it says so only once it has, and can be tried again.
- [x] Foli AI in the panel drew the iPhone's thread: 17 pt text, and "Copy", "Insert" and "Regenerate" broken in the middle of the words. It draws the Mac's messages now. An open chat about this note is named, not "A note".
- [x] Columns: the Sort button never showed (a borderless menu draws no Folevi icon); clicking a row scrolled the list to center it; a note found in Search stayed in another folder's column with no row marked; a note moved out of the open folder stayed; an empty list said "Pick a note from the list".
- [x] Palette: Return pressed before the search answered opened Ask Foli AI, not the note; a folder, tag or date chosen with nothing typed changed nothing; pointing at a row scrolled the list under the pointer; the preview said "Empty note" of notes it hadn't read; ⇧⌘F was given for Focus Mode (it is ⌥⌘\); New tab was offered in Columns, which has no tabs; the chosen filter had no tick on macOS 27.
- [x] Tab overview: it took the arrow keys, Return, Esc and ⌘W of Settings and floating notes; pointing at a card scrolled the grid; "No tabs match" was squeezed into one column; every screen's name was written twice.
- [x] Tab previews: one was left hanging over the note when the sidebar or the inspector slid the strip.
- [x] Floating notes: "Open in the main window" went to whatever library the front window had, where another account's note isn't.

## D. Settings, Foli AI, Foli DNA, Vault, Help, Shared, Reviews

- [x] Settings: headings start 4 pt right of their cards; "Foli AI" twice on one page; import buttons stacked with uneven icons; card words wrap early. The page's title, headings, lines and cards share one edge. The switch is a row, "Use Foli AI", under the page's title. Files, Folder and Apple Notes are three rows with a button each. Words run to the card's edge.
- [x] Foli AI: the conversation's title is the start of the answer with a raw "[1]"; the composer is a grey box with a heavy ring. Citation marks are dropped where a title is made (`cleanTitle`) and where one is shown (`AiTitle`). The composer is a white box with a hairline, and its send button's arrow reads when there is nothing to send.
- [x] Foli DNA: its rows start left of the title; an empty library says "Nothing matches these filters". The count, the search, Map or List and "…" are in the page's bar; the filters and the map's switches are the one row under it. The empty page says no notes link to each other yet, with Show unlinked notes, or offers Clear filters.
- [x] Vault: a lighter band across the top fades to black. The Vault draws its own fade in its own color; the card's is hidden there.
- [x] Help: the page's column starts nowhere near the title. It starts under it.

Found on the way and fixed:

- [x] Every system push button and pop-up button wrote its words in San Francisco (Settings, the Vault, Help, dialogs). A font set round a system button never reaches its label, so it is set on the label (`WebButton`, `NativeSettingsButton`); Settings' pop-up is drawn (`NativeSettingsPopUp`).
- [x] Settings: the sentences beside Foli AI's switches (Memory, Suggestions and the rest) took half the card.
- [x] Settings: names asked for in semibold came out regular (`.weight()` on a Core Text font). The same in notifications, the Vault's CSV preview and a quiz's answer.
- [x] Settings: long pages opened 4 pt higher than short ones; gaps between cards were 20 on one page and 28 on another. One gap (24), one top.
- [x] Settings: searching "quick add" opened General and went nowhere (the card is called Menu bar note now); Note lists and Foli AI's On this Mac couldn't be found; a workspace's encryption result went nowhere. A test holds every result to something on a page.
- [x] Settings: a page asked at random again for what it already had, and showed Loading meanwhile (its queries were kept under a dictionary's description, whose order changes each time).
- [x] The band under a page's title was a lighter stripe across every page in dark (it took the desktop's tint). It is the card's own fill. In the light Vault the chosen password looked like the others.
- [x] Settings: Members (or another workspace page) stayed as a title over an empty page once Personal was open.
- [x] Settings: choosing System left the Settings window in the old theme until it was opened again.
- [x] Settings: Save was on with nothing to save; a disabled Save was light words on mid grey; fields looked off on a grey card; examples in fields were nearly as dark as typed words; "What each choice means" looked like plain text; About's links were blue; three buttons stacked where two fit on a line; the light and dark theme tiles had no edge.
- [x] Settings in a library on this Mac said "Import into Personal". It says "your library".
- [x] Foli AI: the conversations didn't line up with the title, and in a narrow window left the chat 270 pt. Under 640 pt they are a menu in the bar. The floating chat said "Foli AI" twice.
- [x] Foli DNA: a search went to whichever match sorted first by its id. It goes to a title that starts with the words, then to the most connected note. The Insights and connections card covered part of the map; the map fits beside it. The zoom buttons let names show through.
- [x] Foli DNA, Insights, the share panel and the time zones wrote their headings in capitals.
- [x] A disabled icon button looked like one that works.
- [x] Vault: two rows of controls are one where they fit; its search and passcode are the app's fields; a stored file wore Upload's arrow; a file held over the page shows where it goes; a file over 50 MB was read whole before it was refused; a late answer could rate a password for fewer letters than it has; Return saves its dialogs; a Vault note is written in Folevi's fonts.
- [x] Shared with me and Changes in a library on this Mac asked to sign in with no way to. They have the button.
- [x] Shared with me, Changes and Reviews: a page that couldn't load was a title over nothing. It says so. Their column was a fixed width that ran past a narrow window.
- [x] Help pointed at folevi.com/docs; the web's Help points at the Help Center.
- [-] The page title sits 4 pt higher on a page with no controls in its bar (Help, Shared with me) than on one with some: `CardControls`, the main session's.
- [-] The encryption dialog's steps keep one height, so short steps have an empty middle. Left as it is: the buttons stay put from step to step.
