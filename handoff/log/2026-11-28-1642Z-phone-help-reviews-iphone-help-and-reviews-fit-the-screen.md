# iPhone: Help and Reviews fit the screen

- Date: 2026-11-28 16:42 UTC
- Area: ios
- Branch: claude/phone-help-reviews

On the iPhone, Help's text ran past both sides of the screen and Reviews' "20 new cards a day" was cut off at the
right (seen while checking PR 216). Both are Mac screens the phone borrows (`FoleviMac/Views/More`), drawn at the
web's fixed widths.

What changed:
- `HelpScreen`: the column is at most the web's width (`frame(maxWidth:)`, not `frame(width:)`). The intro keeps the
  web's balanced line breaks only where the column has the web's width; narrower, it wraps on its own. The
  save-status cards go one to a row under 520 pt. Under the iPhone's bar (`screenUnderPhoneBar`): no second "Help"
  heading under the large title, the phone's 16 pt margin and a short gap under the title.
- `ReviewScreen`: the same `maxWidth` column and, under the iPhone's bar, the 16 pt margin.
- `MoreEmptyState` (Reviews, Foli DNA and the other borrowed screens' empty states): its lines are broken for the
  screen where it's narrower than the web's box. Its fixed 406 pt text made Reviews 48 pt wider than a 390 pt phone
  (measured on the Simulator), which pushed the facts row off the right edge.
- `WebFactsRow`: the phone's 16 pt margin under the iPhone's bar.

Checked on an iPhone 17e Simulator: Help top and bottom (light and dark), Reviews (light and dark); everything inside
the screen on the title's margin. On the Mac nothing changes: every width is still the web's there.
`swift build --build-tests` and the full `swift test` pass (257, 279, 36, 28, 20, 16).

Left: Reviews with cards due (the scratch library has none) wasn't seen on a phone.
