# Convex and convex-helpers audit fix

- Date: 2026-12-12 07:32 UTC
- Area: web
- Branch: fix/convex-audit

Two new high advisories made `pnpm audit --prod --audit-level high` fail in the Secret scan check: GHSA-qw8j-4xj7-6f28 (`convex` < 1.48.0, DNS rebinding in anonymous local dev mode) and GHSA-g5c8-w9fp-h5vm (`convex-helpers` < 0.1.127 via `@convex-dev/better-auth`, stream and paginator cursors can bypass index range constraints).

Updated `convex` from `1.46.0` to `1.48.0` in `package.json` and `apps/web/package.json`, added `convex-helpers: ">=0.1.127"` under `overrides` in `pnpm-workspace.yaml`, and refreshed `pnpm-lock.yaml`.

Checked: `CI=true pnpm install --frozen-lockfile`, `pnpm audit --prod --audit-level high` (exits 0), `pnpm typecheck`, `pnpm test:contract` (4 passed), and `node scripts/handoff.mjs check --base origin/main`. Left: nothing.
