# Mobile editing: formatting in the keyboard's bar, no lost words, the caret where it was tapped

- Date: 2026-12-24 00:59 UTC
- Area: ios
- Branch: claude/mobile-editing

The owner: "mobile editing (ios) and web is mess", and Folevi's popover fights iOS's Copy, Cut, Paste menu at selected text.
Everything found, fixed and left is in `docs/audit/` (EDITOR-AUDIT, TEST-MATRIX, REMAINING-ISSUES).

- The bar on the keyboard formats selected text (web `NoteBars.tsx`, iPhone `PhoneKeyboardBar`, iPad `KeyboardToolbar`);
  nothing floats at the selection on touch. Contract revision 42: `editor.state` has `selecting`, `inText`, `linkHref`.
- `components/editor/iosInput.ts`: new lines, deletes, Select All and corrections iOS makes without a key press, and the
  caret on the line that was tapped (iOS 27.2 misplaces it by a word's end).
- `lib/native/visibleFrame.ts`: in a phone's browser the layout is what shows over the keyboard.
- `lib/sync`: saving on the device recovers after iOS closes the database, and the journal stays until a save worked.
- iPhone: a new note opens with the keyboard; Format is half height and returns to writing; links open with their address.
- "Approval canceled" is no longer said when another of your devices answered (`e2ee/keys/approval.ts`).
- The welcome note says "a digital workspace".

Testing the iPhone app in the simulator: a Debug build shows the older note screen. `xcrun simctl spawn <device> defaults
write com.folevi.ios folevi.rebuild -bool YES` shows the one people have.

Not on TestFlight. Not tried on a real iPhone or iPad, in Mobile Safari, or on an iPad at all.
