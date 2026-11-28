# iPhone: Home and reused screens get the Tasks header (large left title, no empty band)

- Date: 2026-11-28 16:01 UTC
- Area: ios
- Branch: claude/phone-headers

The owner's reports on 1.9.84 (TestFlight), 28 November 2026: Home's title area was "all messed up and all unaligned"
(the workspace line under "Home" pushed the title up into the avatar, the pencil floated, the line had another inset);
Foli DNA had a small centred title and an empty band of about 50 pt before Map and List.

What changed:
- Home (`RebuildHome.swift`): no workspace line under the title. The avatar already shows the place, and Tasks has
  none. "Home" is iOS's own large title again, like every other screen's.
- The Customize pencil (owner: "does not work"): it sat in a `.largeTitle` toolbar item, and iOS doesn't deliver taps
  to a button there (checked on the iPhone 17e Simulator: no tap reached it, laid out wide or fitted). It's now the
  first button in Home's top-bar pill, before the sync status and the bell, a check while customizing ("Customize
  Home" / "Done customizing Home"). `PhoneScreenOptions.titleAction` and `PhoneLargeTitle` are gone.
- Screens the iPhone borrows from the Mac and iPad (`PlaceholderScreen` in `RebuildFrame.swift`: Foli DNA, Catch me up,
  Help, Reviews, shared folders and the rest): the large title on the left instead of the small centred one.
- `DeskScreen` (`FoleviMac/Views/IPadFrame.swift`) no longer leaves room for a card bar it doesn't have: it sets the
  new `screenUnderPhoneBar` environment value, and `ScreenRoot` then leaves no 56 pt bar room. The old negative
  `safeAreaPadding` meant to take the room back did nothing, which was the empty band.

- The tab bar (owner: it "vanishes randomly" and collapses): `.tabBarMinimizeBehavior(.never)` instead of
  `.onScrollDown`, and the screen on top of each tab's stack asks for the bar as `.visible` instead of `.automatic`
  (the screens under it stay `.automatic`, so a note's `.hidden` still wins and its own bars don't sit over the tab
  bar). The bar still steps away for a note, the Foli AI page and Select.
- Catch me up's "What changed / What's due / Where it came from" card fills the column like the paragraph over it
  (`Screens.swift`); the column was already capped at 560 pt on the iPad and Mac.

Checked in the Simulator (iPhone 17e dark, iPhone 18 Pro Max light): Home's title against Tasks' on both, Foli DNA,
Catch me up, Reviews and Shared with Me with the large title and no band. Before and after pictures are in the shared
notes folder (`headers-2026-11-28/`). `swift build --build-tests` and `swift test` pass. TabPreviewStateTests failed
once in the full run and passed three times when run again on its own (a timing test).

Also checked on the iPhone 17e: a tap on the pencil opens Customize; moving Bookmarks above Recent notes stays
after Done and a relaunch (with a fresh web export: an old copied bundle answered "no command named
home.setLayout"); scrolling Home all the way down keeps the full five-tab bar; Home, then a folder, then a note:
the note shows only its own bars, and Back twice brings the full bar back on the folder and on Home; Catch me up's
card spans the column.

Left: the iPad isn't affected: it keeps its own bar, and `screenUnderPhoneBar` is only set by `DeskScreen`. No
snapshot test covers the phone's navigation bar, which only draws in a real app, so the check was the Simulator.
Seen, not caused by this change: on a phone, Help's text and Reviews' count run past the screen's sides.
