# Sentry fixes: race-free auth rate limits, signed-out e2ee status, empty ghost-text reply, Home dots tile

- Date: 2026-12-15 07:39 UTC
- Area: backend
- Branch: claude/sentry-fixes

Fixes for the open Folevi issues in Sentry (org faisal-islam).

- FOLEVI-CONVEX-2, "rateLimit key already exists": Better Auth's database rate-limit storage reads a row and inserts it in separate calls, so two requests at once from one address raced on the insert. `convex/betterAuth/rateLimit.ts` adds `get`, `set` and an atomic `consume` mutation on the component's rateLimit table, and `convex/auth.ts` passes them as `rateLimit.customStorage`. `consume` also prunes up to 20 stale rows when a window resets. The component's `_generated` files were regenerated with `npx convex codegen` against the dev deployment.
- The 431 "Sign in to continue." events from `e2ee/keys:status`: the web app watches it from the first page load, before the token reaches Convex. The query now answers null when nobody is signed in, and `provider.tsx` and `e2ee/keys/session.ts` treat null as "no answer yet".
- FOLEVI-CONVEX-4, `aiComplete:complete`: the ghost-text prompt allows an empty reply, which the providers report as an error. It is now an empty suggestion (`isEmptyReply` in `lib/ai/common.ts`).
- FOLEVI-MAC-2, a hang drawing Home's DNA map: the card's dot grid was one path of about a thousand ellipses; it is now a 16 pt tile repeated with `.tiledImage`.

Checked: new tests `tests/convex/auth-rate-limit-storage.test.ts`, `ai-complete-empty.test.ts`, `e2ee-status-signed-out.test.ts`; the auth, Apple sign-in, server-edition and breached-password tests (all pass with the new storage); web tsc, eslint and `test/e2ee`; backend tsc; native-kit `swift build --build-tests` and `swift test`.

Left: FOLEVI-MAC-1 (Mac hangs) has no Folevi frames in any event, only SwiftUI's focus lookup during layout and one system appearance change blocking in WindowServer, so nothing was changed for it. FOLEVI-CONVEX-3 ("Client disconnected" on `/files/`) is a client closing the download, outside the handler.
