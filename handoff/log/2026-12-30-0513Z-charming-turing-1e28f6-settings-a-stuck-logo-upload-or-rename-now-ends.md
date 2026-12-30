# Settings: a stuck logo upload or rename now ends with a reason

- Date: 2026-12-30 05:13 UTC
- Area: web
- Branch: claude/charming-turing-1e28f6

The owner's workspace logo stayed on "Uploading…" and a rename did nothing, with the sync dot on "Saved".

What reproduces it: a connection that goes quiet while still open (nothing comes back). Convex only notices after 60 seconds of silence, and until then every change just waits. The upload's own transfer (`fetch`) had no time limit at all, so if that stalls the button never comes back. An expired or refused sign-in token was ruled out: it turns the dot to "Offline". Not known: what made the owner's connection go quiet; production logs didn't go back far enough.

Now:

- `apps/web/src/lib/app/answered.ts`: a change made straight to the server waits 20 seconds for its answer, then says "Folevi didn't answer. Check your connection and try again." The change may still go through later, so use it only for changes that are safe to make twice.
- `lib/app/identityImages.ts`: `setWorkspaceLogo` and `setProfilePicture` do every step, each with a limit (60 seconds for the picture itself, 45 for the server's check). Settings on the web and the iPhone layout, and the engine's `workspace.setLogo` and `settings.setAvatar` (Mac), all use them.
- Rename shows "Renaming…", runs once (the iPhone row commits on Return and again on leaving the field), and keeps the typed name after an error.
- `lib/images/compress.ts`: a picture worker that stopped is replaced. Before, every later picture waited 60 seconds on it.

Tests: `test/stuck-changes.test.tsx` and `test/image-compress-worker.test.ts` (all seven failed before), and `e2e/identity.spec.ts` has a logo over 4 KB (the old one was too small to be compressed) and a quiet connection. The full web suite passes; tests that failed while the Mac was overloaded passed on their own. Type check and lint pass.

Left: uploads into notes (`lib/sync/uploads.ts`) also send with no time limit. Locally, e2e helpers that turn on two-step verification stop at "Couldn't start setup": the development backend's answer has no `method`, probably because it is older than the Better Auth 1.7.31 upgrade.
