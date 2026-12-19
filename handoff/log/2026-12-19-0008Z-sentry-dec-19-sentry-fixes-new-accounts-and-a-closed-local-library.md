# Sentry fixes: new accounts and a closed local library

- Date: 2026-12-19 00:08 UTC
- Area: backend
- Branch: claude/sentry-dec-19

- FOLEVI-CONVEX-5, "Finish setting up your account.": a new account's first page load asks `workspaces:mine`, `e2ee/keys:status`, `e2ee/keys:listWraps`, `e2ee/spaces:mine` and `connect:me` before `users.bootstrap` has created its profile. `profileOnceCreated` in `convex/lib/auth.ts` answers null in that moment, and the queries answer empty. Signed-out, ended-session, suspended and device-limit refusals are unchanged.
- FOLEVI-WEB-2, "The local library is closed.": `LocalBackend`'s mutations threw synchronously once closed, so the note page's `createSnapshot(...).catch()` on tab hide never caught it. They now reject.

Checked: new tests `tests/convex/profile-not-created-yet.test.ts` and `apps/web/test/local-closed.test.ts`, which fail on the old code; the full backend and web vitest suites; both type checks; eslint on the web files.

The static guard in `tests/convex/static/invariants.test.ts` now lists `profileOnceCreated` as an auth helper: it requires an identity and an active session.

Left: `e2e/vault-team.spec.ts:44` fails its first try in about a quarter of CI runs, on `main` too. After "Set up the Vault" the form comes back empty. Likely cause: the new encryption keys make `useAccountClient` swap the data client and unmount the page mid-setup. Not changed here.

Left: FOLEVI-MAC-1 and FOLEVI-MAC-3 (Mac hangs) are not fixed. Their traces name no Folevi view, only SwiftUI layout and focus work, a system appearance change and a display change. No `@FocusState` sits in a repeated row, so that was ruled out. All are from 1.10.93 and 1.11.93; none has come from 1.11.94 as of 2026-12-19.
