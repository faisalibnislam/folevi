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

- [ ] Calendar writes 15:00 where Tasks writes 3:00 PM.
- [ ] Tasks' filter is a different field from every other filter: it belongs in the page's bar.
- [ ] The priority flag floats far from its task and out of line with the row's own button (the web puts it right after the title).
- [ ] The calendar's side list wraps its words at half its width.
- [ ] Month at 860 pt: task chips are "..." and the side list takes half the window.
- [ ] Week: the time now ("11:02 PM") is cut at the left edge; the first hour label is cut by the all-day row.
- [ ] Week: the Unscheduled list is cut by the window's edge.
- [ ] Edit task: "Open in Inbox" is a blue link.
- [ ] Tasks' group headings, rows and filter start at different insets.
- [ ] My Tasks repeats All in a library with one person.

## C. Note inspector, Columns, palette, popovers

- [ ] Style: the color rows are cut in half at the panel's edge.
- [ ] Style: Typography, Divider style and Page width are pop-ups of three widths.
- [ ] Foli AI: the send button is an empty grey circle; the tab's icon is a sparkle, not Foli AI's flower.
- [ ] Info: the tag field is a white box unlike every other field.
- [ ] Narrow window: the panel covers the note's words.
- [ ] Columns: every folder's chip is green whatever the folder's color; random emoji before titles that show nowhere else; section headings in all caps; the filter uses a magnifier, every other filter a funnel.
- [ ] Columns: the window grows by itself when a narrow one switches to Columns.
- [ ] Palette: Esc is drawn as a circular arrow.
- [ ] Dark: the panel's chosen pill and swatches are hard to see.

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
