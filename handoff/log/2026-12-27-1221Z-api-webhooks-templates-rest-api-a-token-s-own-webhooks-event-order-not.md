# REST API: a token's own webhooks, event order, notes from templates

- Date: 2026-12-27 12:21 UTC
- Area: backend
- Branch: claude/api-webhooks-templates

Another service can now connect to Folevi with one API token and nothing copied by hand. Everything the API did before works as it did.

- `GET /me`: the account a token belongs to (id and name). Any scope.
- `GET, POST /webhooks` and `DELETE /webhooks/{id}`: a token's own webhooks. It never sees those made in Settings or by another token. It needs `notes:read` for note and comment events and `tasks:read` for task events, and can only listen in its own places. They are deleted when the token is revoked and stop when it expires. The secret is in the first answer only (a retry with the same `Idempotency-Key` gets it again) and is kept sealed. They count toward the limit of five per account. The iPhone and iPad app's own token can't make one.
- Every webhook event has a `sequence` that only goes up for its endpoint. It is taken in the transaction that reads the note or task, so the higher number has the newer state. A retry keeps its number.
- `GET /templates`, and `templateId` on `POST /notes` in place of `markdown`. Encrypted places neither list nor use templates, and a note from a template there is refused (409 `e2ee_device_only`).
- Schema: three optional fields on `webhooks` (`sequence`, `tokenId`, `requestKey`) and an index, so no migration.
- The API description (1.2.0) and the REST API and webhooks help articles say all this.

Checked: `tests/convex/api-connect.test.ts` (16, written first); the repo suite (1,889) and the website's (2,816) pass, with types and lint. The branch was also deployed to a throwaway local Convex and each new endpoint called over HTTP with a made-up account. Not checked: a delivery to a real public address, and the Playwright specs (their ports were in use by other projects).

Left: not pushed, merged or released; that needs the owner's OK. Settings lists a token's webhooks with the others but doesn't say which token made them. There is still no event for a restored note, a reopened task or a deleted task.
