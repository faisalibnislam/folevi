# e2ee listWraps and spaces.mine answer empty when signed out

- Date: 2026-12-15 08:18 UTC
- Area: backend
- Branch: claude/sentry-fixes-2

Follow-up to PR 275. After it went live, prod logs still showed "Sign in to continue." on page load from `e2ee/keys:listWraps` and `e2ee/spaces:mine` (Sentry groups them with FOLEVI-CONVEX-1). Both now return an empty list when nobody is signed in, like `e2ee/keys:status` returns null.

Checked: backend tsc; `tests/convex/e2ee*.test.ts` (167 pass), including a new test in `e2ee-status-signed-out.test.ts`.
