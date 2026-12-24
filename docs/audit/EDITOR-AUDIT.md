# Mobile editing audit, December 24, 2026

The owner: "mobile editing (ios) and web is mess, completely reaudit, deep research, test and improve", and "when I select
text", Folevi's popover and iOS's Copy, Cut, Paste menu conflict.

How it was done: the native note screen and the editor were each read end to end; the editor ran in Safari's engine with an
iPhone's identity; the app ran in an iPhone 18 Pro simulator (iOS 27.2) with the shipping note screen (`folevi.rebuild`
on: a Debug build shows an older one otherwise); the website ran at phone size in Chromium and Safari's engine with a
stand-in keyboard. **Nothing was tried on a real iPhone or iPad.**

"Seen" says where a problem was reproduced: app (the simulator), engine (Safari's engine, headless), code (traced only).

## Fixed

| Id | Severity | Where | What the person saw | Cause | Fix | Seen | Checked |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | P1 | iPhone, iPad, web | Folevi's formatting popover over iOS's own menu at selected text | The popover was placed at the selection on touch screens | The bar on the keyboard holds the formatting while text is selected; nothing floats at the selection on touch (`NoteBars.tsx`, `PhoneNoteBars.swift`, `EditorMenus.tsx`) | app, engine | app, e2e |
| A2 | P1 | web | The writing bar floated mid-screen (180 px too high in the test) and the top bar slid away with the keyboard up | Safari covers the page and slides it; the layout was pinned to the page | The layout follows what shows (`visibleFrame.ts`); `interactive-widget=resizes-content` where the browser has it | engine | e2e |
| A3 | P1 | web | Dragging a selection's start handle threw the page to its end (412 px in the test) | The caret-in-sight scroll followed the end of a range | Only for a caret, never under a finger (`chrome.tsx`) | engine | e2e |
| A4 | P0 | iPhone, web | "@" with a table's cell open replaced the table with "@" | The note's own selection is the whole table then | `insertTrigger` writes on a line after a selected block | code | unit |
| A5 | P1 | iPhone, iPad | The bar's keys changed the note's body while the title, a cell or Find had the keyboard | One "focused" for the whole page | `editor.state.inText`; only Hide keyboard shows there | app | app |
| A6 | P1 | iPhone | A new note opened "editing" with no keyboard; typing went nowhere | The page took focus before its view could have the keyboard; a second request dropped the first | `PhoneModel.focusWhenReady`, `takeKeyboard` | app | app |
| A7 | P1 | iPhone, iPad | A tap by the end of a word put the caret on the next line; the next key or format went there | iOS 27.2 does this in any editable text | The caret goes to the word tapped (`iosInput.ts`) | app | app, unit |
| A8 | P1 | iPhone, iPad, web | Words after the caret deleted, and saved so, when a new line came without a key press (dictation) in a to-do, toggle or callout | ProseMirror reads the change back from the page, which it can't there | `beforeinput` runs the Return handlers first (`iosInput.ts`) | engine | engine, unit |
| A9 | P1 | iPhone, iPad, web | Delete without a key press at the start of a to-do lost its words | As A8 | As A8 | engine | engine, unit |
| A10 | P1 | iPhone, iPad, web | Select All selected nothing in a note that starts or ends with a to-do, bullet or picture | WebKit draws the selection together | The text is selected from its first letter to its last | app, engine | app, unit |
| A11 | P1 | all | Saving on the device stopped for good, silently, after iOS closed the database; the backup copy was dropped too | A dead connection was kept; the journal went without knowing a save worked | Reconnects and retries; the journal stays until a save succeeded (`db.ts`, `engine.ts`) | engine | engine, unit |
| A12 | P1 | iPhone, iPad | Selected text, or a line tapped low on the screen, stayed behind the keyboard | No reveal for a range, nor when the iPad's page gets shorter | `bars.ts` | code | unit in part |
| A13 | P2 | iPhone | Format covered the whole screen, and closing it didn't return to writing | A sheet as tall as its content | Half height, the line in sight; keyboard and selection come back | app | app |
| A14 | P2 | iPhone | Edit link opened empty; a refused address was thrown away | The page didn't say the address | `editor.state.linkHref`; asked again with what was typed | app | app |
| A15 | P2 | iPhone, iPad | Code: Return twice left the block, so no blank line could stay | The handler ran a Return late | As A8 | engine | engine, unit |
| A16 | P2 | iPhone, iPad | Return over lines selected together came 200 ms late, or never | ProseMirror waits for a change it stopped | Handled at once | engine | engine |
| A17 | P2 | iPad keyboard | Shift-Return split the line | ProseMirror hears a plain Return | A line break | engine | engine, unit |
| A18 | P2 | all | Bold turned on for the next word went off when another device's edit came in | Marks are forgotten at any change | Kept (`Editor.tsx`) | engine | engine |
| A19 | P2 | all | Correcting a linked word broke the link; Undo after a correction took the whole line | Text put in without its link, in the same undo step | Stays linked, its own undo step | engine | engine, unit |
| A20 | P2 | phone | The bar's "@" after a word opened no menu; Undo after a shortcut lost a letter | "@" needs a space; only ⌘Z had the repair | A space goes in; `undoStep` | engine | unit |
| A21 | P2 | iPhone | A blank page while iOS reloads a note it had ended | No cover then | The cover shows | code | not run |
| A22 | P2 | all | "Approval canceled... someone may have your password" when another of your own devices had answered | Every trusted device answers, the first counts | It says another device has the code (`approval.ts`) | CI, code | unit |
| A23 | P3 | iPhone, iPad | The writing bar flashed as another field's keyboard closed; no large previews of its keys | | | code | not run |

## How the parts fit now

- **The keyboard's bar** has two sets of keys: writing, and formatting while text is selected. The web draws it
  (`NoteBars.tsx`); the iPhone app draws its own (`PhoneKeyboardBar`) from `editor.state` (contract revision 42:
  `selecting`, `inText`, `linkHref`). The iPad app has one wider bar with all of them (`KeyboardToolbar`).
- **`iosInput.ts`** is the one place for text iOS changes without a key press. It runs only on Apple's touch devices.
- **What shows over the keyboard:** in the apps the native frame says (`bars.ts`); in a phone's browser the layout is
  pinned to the visual viewport (`visibleFrame.ts`).
