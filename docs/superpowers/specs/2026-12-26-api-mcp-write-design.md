# Folevi's API and MCP can edit, delete, organize, upload and share

Date: 2026-12-26. Status: approved by the owner the same day, and built.

## Why

AI apps (Claude Code, Claude, ChatGPT, Cursor) and scripts should be able to do in Folevi what a person can: write and
fix notes, clean up and sort them, build long documents with pictures, and run bulk changes. It is also something
Folevi's customers get, so permissions have to be easy to understand. Today an app can create notes, add to the end of
them, and add or change tasks. It can't edit, delete, make folders or upload.

## What the owner decided

| Question | Decision |
| --- | --- |
| Deleting | Trash only, restorable for 30 days. Never for good, never emptying Trash. |
| Permission | A new, separate one. Apps and tokens that exist now keep only what they have. |
| "Ask me before changes are made to existing notes" | Stays off by default. On, text edits and deletions wait in Changes. Moves, renames and folder changes happen at once. |
| Also included | Folders and subfolders, organizing notes, version history, comments, sharing and public links. |
| Uploads | Images and files, from a public web link or as the file itself. |
| Encrypted places | Edits, moves, deletes and folder changes wait for one of the person's devices where the server can't make them. |
| Sharing | Its own permission, off until ticked. Each publish or invitation waits in Changes, whatever the review setting. |
| Limits | 120 changes a minute and 5,000 a day for each app or token (was 30 and 500). |
| Pages shared with the person | An app may change the ones the person can edit, when "Pages shared with you" is on. It can never delete them. |

## Approaches

1. **Grow the tools MCP and the API already share (chosen).** Both go through `runWrite` (`convex/mcp.ts`), which
   checks places, access, encryption and review, and saves a version first. One implementation, one set of rules.
2. **Hand apps Foli AI's agent runs.** It edits notes well, but always proposes and is tied to a chat. Its editing core
   (`convex/lib/ai/tools/execute.ts`, update_note) is worth sharing, so approach 1 takes that part out for both.
3. **Open the sync protocol to apps.** The most powerful, but every app would have to build Folevi's blocks correctly,
   and review and permissions would be hard to explain.

## Permissions

| Scope | Shown as | Default on the connect screen |
| --- | --- | --- |
| `notes:edit` (new) | Edit, organize and delete notes, folders and comments, and add files | Ticked when the app asks for it |
| `notes:share` (new) | Publish notes and invite people. Each one waits for your OK | Never ticked for you |

- `notes:write` keeps meaning "create notes and add to them". An app connected before this gets nothing new until the
  person connects it again. A token's permissions never change: make a new one.
- "Only add new things" turns both new permissions off.
- Tokens get the same two permissions and the "Pages shared with you" switch.
- The iPhone, iPad and Android apps' own tokens don't change.

## What apps can do

MCP tools, with the API route beside each. The API's errors, places and Idempotency-Key work as they do now.

### Edit (`notes:edit`)

| Tool | API | Does |
| --- | --- | --- |
| `edit_note` | `POST /notes/{id}/edit` | Several edits in one call, all or none: replace exact text; replace, insert or delete lines by id |
| `rewrite_note` | `PUT /notes/{id}/content` | Replaces the whole body from Markdown. Needs `version` from the last read |
| `update_note` | `PATCH /notes/{id}` | Title, folder, tags to add and remove, star, archive, icon, cover |
| `duplicate_note` | `POST /notes/{id}/duplicate` | A copy beside the original |
| `delete_note` / `restore_note` | `DELETE /notes/{id}` / `POST /notes/{id}/restore` | To Trash with its sub-pages, and back |
| `create_folder` / `update_folder` / `delete_folder` | `POST /folders`, `PATCH` and `DELETE /folders/{id}` | Folders and subfolders: name, color, icon, parent |

- Reading: `get_note` gains `version` and, when asked, line ids. Listing gains `folderId` and `in` (archive, trash).
  The API gains `GET /folders` and `GET /tags`.
- Replacing text needs exactly one match unless the edit says `all`. No match, or several, changes nothing and says so.
- A `version` that is no longer current is refused (409), so an old rewrite can't wipe newer words.
- A rewrite keeps the lines that didn't change, with their comments, tasks and history. It is refused when it would
  drop something Markdown can't hold (a database, a synced block, a drawing), and names it.
- Deleting a folder works as in the app: its notes go to Drafts and its subfolders move up a level. The answer lists
  them, so an app can put them back.

### Files (`notes:edit`)

- `add_file` / `POST /notes/{id}/files` takes a public `https` link. Folevi downloads its own copy, with the address checks
  bookmarks use now (nothing private or local, each redirect checked), a size cap and a time limit.
- `start_upload` and `finish_upload` / `POST /notes/{id}/uploads` and `POST /notes/{id}/uploads/{uploadId}/finish` take the file itself:
  a one-time address, sent straight to storage, so a large file never passes through the AI app's messages.
- The checks are the app's own: real type from the bytes, metadata stripped from pictures, size limits, storage plan.
- A file is placed at the end of a note, after a line, or as its cover.

### Versions and comments (`notes:edit`)

- `list_versions`, `get_version`, `restore_version`. Restoring saves the note as it is first, so it can be undone too.
- `list_comments`, `add_comment` (on a note, on a line, or as a reply), `resolve_comment`. An app comments as the
  person, marked "via Claude", and the people in the thread are notified as they are now.

### Sharing (`notes:share`)

- `get_sharing`, `publish_note` (expiry, password), `invite_to_note` (email and role), `stop_sharing`.
- Publishing and inviting always wait in Changes. The app gets the link's address at once and it opens nothing until the
  person accepts, because Folevi keeps only a hash of a link and couldn't show it later.
- Turning a link off or removing an invitation happens at once.
- Sharing only covers notes the person manages. Workspaces, members, billing, the Vault and account settings stay out.

### What happened to a change

`get_change` / `GET /changes/{id}` says whether a waiting change was accepted, rejected, expired, applied or failed.

## Review

With the setting on, `edit_note`, `rewrite_note`, `append_to_note`, `restore_version`, `delete_note` and `delete_folder`
wait. Changes shows what goes and what comes. An edit whose lines changed meanwhile can't be accepted, and says why.
Older Mac and iPhone builds show the summary line, and the full view comes with their next release.

## Encrypted places

- Moving, starring, archiving, trashing and restoring don't need the note's words, so they happen at once.
- Text edits (exact text or a whole rewrite), renames, tags and folder names wait for one of the person's devices.
  Line ids aren't offered there: apps read a readable copy without them.
- With review on, such an edit waits for the person's OK on the device, which can read it.
- Files, versions, comments and sharing answer "not available for encrypted notes". The server can't do them, and
  sending the file through it readable would break the promise.
- Everything needs Apps and integrations on. "Always fully encrypted" notes stay closed to apps.

## Safety

- Notes can hold text other people wrote, and an app may follow it. So: no permanent deletion, no sharing without the
  person, every text change versioned, every call in the app's activity, and tool descriptions that say what is
  destructive (`destructiveHint`).
- A download link can carry words out in its address. It needs `notes:edit`, and the activity list shows the site.
- A retried request is recognized by its connection, id and arguments, with no time limit today. Apps restart their ids,
  so a second "delete this" weeks later would be skipped. It will only count for 10 minutes.
- Moving a note or folder to where more people would see it is refused: that is sharing, and the person does it.
- A page kept restricted by the page above it isn't restored on its own while that page is in Trash.
- A note read only in part can be edited, not rewritten.
- Reading versions and comments needs `notes:read` as well as `notes:edit`.
- One call changes at most 400 lines (Convex allows 4,096 database calls in one function).
- Moving or trashing never opens up a restricted page: the access rules of the app's own buttons are used, not copies.

## Not in this

Permanent deletion, the Vault, workspaces and members, billing, settings, databases' rows, note themes, and Android,
Windows and Linux screens (paused).

## How it ships

One branch, built in four steps (edit and organize; files; versions and comments; sharing), each with tests, then one
pull request, so people reconnect their apps once. Merging deploys the web app and server. The Mac and iPhone settings
labels come with their next builds. Help Center, `openapi.json`, the connect screen, Settings and the website's
API lines are updated in the same pull request.

## Checks

- Backend tests for each tool and route: allowed, refused, no permission, wrong place, shared page, stale version,
  retry, review on, encrypted, limits.
- A test that an old connection and an old token can do nothing new.
- End to end in a browser on a local server: connect, edit, delete, restore, upload, approve a public link.
- By hand with Claude Code against the local server, over MCP and the API.
- A security review of the finished branch before it is merged.

## Left to the builder

Names of internal functions, how proposals store edits, the upload budget (its own, 600 an hour), wording within the
owner's copy rules, and the size of the activity list.
