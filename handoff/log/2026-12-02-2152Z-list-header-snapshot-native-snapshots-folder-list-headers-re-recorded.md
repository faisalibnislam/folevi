# Native snapshots: folder list headers re-recorded for the real note cards

- Date: 2026-12-03
- Area: mac
- Branch: claude/list-header-snapshot

`ListHeaderSnapshotTests.titleRowsLightAndDark` failed on `main`: `list-header-folder-nested-mac-dark` differed by
1.32% of pixels, the same on every run. Bisected (native-kit and packages, from 9893bd08, where the references were
recorded and the test passes) to a37ee127 "Folder cards draw their notes as the real note cards": the notes peeking
out of a folder card became each note's own card (WebNoteCard), matching the web. An intended change, so the
references were stale, not the header.

Re-recorded the eight folder list-header references (`list-header-folders-*` and `list-header-folder-nested-*`, Mac
and iPad, light and dark) with `FOLEVI_RECORD_SNAPSHOTS=1`. All eight had drifted from that change; only the Mac dark
one was past the threshold. Looked at the new images: the notes show as real note cards.

Checked: full `swift test` in `apps/native-kit` passes (every suite, including the Foli AI streaming p95 test this
run). CI builds no Swift, which is why this went unnoticed for a few days: run `swift test` locally after native
card or folder changes.
