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

- [ ] Settings: headings start 4 pt right of their cards; "Foli AI" twice on one page; import buttons stacked with uneven icons; card words wrap early.
- [ ] Foli AI: the conversation's title is the start of the answer with a raw "[1]"; the composer is a grey box with a heavy ring.
- [ ] Foli DNA: its rows start left of the title; an empty library says "Nothing matches these filters".
- [ ] Vault: a lighter band across the top fades to black.
- [ ] Help: the page's column starts nowhere near the title.
