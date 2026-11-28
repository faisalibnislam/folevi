# iPhone and iPad 1.9.86 uploaded to TestFlight: Templates, titles, tab bar, Help and Reviews

- Date: 2026-11-28 17:00 UTC
- Area: release
- Branch: claude/release-1.9.86

By the PR manager session.

The owner's words, in this session on 2026-11-28: "release TestFlight 1.9.86 when ready". The Folevi Main session also relayed "yes to both" for the same upload. I had told the owner 1.9.86 would carry PRs 215 and 216; PR 219 merged before the upload, so the build was made again from main and has it too, and its release notes say so.

Version: 1.9.86, build 117, Small update, cut with `node scripts/version.mjs release patch --notes-file`; the Help and Reviews line was added to `CHANGELOG.json` afterwards and written out with `version.mjs sync`. iPhone and iPad only. The Mac stays on 1.9.84 (115).

What is in it over 1.9.85: PR 215 (the iPhone Templates screen shows the built-in templates; Translate in the note's Foli AI sheet is a full-width primary button), PR 216 (iPhone titles match Tasks, the tab bar never minimizes, Customize is in the top bar because iOS does not deliver taps to a button in the large title, Catch me up fills the column), PR 219 (Help and Reviews fit the iPhone screen).

Checks before merging, each on the PR's head merged with main and the PRs queued before it: `swift build --build-tests` and every native suite (screens 257, Mac 279, design 36, the 28, 20 and 16 suites) for 215, 216 (both heads, `c8405aa3` and `c59c89cc`) and 219; for 216 also `node scripts/simulator.mjs build` in `apps/ios` (exit 0), since it changes `RebuildFrame.swift` and `RebuildHome.swift`. CI: PR 215's shard 3 of 8 failed twice in encryption tests it does not touch (`e2ee-workspace.spec.ts:8`, `e2ee-approve.spec.ts:8`) and passed on the second re-run; PR 217 hit the vitest teardown error in `tests/convex/backend.test.ts` again and passed on re-run.

TestFlight: built in the release worktree at `60672906`; `git diff` against main at PR 215's merge (`74d4d442`) listed no file outside the version files. The IPA is `com.folevi.ios` 1.9.86, build 117, 118,673,916 bytes, SHA-256 `da95b278edd637dc527f35f802f4439ddfd4b493271bb2266961c3fdc2d36fee`, checked again right before the upload. `xcrun altool --upload-app --type ios`: "UPLOAD SUCCEEDED with no errors", delivery `123fac43-e7cf-4261-a6dd-3f2d0381adfc`. Internal testing only. Tag `v1.9.86` at `60672906`, local only.

Not checked: Apple's processing, the build showing for the "Folevi team" group, and any of it on a real phone. The sessions that wrote the changes checked them on iPhone 17e and 18 Pro Max Simulators.

PR 217 (the 1.9.85 record) showed as conflicting on GitHub after PR 216 merged, although `git merge-tree` against main was clean; pushing a commit that merged main into its branch cleared it.
