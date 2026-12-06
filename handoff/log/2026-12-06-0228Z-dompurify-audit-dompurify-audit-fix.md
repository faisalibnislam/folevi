# DOMPurify audit fix

- Date: 2026-12-06 02:28 UTC
- Area: web
- Branch: claude/dompurify-audit

A new high advisory, GHSA-hrxw-jjj6-2g2j (DOMPurify `SAFE_FOR_TEMPLATES` bypass, fixed in 3.5.0), made `pnpm audit --prod
--audit-level high` fail in the Secret scan check on every pull request (first seen on PR 263). DOMPurify comes in through
`mermaid`. The override in `pnpm-workspace.yaml` goes from `>=3.4.17` to `>=3.5.0`, and the lockfile resolves 3.5.1.

Checked: `pnpm install --frozen-lockfile`, then `pnpm audit --prod --audit-level high` exits 0. CI runs the web tests and
e2e. Left: nothing.
