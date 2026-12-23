# Dependency audit: es-toolkit pinned, a better-auth phone advisory recorded as not reachable

- Date: 2026-12-23 02:27 UTC
- Area: web
- Branch: claude/mac-web-parity

Two advisories published on 2026-12-23 failed the audit on every pull request.

- GHSA-mc5p-3gj7-h877: `es-toolkit` (through mermaid) overridden to `>=1.53.1 <2`, now 1.54.0. Diagram tests pass.
- GHSA-q747-mqgr-4gh7: `better-auth` phone sign-in. Folevi has no phoneNumber plugin (`convex/auth.ts`), so it is listed
  in `auditConfig` with the reason.

Left: the newest `@convex-dev/better-auth` takes better-auth 1.7.25 and later, so the upgrade the ignore list waits for is
possible now. It touches sign-in, so it needs its own pull request.
