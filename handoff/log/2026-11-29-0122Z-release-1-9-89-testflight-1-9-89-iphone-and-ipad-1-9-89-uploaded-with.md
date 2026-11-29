# TestFlight 1.9.89: iPhone and iPad 1.9.89 uploaded with PRs 226 to 229

- Date: 2026-11-29 01:22 UTC
- Area: release
- Branch: claude/release-1.9.89

Folevi Main relayed the owner's "Yes, merge and ship" for PRs 226 to 229; the owner then said "Yes, upload it" in the PR manager session for the TestFlight upload.

- Merged PR 226 (`b3c5461c`), 227 (`51dc7350`), 228 (`696422e7`) and 229 (`708dc47c`) after their CI passed. Before merging, all four were merged onto main in a scratch worktree with no conflicts (`14c07492`); `swift build --build-tests` and `swift test` in `apps/native-kit` passed there (676 tests in six targets, no failures). Main after the merges has the same tree. Vercel deployed main successfully.
- Version 1.9.89 (build 120) on `claude/release-1.9.89`, commit `2536ecb2`, tag `v1.9.89` (local only).
- iPhone and iPad: `node scripts/release.mjs --no-upload` in `apps/ios` (the first run failed because `@jsquash/webp` from PR 227 was not installed in this worktree; `pnpm install --frozen-lockfile` fixed it), then `xcrun altool --upload-app`: "UPLOAD SUCCEEDED with no errors", delivery `e99d21db-7b08-4c6f-bbb8-61e04443d0e5`. IPA `com.folevi.ios` 1.9.89 (120), 119,127,571 bytes, SHA-256 `eaca63756a4cd08779b032b6124e5e6e7262e0ad7bd06f87ae1d68854d387db9`.
- Not done: no Mac release (the Mac stays on 1.9.88 without PRs 226 to 228). No separate iOS Simulator build (the scratch worktree had no `pnpm sync`); the Release archive compiled the same code.
- Not checked: Apple's processing, an install on a device, PR 229's tab bar fix running, PR 227's compression in the native apps, PR 228's card in a running app.
