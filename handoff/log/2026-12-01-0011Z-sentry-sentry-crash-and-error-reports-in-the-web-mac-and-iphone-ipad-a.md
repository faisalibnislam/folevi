# Sentry crash and error reports in the web, Mac and iPhone/iPad apps

- Date: 2026-12-01 00:11 UTC
- Area: web
- Branch: claude/sentry

Owner asked for Sentry for bug tracing (2026-12-01) and chose: errors, crashes, hangs and light tracing (10%), no replay; web, Mac, iPhone/iPad and Convex; on by default with a per-device "Send crash reports" switch; never note text, titles, file names or searches.

**Sentry (org `faisal-islam`, US region):** projects `folevi-web`, `folevi-mac`, `folevi-ios`, `folevi-convex` created. DSNs are public and committed. Convex production (`fastidious-clownfish-123`) has the dashboard Sentry integration on (tag `app: convex`); development isn't connected.

**Web:** `@sentry/nextjs` 11.13.0 (exact). `src/instrumentation-client.ts` loads `lib/diagnostics/client.ts` after the page starts, only when `crashReportsAvailable()` (DSN baked in by `next.config.ts` on Vercel builds; never local, Folevi Server or the shell). `src/instrumentation.ts` for server errors. Reports go to `/api/monitoring`, which forwards only envelopes for the configured project (400 otherwise, 403 cross-origin). `dataCollection` turns off user info, cookies, bodies, queries; `lib/diagnostics/scrub.ts` removes the rest. Switch in Settings > Privacy (`localStorage`). Privacy policy and Security subprocessors name Sentry.

**Mac and iPhone/iPad:** `sentry-cocoa` 9.36.0, native-kit `FoleviDiagnostics` + `FoleviCrashReporter`, started in each AppDelegate, Release only, switch in Settings > About. `scripts/sentry-dsyms.mjs` called from `apps/mac/scripts/publish.mjs` and `apps/ios/scripts/release.mjs`.

**Checked:** web unit tests (`test/diagnostics-scrub.test.ts`, csp, routes), typecheck, lint, a Vercel-style production build; ran it locally and a thrown error reached `folevi-web` with no IP, body or cookies; switch off sent nothing; relay rejected a foreign DSN and another origin. Native: `swift build --build-tests`, `swift test` for FoleviDiagnosticsTests (13), settings and snapshot suites, FoleviMac/FoleviPhone tests (one known-flaky timing test passed on rerun), Mac Debug, Mac Release and iOS Simulator Debug builds.

**Left:** no native event sent yet (needs a Release build run); `SENTRY_AUTH_TOKEN` in Vercel and the release shell (plus `brew install getsentry/tools/sentry-cli`) for readable stack traces; WKWebView JavaScript errors in the apps aren't covered.
