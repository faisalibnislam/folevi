# vite audit fix

- Date: 2026-12-19 00:11 UTC
- Area: web
- Branch: claude/vite-audit

A new critical advisory for vite, GHSA-p4f5-76q4-ffq7 (8.3.0 to 8.3.6, fixed in 8.3.7), made the Secret scan check's
`pnpm audit --prod --audit-level high` fail on every pull request. vite comes in through `better-auth > vitest`. The
override in `pnpm-workspace.yaml` goes from 8.3.5 to 8.3.7. The exact pin dates from the October security pass
(`150e42033`), which gave no compatibility reason for it; it stays exact so vite keeps to 8.3.x. In the lockfile only vite,
rolldown and their own packages changed version.

Checked: the audit exits 0, the `packages/editor-schema` tests pass, and the web changelog and version tests pass. CI runs
the rest.

The same pull request fixes a flaky CI failure: the Convex integration step sometimes exited 1 with every test passing,
on "EnvironmentTeardownError: Closing rpc while "onUserConsoleLog" was pending" (PR 260, and this one's first run). The root
`vitest.config.ts` now sets `disableConsoleIntercept: true`, so tests print straight to stdout and that channel isn't used
for logs. Logs no longer carry the "stdout | file > test" header. Checked: `pnpm exec vitest run`, 1724 passed, 11 skipped,
no intercepted lines. Left: nothing.
