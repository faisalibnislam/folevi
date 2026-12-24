# iPhone writing: sideways drags stay in the note, swipe-typed words

- Date: 2026-12-24 02:15 UTC
- Area: ios
- Branch: claude/quality-pass

- A sideways drag while writing no longer swipes the note away (`SidewaysHold` in `RebuildNote.swift`): iOS 26's swipe
  from anywhere and the zoom's own gesture wait for it. A swipe from the screen's edge still leaves.
- Swipe typing puts a word in with its space (" Milk"): the space now still makes a bullet or a link (`typeInPieces`
  in `iosInput.ts`).
- Settings > Writing no longer says the app's own suggestions sit over the keyboard: they don't on iPhone and iPad.
- TestFlight has 1.13.96 (131), built before these.
- A 2,000-block note types in about 18 ms a letter with the processor slowed four times (`docs/audit/TEST-MATRIX.md`).

Checked: the drag, fast and slow, and the edge swipe in the iPhone simulator; unit tests for swipe-typed words. Not
checked: a full-screen drawing, a table, a real iPhone, an iPad.
