# Menu bar note: drag screenshots out, Quick Look, right-click menu; one screenshot mode (hover window, drag area, Return screen)

- Date: 2026-11-28 23:43 UTC
- Area: mac
- Branch: claude/menu-note-drag-out

The owner, 2026-11-29: drag the menu bar note's screenshots anywhere (Finder, Slack, Claude), and one screenshot mode with nothing to pick first: hover a window and click it, drag an area, Return for the whole screen. Their answers: PNG at full size, named "Folevi Screenshot 2026-11-29 at 14.03.12.png"; dragging copies (the screenshot stays in the note); click opens Quick Look; right-click menu; a window shot is the whole window with its shadow; only app windows highlight; Return takes the display under the pointer; the old Area, Window and Entire Screen choices are gone.

What changed (apps/native-kit FoleviMenuBarNote):
- `Capture/ScreenshotService.swift`: one `take()`. The display under the pointer is frozen as before; the new `ScreenshotOverlayWindow` lights the front-most app window under the pointer (window server order, ScreenCaptureKit's capturable windows, layer 0, 40 pt or bigger). A click takes that window alone with `SCContentFilter(desktopIndependentWindow:)` and its shadow; a drag takes an area; Return the display; Esc cancels. The system window picker, `FrameGrabber` and the Mode enum are gone.
- `Capture/ImageExport.swift`: the handed-out PNGs, one temp subfolder each, removed with the screenshot and at launch.
- `Panel/ImageHandout.swift`: an AppKit drag source over each thumbnail that offers a copy only (Finder would otherwise move the file), a click for Quick Look, a right-click menu (Copy, Save to…, Show Larger, Remove); the Quick Look source. `MenuBarNotePanel` takes Quick Look control.
- The model keeps the full-size PNG of each screenshot (`MenuNoteImage.file`, written off the main thread); the note still uploads the smaller image as before. The menu has one "Take Screenshot…" (⇧⌘5).

Checked: `swift build --build-tests` and `swift test --filter FoleviMenuBarNoteTests` (26 tests, 10 new in `HandoutAndCaptureTests`: file name, write and discard, full-size PNG export and remaking it, JPEG handed out as PNG, the thumbnail menu, the single menu command, front-most window under the pointer, coordinate flip, tiny and off-screen windows left out, click/drag/Return on the overlay).

Not checked: nothing interactive ran. Dragging into Finder, Slack and Claude, Quick Look's panel, Save to…, the hover highlight and the window capture with its shadow need a person at the Mac (the owner's OK for UI tests on their screen). Desktop parity: the Windows and Linux app is paused (2026-11-28); nothing recorded.
