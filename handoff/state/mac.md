# Folevi for Mac (`apps/mac`)

Keep this short and true: rewrite it when things change, and put history in `handoff/log/`.

## Current state

- 1.7.78 is published; installed Macs update through Sparkle. The app is AppKit with the bundled web interface (`apps/mac/project.yml` is main's layout: sources under `Folevi/`, bridge scripts in `Folevi/Bridge/`).
- "Your own server" sign-in is in (PR 105); the owner has not yet tried the sign-in sheet in the app itself.
- Import from Apple Notes (PR 139; reworked 2026-11-28 on branch `claude/apple-notes-import`, not in a release): notes, folders, tags, original dates, and every picture and attachment. Pictures in any format come as pictures (HEIC, TIFF and the rest as JPEG; past 40 megapixels or 18 MB scaled down), files of any size (past 16 MB fetched from `app://folevi/_import/`, `AppleNotesStaging`), and no link in a page ever points at a placeholder. The old dead links came from the 120-uploads-an-hour `upload` rate limit (imports now use `importUpload`, 6000 an hour) and from any failed or misplaced attachment being left as `https://apple-notes-image-N`. Importing again never duplicates: pages keep `importKey`/`importSource` (`convex/schema.ts`), unchanged notes are skipped before they're read, changed ones are updated in place (old text in history), pages edited in Folevi keep their text and only get missing attachments, pages from the old importer are found by folder and title and repaired. Settings shows a progress bar (count, folder, time left, Stop) for every import, web and native. Tested headless only; never run against a real Notes library.
- Settings > Writing (spell check, prediction, US/UK English, the personal dictionary) is a native section (`apps/native-kit/Sources/FoleviMac/Views/Settings/WritingSettings.swift`), saved through Settings' Convex allowlist; not in a release yet.
- The sidebar's More section and Customize sidebar are native (`apps/native-kit/Sources/FoleviMac/Model/SidebarLayout.swift`, `SidebarLayoutStore.swift`, `Views/SidebarCustomize.swift`, `WebSidebar+Mac.swift`), reading and saving the web's layout (`convex/sidebarLayout.ts`, through Settings' Convex allowlist); not in a release yet. Tested headless only.
- Menu bar note (2026-11-28): The Mac is on 1.9.84 (published 2026-11-28, adds PR 210's Foli DNA card layout on Home). Mac 1.9.83 (published 2026-11-28) fixes the quick note hanging on Save and makes Saves to a searchable picker (PR 208). Mac 1.9.82 (published 2026-11-28) has PR 199's quick note under the menu bar icon and ⌥Space, as on Home; it replaced 1.9.81's panel (PR 195, a real note in Folevi's editor): one plain box (Spectral 16), Save makes a note in Drafts or the folder picked with Open and Undo, Add as a task, screenshots, pin, window mode, smallest size 400 by 260 (`apps/native-kit/Sources/FoleviMenuBarNote`, `apps/mac/Folevi/Chrome/MenuBarNoteHost.swift`, `apps/web/src/components/app/MenuBarNote.tsx`). Nobody has tried it in the published build.
- The Mac unit tests (XCTest) and `apps/native-kit` `swift test` were not run for the 1.6.78 release; the Debug build and the universal Release build with its signing checks were.

## Next steps

- The native Home (2026-11-28, branch `claude/native-port-1128`, not in a release): the web's design version 19 on Mac, iPad and iPhone (`FoleviScreens/Home/HomeDashboard*.swift`, engine revision 37). Left: the Shared with me and Templates blocks as lists, Pinned note beyond recent notes, Catch me up on `ai.homeSummary`, a look on a real iPad and iPhone.
- The owner tries the menu bar note in the app: click the icon and ⌥Space, type on the empty page (a note appears in Drafts on the web), pick a workspace folder, New, a screenshot, pin and window mode, VoiceOver.

- The owner tries Float this note on the Mac (several panels, pin off and on, over a full-screen app).
- Try Import from Apple Notes with a Notes account or macOS user made only for testing (with the owner's OK): big library, big attachments (a file over 16 MB goes through `/_import/`; one over 50 MB through the server's large-file finalize), HEIC photos and scans, "denied", checklist ticks, then a second import (nothing new, nothing duplicated) and one after editing a note in Notes and another in Folevi. Watch the progress bar and Stop.
- The owner tries More and Customize sidebar in the app: a drag in Customize sidebar, right-click Move to More, VoiceOver on the More row and the checkboxes, and a change made on the web showing up here.
- The Mac App Store build does not exist (Developer ID only).

Detail from before 2026-11-26 is in `handoff/archive/` (search it for this area's name); nothing there is kept up to date.
