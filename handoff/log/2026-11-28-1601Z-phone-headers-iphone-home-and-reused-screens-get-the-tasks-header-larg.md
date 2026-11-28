# iPhone: Home and reused screens get the Tasks header (large left title, no empty band)

- Date: 2026-11-28 16:01 UTC
- Area: ios
- Branch: claude/phone-headers

The owner's reports on 1.9.84 (TestFlight), 28 November 2026: Home's title area was "all messed up and all unaligned"
(the workspace line under "Home" pushed the title up into the avatar, the pencil floated, the line had another inset);
Foli DNA had a small centred title and an empty band of about 50 pt before Map and List.

What changed:
- Home (`RebuildHome.swift`): no workspace line under the title. The avatar already shows the place, and Tasks has
  none. The title, drawn with its pencil through iOS 26's `.largeTitle` toolbar item, sat 8 pt higher than iOS's own
  large title; `PhoneLargeTitle` now moves it down by that, so "Home" and "Tasks" sit on the same line and margin.
- Screens the iPhone borrows from the Mac and iPad (`PlaceholderScreen` in `RebuildFrame.swift`: Foli DNA, Catch me up,
  Help, Reviews, shared folders and the rest): the large title on the left instead of the small centred one.
- `DeskScreen` (`FoleviMac/Views/IPadFrame.swift`) no longer leaves room for a card bar it doesn't have: it sets the
  new `screenUnderPhoneBar` environment value, and `ScreenRoot` then leaves no 56 pt bar room. The old negative
  `safeAreaPadding` meant to take the room back did nothing, which was the empty band.

Checked in the Simulator (iPhone 17e dark, iPhone 18 Pro Max light): Home's title against Tasks' on both, Foli DNA,
Catch me up, Reviews and Shared with Me with the large title and no band. Before and after pictures are in the shared
notes folder (`headers-2026-11-28/`). `swift build --build-tests` and `swift test` pass. TabPreviewStateTests failed
once in the full run and passed three times when run again on its own (a timing test).

Left: the iPad isn't affected: it keeps its own bar, and `screenUnderPhoneBar` is only set by `DeskScreen`. No
snapshot test covers the phone's navigation bar, which only draws in a real app, so the check was the Simulator.
Seen, not caused by this change: on a phone, Help's text and Reviews' count run past the screen's sides.
