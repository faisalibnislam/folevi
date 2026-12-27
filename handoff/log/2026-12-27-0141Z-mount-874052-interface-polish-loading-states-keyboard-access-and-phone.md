# Interface polish: loading states, keyboard access and phone layout of the admin

- Date: 2026-12-27 01:41 UTC
- Area: web
- Branch: claude/mount-874052

Defects found in a full screen review of the website, app and admin. No redesign: tokens, type, layout and wording stay.

- Note lists (`DocumentBrowser.tsx`): a browser with no device copy yet said "No notes yet" or "No drafts" until the
  server answered (2.4 s with a 700 ms delay). An empty device copy now counts only offline, or once this visit's own
  page was empty.
- Foli DNA (`GraphView.tsx`): with no linked notes the map said "Nothing matches these filters". It now says how many
  unlinked notes are hidden, with Show.
- Sample folder cards (`DocumentCard.tsx`): an unknown created date printed "Jan 1, 1970" ("Dec 31, 1969" in the US,
  which also broke hydration on /features/folders). The line is blank now.
- Home's Saves to list: Escape closes it, and the arrow keys, Home and End move through it.
- Admin on a phone: long header actions wrap under the title, the section row scrolls to the open section, the theme
  editor's Replace image button is no longer cut off, and Folevi Server's addresses give the 404.
- Accessibility: the sidebar's folder arrow is 24 px wide, the week calendar's hours and wide site tables and code
  scroll from the keyboard, loading placeholders have a role, and six low contrast texts use existing darker tokens.

Checked: 232 routes before and after in Chromium, 36 critical captures each in WebKit and Firefox, and a pixel
comparison on the same data. New `e2e/ui-polish.spec.ts` (3 tests). Related e2e specs pass; `nested-folders.spec.ts`
passed on its retry (its "Create folder" click can meet the first dialog still closing).

Left: `editor-ios-return.test.ts`, `convert-incremental.test.ts`, `local-mode-views.test.tsx` and
`spellcheck-scan.test.ts` time out on a very busy Mac and pass alone. Nothing was tried on a real phone.

