# Release 1.11.93: Mac published with Columns

- Date: 2026-12-13 06:19 UTC
- Area: release
- Branch: release/1.11.93

Folevi 1.11.93 (build 126), a Big update for the Mac: the Columns layout, the fuller note inspector and full-bleed floating
notes (PR 268, made with Google Antigravity). Antigravity cut the version commit `81290efe` but didn't publish. The owner
asked in chat to merge everything and push the update; published from `66c55f76` on `release/1.11.93` (PR 271).

- Fix before release (`EonNoteColumn.swift`): the note column picked again from its loaded rows on every list change, so
  with Columns on an older note, or one opened from another list, was swapped for a different one, also while typing. It now
  picks only when no note is open (`noteToShow`) and moves on when the open note is trashed or archived
  (`moveOnIfNoteLeft`). Its Up and Down keys work only in its own window.
- Tests: `node apps/mac/scripts/build.mjs --test`, 208 tests, 5 `ServerFlowTests` skipped, 0 failures.
- Mac: `node apps/mac/scripts/publish.mjs`. Hosted `Folevi-1.11.93.dmg` and `Folevi.dmg` are the same file (SHA-256
  `ed4ff72b9cd0a18222758eb9be76a71799cf7c81e375999c977c3295df8f1b1f`); hosted ZIP 119,364,769 bytes, SHA-256
  `623ca6adeb6b1c4f9cd99c86219d3a449972dbb9994ff5f8b881f830d01f53b5`. Feed's first item 1.11.93 with deltas from 125, 124
  and 123, each 200 at its listed length. Stapled, `codesign --verify --deep --strict` passed, spctl says Notarized
  Developer ID, team 7K32QQ2FX8, x86_64 and arm64. dSYMs in Sentry (folevi-mac).
- Website: folevi.com/changelog entry for 1.11.93 (`content/changelog.ts`).
- The local tag `v1.11.93` is on the version commit `81290efe`, one commit before the shipped source; left there, since
  tags are never moved. Not pushed.

Left: nobody has let Sparkle update an installed 1.10.93 to it, or used Columns and floating notes in the published build
by hand. The changelog page has no 1.10.93 entry. iPhone and iPad stay on 1.9.93.
