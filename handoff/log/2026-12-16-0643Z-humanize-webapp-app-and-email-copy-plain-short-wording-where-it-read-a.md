# App and email copy: plain, short wording where it read as AI-written

- Date: 2026-12-16 06:43 UTC
- Area: web
- Branch: claude/humanize-webapp

A copy pass over the text people see in the web app (which also runs in the Mac, iPhone and iPad apps) and the
in-app notices Convex writes. Only lines that read as machine-made changed; plain labels stayed as they were.

- Onboarding: "Meet Foli AI" is now "Foli AI"; the first step calls Folevi a digital workspace and drops "Let's";
  "the pages we already made" and "Here's what we set up" lose the "we".
- Foli AI panel: the intro heading on the AI page and in the floating chat is "Foli AI" (was "Meet Foli AI").
- Settings: Appearance says "Dark mode has its own colors" (was "designed, not inverted"); Desktop app hints drop
  "quietly"; Privacy's crash-report line no longer uses "we" or ends on a fragment; Delete account, Import and
  "Use your own key" no longer say "we" or "our server".
- Encryption copy (lib/e2ee/copy.ts, features/ai.ts, SealedChat): "our servers" and "our backups" are now
  "Folevi's servers" and "Folevi's backups", matching the lines in the same file that already said so; the closing
  fragment "Not even Folevi." joins its sentence.
- Sign-in, sign-up, password reset, check-your-inbox and account gates: "We'll email you", "We sent", "We couldn't"
  are rewritten without "we" ("You'll get an email...", "A confirmation link was sent to...", "Couldn't finish
  setting up").
- convex/emailNotes.ts: the three "We ignored an email..." notices now read "An email to your Folevi address ... was
  ignored". Only the message text changed.
- Emails (packages/email) were read and left alone: they are already plain.

Checked: apps/web `npx tsc --noEmit -p .`, eslint on the changed files, full `npx vitest run` (2572 passed);
`npx tsc --noEmit -p convex` and `vitest run --project convex` (1308 passed on a quiet run; earlier runs under load
from other sessions had unrelated timeouts). Playwright specs that look for "Meet Foli AI" and "Not even Folevi."
were updated to the new text but not run here.

Left: the Swift copies of these strings (Meet Foli AI, the dark mode line, "starts quietly", the onboarding ledes)
live in apps/native-kit and apps/mac and need the same change from the native session. British spellings in visible
web strings ("colour", "centre", "Grey") were left: not an AI tell and widespread.

Follow-up the same day (owner: "yes, switch to US spelling and replace the tagline"): visible text in the web app,
admin screens and Convex error messages now uses US spelling (color, center, gray, canceled, summarize, labeled,
license, fulfillment). Identifiers, status values like "cancelled", data keys like "licence", comments, AI prompts
and the engine fixture descriptions' code keys were left as they were; the two engine fixtures were regenerated. The
email sign-off is now "Folevi · A digital workspace for notes, docs and tasks." (templates regenerated, email
package typecheck and 238 tests pass). Web vitest 2572 passed, convex 1308 passed, tsc for web and convex clean.
