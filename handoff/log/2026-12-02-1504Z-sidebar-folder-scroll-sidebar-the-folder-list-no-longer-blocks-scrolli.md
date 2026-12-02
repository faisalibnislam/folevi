# Sidebar: the folder list no longer blocks scrolling (Mac app)

- Date: 2026-12-02
- Area: web
- Branch: claude/sidebar-folder-scroll

The owner, in Folevi for Mac (1.9.90): the sidebar wouldn't scroll and the last folders stayed under the account
footer. Inspected in the running app (computer use, read and one scroll): the sidebar is the web `Sidebar.tsx` in the
app's web view. A scroll over the upper rows moved the sidebar; a scroll over the folders moved nothing.

Cause: with every folder shown ("+N more"), the folder list was its own scroll box (`max-h-[50dvh] overflow-y-auto
overscroll-contain`). In the Mac app's web view the box never needed to scroll, and `overscroll-contain` kept the wheel
from passing on to the sidebar, so over the folders nothing scrolled.

Fix: the folder list is part of the sidebar's single scroll (`apps/web/src/components/app/Sidebar.tsx`); the sidebar's
scroll area carries `data-drag-scroll`, so a dragged note or folder still scrolls it near the edges
(FolderDropLayer). `e2e/folder-drag.spec.ts` now checks the group doesn't scroll by itself and the sidebar does.

Checked: tsc, eslint, all 2548 web unit tests; in WebKit (Playwright) the sidebar scrolls with the wheel over the
folders. Not run: the folder-drag e2e (needs the local backend); the expanded "+N more" state in the demo library (it
has too few folders). The Mac app gets it when it next loads the web app (or its next release, if it bundles it).

Follow-up (CI): the folder-drag e2e failed at "Move to the top level". With the folders in the sidebar's own scroll, that drop target (after the list) could sit out of sight while dragging. It is now pinned to the bottom of the sidebar's visible area during a subfolder drag (`sticky bottom-0`, sidebar background). All 3 folder-drag specs pass locally against the CI-style local backend.
