# iPhone Templates shows the built-in templates; Translate is a primary button

- Date: 2026-11-28 15:54 UTC
- Area: ios
- Branch: claude/phone-templates

What changed (the owner's 1.9.84 TestFlight reports, 28 November 2026):
- "Template page is empty": the iPhone's Templates screen (FoleviPhone `PhoneNotesListScreen`) listed only the
  person's own templates; the built-in gallery (engine view `templates.builtIn`, already loaded by `NotesListModel`)
  was drawn only on the Mac and iPad (`WebNoteScreens`). It now shows "Built-in templates" first, as the web's phone
  layout does (DocumentBrowser: the pastel tile, the name, the description; a tap makes a note from it with
  `note.create { templateId }` and opens it), then "Your templates". The filter narrows both. Home's "Start from a
  template" already opens `/templates`, so it lands on the same gallery (no Home change; PhoneHome was left to the
  Home session).
- `WebTemplateTile` moved from FoleviMac to FoleviDesign so the Mac, iPad and iPhone draw one tile.
- "Translate button looks different": in the note's Foli AI sheet (web, `components/ai/TranslateNote.tsx`) Translate
  was a small secondary button; it is now the full-width primary button under the New note / Replace text switch,
  with a spinner and disabled while it works. The sheet's other actions already pair a primary and a secondary.

Checked: every native-kit suite passes (one Mac tab-preview timing test failed once under load and passed three times
alone); web eslint and typecheck; the Foli AI sheet at phone width in light and dark (browser pane).

Also checked: the iOS app builds for the Simulator (iPhone 18 Pro), which caught one call the macOS build skips.

Simulator (iPhone 18 Pro, iOS 27.2) on a scratch local library, no account (the Home session's recipe: the
`folevi.rebuild` default, "Keep notes on my devices", then `SIMCTL_CHILD_FOLEVI_REBUILD_OPEN=/templates`): Templates
shows the built-in gallery under the left-aligned large title with the tab bar, light and dark; tapping Meeting Notes
made a note from it in Drafts and opened it.

Left: a signed-in account on a real device (the next TestFlight build).
