# What is left after the mobile editing pass, December 24, 2026

## Needs a real iPhone or iPad

- Dictating "new line" and holding Delete until it goes by words, in a to-do (A8, A9): the triggers are inferred.
- Autocorrect and automatic capitals right after a Return that Folevi handles itself.
- Shake or three-finger Undo after a change made with the bar: iOS's own undo list may not know of it.
- Dragging a selection handle down to the keyboard's edge: whether the note scrolls by itself.
- An iPad with a hardware keyboard, floating and split keyboards, Stage Manager.
- Mobile Safari itself. The website was tested in its engine with a stand-in for the keyboard.

## Known, not fixed

- P3 iPhone: right after a cold launch, a tap made while the first note is still loading is lost (the cover takes it). Seen
  twice, on a Mac so busy that the page took seconds to start.
- iPhone: a full-screen drawing keeps swipes to itself now (`SidewaysHold`); seen working while writing, not tried with a drawing.
- P3 iPhone: tapping the caret again by the end of a word, where iOS misplaces it (A7), doesn't open Paste and Select.
- P3 Phone web, a note with a theme: its cover band starts 4 px off the 12 px under the bar that `iphone-chrome.spec.ts`
  asks for. The same before this pass. Either the page or the test is out of date: the design decides.
- P3 The caret stays but the selection goes when the block it is in is moved on another device.
- iOS: a key pressed within about 15 ms of Return in the title is dropped while iOS changes fields. Not reachable by hand.
- iOS: a tap very near the caret keeps it where it was. The same in any text field.

## Known, from the second pass (saving, phone screens, desktop writing)

- P1 A library kept on the device, open in two windows: typing in the same line in both within about two seconds drops
  one side's words. Being fixed on `claude/desktop-editing`.
- P2 On the first start after the update, changes already waiting are held until the server says whether the account uses
  encryption. If that answer never came, they would wait without a reason shown.
- P2 Encrypted places: while one is locked, folder and table changes wait when this device can't tell which place they
  belong to. Words written before encryption was turned off elsewhere are offered to copy, not sent.
- P3 A page made offline under a page that was deleted meanwhile can only be copied out.
- P3 Cards and search show a date mention as 2027-01-05. The week starts on Monday in the calendars and by locale in the
  date pickers, the same as in the native apps.
- P3 Arabic and Hebrew titles in the sidebar, tabs and contents list still run from the left.
- Needs a person: VoiceOver on bullets, a real input method over a selected picture in the Mac app, the keyboard rising
  for Quick task and New folder on an iPhone.

## Not started

A fresh look at every Mac screen, and the native iPad app.
