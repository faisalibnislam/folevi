# Desktop editing: bullets keep composed Chinese and Japanese, columns survive the arrow keys, and fifteen more

- Date: 2026-12-24 03:28 UTC
- Area: web
- Branch: claude/desktop-editing

The desktop editing audit of 2026-12-24 (web app and the Mac app's note, which is the same editor) found 17 things. All are fixed here. Nothing stored changed.

## What changed

- **D1** In Chrome, Chinese or Japanese composed at the start of a bullet was lost. The words a screen reader says for a bullet were an element inside the line; they are now the drawn dot's alternative text (`editor.css`, `bulletSpeech`).
- **D2** Arrowing into columns put the caret between the row and its first column, and typing there took the columns apart. It now goes to the first column's first line, or out above the row (`columnsExtension.ts`).
- **D3** On a Mac, Ctrl+K deletes to the end of the line (it took the rest of the block) and no longer opens Search. Ctrl+K on Windows and Linux still does.
- **D4, D16** `**bold**` and the other inline shortcuts keep links, colours and mentions inside them, and work after Shift+Enter (`inlineShortcuts.ts`).
- **D5** Moving a line past the note's end no longer selects its words.
- **D6** ← and → leave an empty to-do, toggle or callout in Chrome.
- **D7** The first double click, triple click or drag in a table's cell selects its text.
- **D8** ⌘K then Escape gives the keyboard back to the note in Safari's engine (`ui/closing.ts`, so every dialog that fades out).
- **D9** Lines whose first letter is Arabic, Hebrew and so on run from the right, with their marker on that side (`lineDirection.ts`, `editor.css` "Right to left"). Published pages, table cells and titles follow. Code stays left to right.
- **D10** Composing with a picture, divider or page break selected writes on a new line in Safari's engine too.
- **D11** Escape in the sidebar's Find goes back to the text. **D12** Redo keeps the caret in the line it redid. **D13** Redo brings back a shortcut ⌘Z took away. **D14** Definition lists paste as lines. **D15** Addresses in pasted plain text are links (not with Paste without formatting). **D17** In a narrow window with a mouse the formatting bar is by the text.

## Checked

- `test/desktop-editing.test.ts`, `test/list-image-a11y.test.tsx` and `e2e/desktop-editing.spec.ts` (Chromium and WebKit). They fail on the source as it was, but for the composition over a picture, which only the Mac's own engine showed.
- D10 by hand in an offscreen WKWebView.
- `e2e/phone-web-editing.spec.ts` on both engines.

## Left

- Listen to a bulleted list with VoiceOver on a Mac and an iPhone. Chrome's accessibility tree has the words; WebKit's could not be read here.
- `e2e/mac-polish.spec.ts` "chrome: the arrow on controls" fails on WebKit with and without this change.
- Two windows of one library on one note, typing in the same line within about 2.5 seconds: the later one silently replaces the earlier one's words. `lib/local/functions/sync.ts`, `upsertBlock`, does not look at `baseRevision`. Not touched here.
