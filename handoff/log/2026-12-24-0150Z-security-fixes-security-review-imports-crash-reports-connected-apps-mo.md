# Security review: imports, crash reports, connected apps, moves

- Date: 2026-12-24 01:50 UTC
- Area: web
- Branch: claude/security-fixes

A review of what changed since the audit of 2026-11-26 (629d02422) found these. All fixed, each with a test.

- **Import** (`convex/imports.ts`): a workspace member who guessed the title of a restricted note in a folder could
  read its preview and overwrite it by importing a file with that title. An import now only finds pages its person
  can edit.
- **Crash reports** (`apps/web/src/lib/diagnostics`): Sentry 11 streams traces past `beforeSendTransaction`, so they
  skipped the scrubber and the Settings switch, and carried whole addresses, an encrypted share's key included.
  Traces are sent whole again (`traceLifecycle: "static"`), link tokens are taken out of every address, quoted words
  out of error messages, and reports don't start when off or on a page whose address is a key. Counts in Sentry over
  the last 30 days: no address with a `#k=` key, 100 spans with a `/s/` address.
- **Errors from Convex** (`fail()`): titles, names and email addresses are out of their messages, since Convex
  reports what is thrown to Sentry.
- **Connecting an app** (`OauthConsent.tsx`): the screen listed the first three addresses an app registered, not the
  one the code goes to. It now names that one.
- **`/mcp`**: refuses tokens whose session ended and tokens bound to a key; `resources/read` counts toward the limit.
- **Moving a folder**: notes the person can't see are no longer counted, and the ids of pages under a restricted
  one aren't given to other members' devices.
- `semver` pinned to its patched versions. `pnpm audit --prod` finds nothing.

Checked: all backend tests (one timed out on this busy Mac and passed alone), the crash report tests through the real
SDK (they fail without the fix), types, ESLint. Not checked: Convex's own Sentry reports in production.

Left: forged mail on Folevi Server (`convex/lib/mime.ts` trusts any `Authentication-Results` header). Fix before that
product resumes.
