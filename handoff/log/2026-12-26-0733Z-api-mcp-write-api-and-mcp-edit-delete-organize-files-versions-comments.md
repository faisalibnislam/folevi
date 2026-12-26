# API and MCP: edit, delete, organize, files, versions, comments, sharing

- Date: 2026-12-26 07:33 UTC
- Area: backend
- Branch: claude/api-mcp-write

Connected apps (MCP) and API tokens can do what a person can in their notes, within two new permissions. The owner chose
the scope and the safeguards; `docs/superpowers/specs/2026-12-26-api-mcp-write-design.md` has them.

## What changed

- **Permissions:** `notes:edit` and `notes:share` (`convex/lib/mcp/config.ts`). Connections and tokens made before have neither. An app's registration keeps the scopes there were when it registered, so `allowNewScopes` (`convex/auth.ts`) adds the ones it asks for, or every app would fail to reconnect. The person still chooses on the consent screen, where Share is never ticked for them.
- **Tools:** edit, rewrite, rename, file, tag, star, archive, duplicate, Trash and restore, folders, files from a link or uploaded, versions, comments, publish and invite (`convex/lib/apps/*`, `convex/appFiles.ts`). REST routes are made from the same tools (`TOOL_ROUTES`, `convex/lib/restApi.ts`), and so is `openapi.json` (`UPDATE_OPENAPI=1`, `tests/convex/openapi.test.ts`).
- **Editing:** `packages/editor-schema/src/noteEdits.ts`, shared by the server, Foli AI and, for encrypted notes, the person's device. A rewrite keeps unchanged lines and their ids.
- **Changes:** proposals have kinds (edit, restore, trash, folder_delete, publish, invite). Publishing and inviting always wait. A public link's address is given to the app at once and opens nothing until accepted; only its hash is kept.
- **Partial reads:** a read that shows part of a note gives a version that `edit_note` takes and `rewrite_note` refuses, and so does a change made without the version of a whole read.
- **Limits:** 120 changes a minute and 5,000 a day for each app or token, 600 files an hour, 400 lines in one call. A repeated request counts as one for 10 minutes (it was forever, so a later request with the same id could be skipped).

- **Files that aren't used:** a file whose change is turned down, or that couldn't be placed, is deleted only when no line (deleted ones too), later version or other waiting change could show it (`convex/lib/apps/unusedFiles.ts`). Each is looked at in a mutation of its own, so the hourly proposal sweep never reads a note's lines.
- **Large proposals:** one may hold 700 KB, so listing, sweeping and clearing them stop at a size, not only a count, and go on in another run.
- **Idempotency-Key:** operation ids no longer come from the key itself, because the sync engine remembers them for 30 days and a key used again after its day changed nothing. `apiRequests` keeps the answer, or for a public link just what the change was made under.

## Worth knowing

- `convex/mcp.ts` and `convex/lib/apps/*` import each other. A table of handlers made while `mcp.ts` loads was empty in the deployed bundle, and only the browser test showed it. Look such things up when they're called.
- A local Convex backend needs a short `TMPDIR` on this Mac (`/private/tmp/fcvx`), and a restart after `scripts/setup-local.mjs` (it keeps the sign-in keys from before the new secret).

## Checked

- Backend tests: 1,440 passed, 1 skipped. Web: 2,816 passed, 1 skipped. `editor-schema`: 572 passed, 1 skipped. Contract tests, types and lint pass. Run the suites one at a time: under load their 5 second limits run out.
- `apps/web/e2e/mcp-edit.spec.ts` and `mcp-connect.spec.ts` pass against a real local Convex backend, including an app registered before these permissions existed.
- Mac settings and the shared Changes and Settings screens: 388 Swift tests pass. Run them with little else going on: under load their 3 second waits time out.
- On the local backend a rewrite of 600 lines worked and 900 failed on Convex's limit, so one call stops at 400.
- Downloads: a real PDF arrived; plain `http`, a cloud metadata address and a public name that points at this computer were refused.

- A separate review of the whole branch, security first, and a second look at the fixes. What they found is fixed and guarded by `tests/convex/app-safety.test.ts`; each of those tests fails on the code as it was reviewed.

## Left

- The Mac, iPhone and iPad apps show a proposal's summary with Accept and Reject; the lines it changes show on the web only. The Mac's new permission names come with its next build.
- Claude and ChatGPT themselves were not connected to it.
