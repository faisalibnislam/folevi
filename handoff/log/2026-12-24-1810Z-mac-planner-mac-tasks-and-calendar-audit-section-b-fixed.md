# Mac Tasks and Calendar: audit section B fixed

- Date: 2026-12-24 18:10 UTC
- Area: mac
- Branch: claude/mac-planner

Changed: Tasks has one bar (count, filter, views, Add task) and its headings and checks stand under the title. The
priority's flag follows the task's words. Every time follows the Mac's 12 or 24 hour setting. The month and the week fit
the window with the picked day's list beside them, or under them on a page less than 860 pt wide. Bugs fixed on the way
are listed in `docs/audit/MAC-UI-AUDIT-2026-12-24.md`, section B, among them a task dropped on another day staying where
it was on macOS 27.

Checked: the Debug app on the scratch library in light and dark at 860, 1280 and 1700 pt (tick, reopen, Undo, filter,
arrow keys, paging, Schedule for today, the dialogs open), new tests in `PlannerFixesTests` and `FeatureModelTests`, and
an iOS build of the shared screens.

Left: dragging a task with a real mouse, and saving from Edit task by hand (scripts can't press a button in a sheet). The
24-hour clock is checked by tests only. The focused field in a dialog is gray (`NativeFieldBox`, shared with the iPad).
