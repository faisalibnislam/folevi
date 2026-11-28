# Menu bar note: saves no longer hang; a small searchable Saves to picker

- Date: 2026-11-28 12:52 UTC
- Area: mac
- Branch: claude/menubar-save-stuck

What changed:
- The owner's report (1.9.82): the menu bar note stuck on its spinner. Two causes, both found in the Dev app:
  1. The panel's quiet page (`/float/menu?panel=1`) is a web view in no window. For a cloud place it kept WebKit's
     default `inactiveSchedulingPolicy` (suspend), so its process slept. It now has its own role, `.menuNote`, and the
     runner's settings (no suspension, no hidden-page timer stretching, no process nap; `Places.swift`).
  2. The app sent its command once the page had loaded, but the page's listener (`MenuBarNote.tsx`) starts only after
     the app inside opens, so the first command after the page was made reached no one and the panel waited out the
     3-minute timeout. The page now sets `window.__foleviMenuNoteReady` when it listens and `MacMenuBarNote.ready()`
     waits for it (up to 20 s).
- "Saves to" is now a small picker (`Panel/DestinationPicker.swift`, `Model/DestinationSearch.swift`) instead of a
  screen-tall menu: a search field with the keyboard, the spaces as tabs, Recent (the last places picked, remembered
  per place), then the space's Drafts and folder tree; typing searches every space's folders, best first, each with
  where it is. Up and Down move, Return picks, Esc closes. At most 248 pt of list, scrolling.
- Debug only: `mac.mjs cmd menuNote {"action": "save" | "destinations" | "ask" | "eval"}` drives the saving without
  the panel.
- The panel snapshot's swatch had used systemTeal, which follows the Mac's light or dark setting, so the pictures
  failed in the evening. It is a fixed colour now; the three pictures are re-recorded.

Checked: in the Dev app on the scratch library, a cold first save with a 9 MB screenshot answers in 1.6 s (it timed
out before the fix), and folders list. Every native-kit suite passes, including the picker's tests and its pictures
(light, dark, searching). Web typecheck and eslint pass; the Mac Debug build succeeds.

Left: not checked in a signed-in cloud place (needs the owner's sign-in) or in a Release build; the fix ships in the
next Mac release, since the page is the app's built-in shell.

