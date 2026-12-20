# Mac window uses Folevi's tooltip everywhere

- Date: 2026-12-20 14:24 UTC
- Area: mac
- Branch: claude/mac-tooltips

- The 42 system tooltips (`.help`) in `apps/mac/Folevi` are now `.foleviTooltip`.
- An open tab shows its full name; the other tabs show only their hover preview, so the two never overlap. A tab's close button has a tooltip only while it is visible. "Close (⎋)" is "Close (Esc)", which the keycap style understands.
- `.help` also gave VoiceOver its words and `.foleviTooltip` does not, so icon buttons that had no label of their own got an `accessibilityLabel` (or a hint, for Add and Web in Foli AI).

Checked: the Mac Debug build succeeds; `FoleviDesignTests` (39 tests, `noSystemTooltipsInTheMacApp` included) and `TabPreviewStateTests` pass.

Left: nobody has looked at the tooltips or tried VoiceOver in the running app, and the app's own `FoleviTests` were not run (they open the app on the owner's desktop). Ships with the next Mac release.
