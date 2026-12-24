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
- [ ] Note cards disappear into the page in dark mode; folder icons are too dark there.
- [ ] Home: "Good evening, You"; the disabled Save is unreadable.
- [ ] Sidebar: the sort arrows are heavier than every other icon; chevrons sit on three different lines; Archive and Trash can be cut by the window's edge.
- [ ] The note's sidebar: heading, title and rows start at three different insets.
- [ ] Folder page: folder and note cards are different widths.
- [ ] Dialogs: two designs (the frame's own and the web-styled sheet), two backdrops.
- [ ] Sync popover says "saved to Folevi" in a library kept on this Mac.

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

- [ ] Settings: headings start 4 pt right of their cards; "Foli AI" twice on one page; import buttons stacked with uneven icons; card words wrap early.
- [ ] Foli AI: the conversation's title is the start of the answer with a raw "[1]"; the composer is a grey box with a heavy ring.
- [ ] Foli DNA: its rows start left of the title; an empty library says "Nothing matches these filters".
- [ ] Vault: a lighter band across the top fades to black.
- [ ] Help: the page's column starts nowhere near the title.
