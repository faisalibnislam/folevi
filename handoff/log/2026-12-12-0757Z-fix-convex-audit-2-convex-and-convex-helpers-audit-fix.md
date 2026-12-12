# Convex and convex-helpers audit fix

- Date: 2026-12-12 07:57 UTC
- Area: web
- Branch: fix/convex-audit-2

Two new high advisories caused `pnpm audit --prod --audit-level high` to fail in CI (`convex` < 1.48.0 DNS rebinding in anonymous local dev mode, and `convex-helpers` < 0.1.127 stream and paginator cursors bypassing index range constraints via `@convex-dev/better-auth`).

Upgraded `convex` from `1.46.0` to `1.48.0` in `package.json` and `apps/web/package.json`, added `convex-helpers: "0.1.127"` under `overrides` in `pnpm-workspace.yaml`, and refreshed `pnpm-lock.yaml`. Diffing `convex/dist/esm/react` between `1.46.0` and `1.48.0` showed zero changes, so updated the version pin in `apps/web/test/local-client.test.tsx` to `1.48.0`.

Checked: `CI=true pnpm install --frozen-lockfile`, `pnpm audit --prod --audit-level high` (exits 0), `@folevi/web` unit test suite (`300` files, `2556` passed, `1` skipped, including `test/local-client.test.tsx`), `pnpm typecheck`, `pnpm test:contract` (`4` passed), and `node scripts/handoff.mjs check --base origin/main`. Left: nothing.
