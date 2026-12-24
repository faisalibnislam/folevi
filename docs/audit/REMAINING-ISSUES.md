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

## Not started

The rest of the owner's list (December 24, 2026), in this order: data safety when the app or browser closes mid-edit and
between devices; sync and offline; security review of what changed since the last audit; speed on long notes and large
libraries on the phone; every screen's looks and wording; accessibility with VoiceOver; the Mac's and desktop web's editing.
