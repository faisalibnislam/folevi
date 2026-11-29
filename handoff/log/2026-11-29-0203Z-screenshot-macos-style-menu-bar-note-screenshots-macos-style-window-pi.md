# Menu bar note screenshots: macOS-style window picking (topmost window, Folevi's own included, no dimming)

- Date: 2026-11-29 02:03 UTC
- Area: mac
- Branch: claude/screenshot-macos-style

The owner, 2026-11-29, with a screen recording of Mac 1.9.89: window selection "doesn't select the most top windows, isn't as good looking as macOS screen capture tool". Chosen: keep the all-in-one mode, rebuilt macOS style.

Cause of the wrong window: the targets and the frozen frame left out every Folevi window, so with the pointer over a Folevi window the window behind it lit up.

What changed (`FoleviMenuBarNote/Capture/ScreenshotService.swift`):
- The frozen frame and the targets include every on-screen window, Folevi's own too (the menu bar note has already stepped away). The front-most one under the pointer is the one lit and taken.
- The look follows macOS's ⇧⌘4 window capture: nothing dimmed, no banner; the hovered window gets a soft blue tint in a rounded shape (16 pt, macOS 26's window corner); the pointer is a camera over a window, a crosshair elsewhere; a drag shows a light box with its size.
- Window shots are as before: the whole window with its shadow.

Checked: `swift test --filter FoleviMenuBarNoteTests` (29 tests; new `OverlayLookTests` draws the overlay and checks the pixels: untouched outside the window, tinted inside; the drawing looked at).

Not checked: the real overlay on a Mac (hover over Folevi and other apps' windows, the camera pointer, a click on a Folevi window).
