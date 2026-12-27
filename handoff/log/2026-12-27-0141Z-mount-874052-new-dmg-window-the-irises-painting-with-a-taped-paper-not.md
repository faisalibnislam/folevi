# New DMG window: the Irises painting with a taped paper note

- Date: 2026-12-27 01:41 UTC
- Area: mac
- Branch: claude/mount-874052

The DMG window now shows the Irises cover sharp and full-bleed, with a paper note taped on it that holds the title,
Folevi, the arrow and Applications (`apps/mac/dmg/render.swift`, positions in `settings.py`). Before, the cover was
blurred away under a veil and the bottom third was empty. The build steps and `publish.mjs` are unchanged.

Checked: built from the released 1.14.97 app. `hdiutil verify` passes; the app inside passes the deep strict signature
check, spctl (Notarized Developer ID) and `stapler validate`. Opened in Finder in Dark Mode with the tab and status
bars on: the labels are readable and nothing on the note is covered.

Left: the test DMG itself is not signed or notarized, and nothing was published. The next `publish.mjs` run uses the new
window. `apps/mac/dmg/folevi-logo.svg` is no longer used by the art.

