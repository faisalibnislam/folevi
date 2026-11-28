# iPhone and iPad: the keyboard can always be put away (Home composer and other multi-line fields)

- Date: 2026-11-28 15:38 UTC
- Area: ios
- Branch: claude/phone-keyboard-dismiss

The owner's report on 1.9.84 (TestFlight): once you type in Home's "What's on your mind?" composer there's no way to
hide the keyboard; Return adds a line.

What changed (native-kit):
- `FoleviDesign/Phone/PhoneKeyboard.swift` (new): `PhoneKeyboard.dismiss()` and `.keyboardDoneButton(_:)`, a Done
  button over the keyboard while the field has the focus (bound to the field's focus, so two fields never both add
  one), and `.keyboardDoneButton()` for a view whose fields keep no focus state. Nothing on the Mac.
- `PhoneScreen`: every phone screen (the scroll view and the List) puts the keyboard away on a scroll
  (`.scrollDismissesKeyboard(.immediately)`).
- Home: the composer has Done; Save (the send button, Cmd+Return) and Add as a task put the keyboard away; a tap on
  Home's empty space does too (a background tap, so cards and buttons keep their taps). The draft stays.
- The same Done on the other multi-line fields: Calendar's New task, Generate's prompt, Quick Add's Note, the Vault's
  text fields and vault note, and the note's Comments sheet (comment and reply).
- Not changed, already fine: Foli AI's chat composer and message edit (their thread scrolls the keyboard away), and
  the note editor (its own keyboard toolbar, `KeyboardToolbar.swift`).

- The composer's send button leaves no empty slot (the owner, the same day): with the box empty the task and template
  buttons sit at the trailing edge; with text the send button springs in there and they slide left (0.24 s spring,
  a 0.2 s fade with Reduce Motion), and back again when it's cleared or saved.

Checked on an iPhone 17e Simulator (iOS 27.2), dark and light: typing shows the send button and the icons slide left;
Done over the keyboard, a tap on Home's empty space, and a scroll each put the keyboard away with the draft kept;
the send button saves ("Saved to Drafts"), hides the keyboard and the button, and the icons go back to the edge.
`swift build --build-tests` and the full `swift test` pass (257 screens, 279 Mac, 36 design, 28, 20, 16).
Not checked by hand: the Done on the sheets' fields (Calendar's New task, Generate, Quick Add, Vault, Comments).
