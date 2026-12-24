# Mac: Settings, Foli AI, Foli DNA, Vault, Help, Shared and Reviews gone over (audit section D)

- Date: 2026-12-24 18:21 UTC
- Area: mac
- Branch: claude/mac-pages

What changed is listed line by line in `docs/audit/MAC-UI-AUDIT-2026-12-24.md`, section D. In code:

- `WebButton` and `NativeSettingsButton` set the app's font on the label itself: a system button ignores a font set round it.
- `MacSettingsModel.query` keys its stores by sorted JSON. It used a dictionary's description, whose order changes, so pages asked again for what they had.
- `ScrollEdgeBand` is the card's plain fill; the Vault hides it and draws its own.
- Foli DNA's controls are in the page's bar (`CardItems`); the iPad and iPhone keep the old header.
- `mac.mjs cmd click` and `cmd typeKeys` take `windowNumber`, so a script can use Settings and sheets.

Checked: pictures of every screen in light and dark at 860, 1280 and 1700 pt; the Settings switches, theme, note lists and search, a chat, and adding, revealing and deleting a Vault item were driven in the Debug app; the account's sections were pictured from fixtures. The Mac's Foli DNA snapshots were recorded again for the new bar.

Left: the `list-header-*` snapshots fail since the page bar changed (not from this work). Shared with me, Changes and Reviews with real rows were not seen on screen: the demo engine has none.
