# Phone web: the December 24 layout and accessibility findings fixed

- Date: 2026-12-24 02:36 UTC
- Area: web
- Branch: claude/phone-polish

Fixed in the phone layout (under 700 px): a long folder name under a note's Share button; the tab bar and the note's
bars on narrow screens and at 200% text; Settings > About opening another page; Quick task and New folder opening
without the cursor; Format covering the note; a date and a task's details as sheets; touch areas under 44 px; Select
mode for screen readers; the focus after a long-press menu; placeholder contrast; US spelling (three theme names too);
and wrong or unclear words, the Welcome note's included.

Checked: `e2e/phone-web-layout.spec.ts` (new) on Chromium and Safari's engine, and shown to fail on the version before;
`phone-web-editing.spec.ts`; `iphone-chrome.spec.ts` (its line 132 test fails the same way before and after);
`test/settings-route.test.ts` and `test/phone-polish.test.tsx` (new). Nothing was tried on a real phone.

Left:
- The calendar starts on Monday and the date pickers on the locale's day. The native apps' calendars start on Monday too
  (`TaskDates.swift`), so all of them would have to change together.
- A date mention shows as "2027-01-05" in cards and search: the stored text can't tell it from a date someone typed.
- The iPhone and Mac apps have their own copies of a few of the words changed here ("matching your sidebar", "Search
  notes and commands").
- A closed long-press or right-click menu loses the focus on the desktop too (`ui/Menu.tsx`, ContextMenu): fixed on the
  phone only.
