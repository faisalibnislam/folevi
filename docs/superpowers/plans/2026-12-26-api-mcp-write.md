# API and MCP writes: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Connected apps and API tokens can edit, delete, organize, upload to and share notes, within two new permissions.

**Architecture:** MCP tools and REST routes both call `runRead` / `runWrite` in `convex/mcp.ts`. New tools live in
`convex/lib/apps/*` as handlers `(w: AppWrite) => Promise<{ result, targets }>`, picked by name from one table. The app's
own mutations are split into a `...As(ctx, profile, args)` function and a thin signed-in wrapper, so apps go through the
same access rules as the buttons.

**Tech stack:** Convex, TypeScript, Next.js, vitest (`pnpm vitest run --project convex <file>`), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-26-api-mcp-write-design.md`

## Global constraints

- Scopes: `notes:edit`, `notes:share`. Old grants and tokens gain nothing. Device tokens keep their four scopes.
- Limits per app or token: 120 changes a minute, 5,000 a day. Uploads: 600 an hour. Repeats remembered 10 minutes.
- Trash only. Nothing an app can call deletes for good.
- Publish and invite always wait in Changes. Text edits, rewrites, restores, note and folder deletions wait when `reviewAppEdits` is on.
- Shared pages (`includeShared`): editable where the person can edit; never deleted, moved, tagged, duplicated or shared.
- A version is saved before any change to a note's words.
- Never log arguments, link tokens or passwords. The repository is public.
- App copy: short, plain, US spelling, no "we", no em dashes.

## Review focus

1. A note edited by a person while an app rewrites it: the stale rewrite is refused and nothing is lost (task 2).
2. Exact text that spans bold or a link, or appears in several lines (task 2).
3. A client that reuses request ids after a restart: the second delete really happens (task 1).
4. An app whose permission was reduced or removed while its proposal waits: accepting still works for the person, the app can do nothing more (task 4).
5. A download link that redirects to a private address, or never ends (task 5).

## Tasks

### Task 1: permissions, limits, repeats
Files: `convex/lib/mcp/{config,tools}.ts`, `convex/mcp.ts`, `convex/apiTokens.ts`, `convex/restApi.ts`, `convex/lib/rateLimit.ts`, `convex/schema.ts`. Test: `tests/convex/app-permissions.test.ts`.
Produces: `ToolDef.destructive?: boolean`; `MCP_SCOPES` with the two scopes; `apiTokens.includeShared?: boolean`; `REPEAT_WINDOW_MS`.
- [ ] Tests: an old grant or token isn't offered `edit_note` and is refused it; `createOnly` refuses both scopes; same id and arguments repeat inside 10 minutes, run again after.
- [ ] Implement, run, commit.

### Task 2: editing words
Files: create `convex/lib/apps/{types,edit}.ts`; use the shared core in `convex/lib/ai/tools/execute.ts`. Test: `tests/convex/app-edit.test.ts`.
Produces: `blockEditOps(rows, documentId, edits, nextId): { upserts: SyncOp[]; deletes: SyncOp[] }`; `replaceText(blocks, find, replace, all): Changed[]`; `rewriteOps(rows, documentId, markdown, nextId)`; handlers `edit_note`, `rewrite_note`; `get_note` returns `version` and `lines`.
- [ ] Tests: replace once, several matches refused, `all`, across bold, line replace/insert/delete, all or none, stale `version`, unchanged lines keep ids, a database blocks a rewrite, a version is saved.
- [ ] Implement, run with `ai-agent.test.ts`, commit.

### Task 3: organizing, folders, Trash
Files: create `convex/lib/apps/organize.ts`; split `convex/organization.ts` and `convex/documents.ts` mutations into `...As`. Test: `tests/convex/app-organize.test.ts`.
Produces handlers `update_note`, `duplicate_note`, `delete_note`, `restore_note`, `create_folder`, `update_folder`, `delete_folder`; `list_recent_notes` with `folderId`, `in`.
- [ ] Tests: each action; subfolders; deleted folder's notes and subfolders listed; shared page can't be deleted or moved; restricted sub-page survives; other places refused.
- [ ] Implement, run with the existing organization and documents tests, commit.

### Task 4: review and encrypted places
Files: `convex/proposals.ts`, `convex/schema.ts`, `convex/lib/e2ee/inboxSeal.ts`, `convex/e2ee/inbox.ts`, `apps/web/src/lib/e2ee/features/inbox.ts`, `apps/web/src/components/views/ChangesView.tsx`. Tests: `tests/convex/proposals.test.ts`, `apps/web/test/e2ee/*`.
Produces: `proposals.kind`: `append | edit | trash | folder_delete | publish | invite`; `propose(ctx, input)`; `get_change`.
- [ ] Tests: each kind waits, is accepted, rejected, refused when stale; queued edits applied on the device; queued edits wait for the person with review on.
- [ ] Implement, commit.

### Task 5: files
Files: create `convex/lib/apps/files.ts`, `convex/appFiles.ts` (download action); split `convex/files.ts`. Test: `tests/convex/app-files.test.ts`.
Produces: `add_file`, `start_upload`, `finish_upload`.
- [ ] Tests: link saved as Folevi's own file, private address and redirect to one refused, size cap, wrong type, storage full, place at end, after a line, as cover, someone else's upload id refused.
- [ ] Implement, commit.

### Task 6: versions and comments
Files: create `convex/lib/apps/{versions,comments}.ts`; split `convex/comments.ts`. Test: `tests/convex/app-history.test.ts`.
- [ ] Tests: list, read, restore and undo a restore; comment, reply, resolve; "via" name; view-only access refused.
- [ ] Implement, commit.

### Task 7: sharing
Files: create `convex/lib/apps/share.ts`; split `convex/sharing.ts`. Test: `tests/convex/app-share.test.ts`.
- [ ] Tests: a link opens nothing until accepted, then opens; rejected never opens; invite sends no email until accepted; needs `notes:share` and manage; turning off is at once.
- [ ] Implement, commit.

### Task 8: REST routes
Files: `convex/lib/restApi.ts`, `convex/restApi.ts`, `convex/restApiServer.ts`, `apps/web/src/lib/api/openapi.json`. Tests: `tests/convex/rest-api.test.ts`, `apps/web/test`.
- [ ] Every tool has its route, scope, body schema, method in CORS and an entry in `openapi.json`; a test compares the lists.

### Task 9: screens and words
Files: `OauthConsent.tsx`, `ApiTokens.tsx`, `ConnectedAppsSection.tsx`, `ChangesView.tsx`, native `SettingsConnectedApps.swift`, `SharedAndChanges.swift`, Help Center `connect.tsx`, website copy, `mcp/README.md`, handoff.
- [ ] Unit tests for the connect screen's defaults (edit ticked, share not); look at each screen.

### Task 10: end to end and review
- [ ] Playwright: connect, edit, delete, restore, upload, accept a public link. By hand with an MCP client and `curl`.
- [ ] Full web, convex and contract tests, types, lint; Swift build and tests for the native labels.
- [ ] Fresh review of the branch, security first; fix; pull request.
