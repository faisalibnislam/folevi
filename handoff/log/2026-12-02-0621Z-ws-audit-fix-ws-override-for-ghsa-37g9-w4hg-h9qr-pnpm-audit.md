# ws override for GHSA-37g9-w4hg-h9qr (pnpm audit)

- Date: 2026-12-02 06:21 UTC
- Area: web
- Branch: claude/ws-audit-fix

A new high advisory for `ws` (GHSA-37g9-w4hg-h9qr, memory exhaustion through automatic pong replies, fixed in 8.23.0) made CI's `pnpm audit --prod --audit-level high` fail on every pull request (247 and 248 among them) and on main. `ws` 8.21.0 came in through `convex`. Added `ws: ">=8.23.0 <9"` to the overrides in `pnpm-workspace.yaml` and updated `pnpm-lock.yaml` (now 8.23.1). Checked: the audit passes locally (the remaining highs are the reviewed better-auth ones in `auditConfig`), and `pnpm install --frozen-lockfile` works. Nothing else changes.
