# iPad: one-style title rows, tabs that keep the open title, list rows, Foli AI and search above the keyboard, note tools

- Date: 2026-12-03
- Area: ios
- Branch: claude/ipad-ui-cleanup

The owner sent six iPad screenshots from TestFlight 1.9.92 ("ipad app is total mess") and approved this plan. Every fix was
reproduced first in an iPad Pro 13-inch Simulator (Debug, `FOLEVI_REBUILD=1`, a local library from the gates), then
checked there again, landscape and portrait.

- **Top bar at launch**: the tabs, Foli AI and New note sometimes all went into iOS's "…" at launch and stayed there until
  the iPad turned (the strip was first sized for the whole window, before the sidebar). The strip takes a new identity
  when its room changes, so iOS lays the bar out again (`IPadToolbar.swift`).
- **Title rows** (a folder, All notes, Folders, Tags): the iPad took the Mac's native look, which drops the page title
  for a toolbar the iPad doesn't have and draws each control in a different system style ("3 notes", a grey filter, an
  outlined Sort, a capsule switch, a bare "…"). On the iPad `WebListPageHeader` keeps the web's row: the folder glyph, the
  name and count, and the controls in one style, as the iPad snapshot tests already pictured it. The filter field gives
  way first, so the row never runs past the edge (`WebNoteScreens.swift`).
- **Tabs**: the open tab keeps room for its whole title (up to 284 pt) and the others shrink first, to 96 pt
  (`TabStripLayout.swift`, iOS only; the Mac keeps equal tabs). The strip's ‹ › scroll arrows are gone on the iPad
  (touch scrolls the strip; they read as Back and Forward twice).
- **List rows**: the folder badge has no tick before its glyph (the web's has none; every platform), the folder chip sits
  at the row's edge after the tags so chips line up, and the iPad's title is 18 pt so it reads above the first words.
- **Foli AI with the on-screen keyboard**: the chat's thread made room for the keys inside a chat that already sat above
  them, which squeezed it and cut "AI policy" off; the thread ignores the keyboard now (`AiAskPanel.swift`).
- **Sidebar with the keyboard**: it ignores the keyboard (nothing in it takes text), so it no longer squeezes and slides
  the account over the folders.
- **Search (⌘K palette)**: its results keep to about a third of the window on the iPad, so the sheet fits above the keys.
- **Note tools inspector**: the six text styles in a 3-column grid instead of a sideways row cut at "Strong", and the
  inspector on the sidebar's colour instead of the system grey (`PhoneFormatSheet.swift`, `IPadInspector.swift`).
- **Floating note tools**: the page gets 88 pt of room at its foot, so a note's last lines scroll clear of the dock.

Checked: full `swift test` in `apps/native-kit` (every suite passes); the iOS app's XCTests on the iPad Simulator; each fix
in the Simulator (landscape and portrait, the on-screen keyboard for Foli AI and search). Not checked: dark mode on a
device, iPad mini and 11-inch sizes, Split View and Stage Manager windows, a real iPad. A note's toolbar overflow on
iPhone Duo (`columnBar`) is unchanged.
