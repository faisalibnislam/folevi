import Link from "next/link";
import { StatusPill } from "../../mini";
import { Btn, Fig, LibraryCard, MenuMock, SettingsCard, Switch } from "../figures";
import { HelpLink, Table } from "../prose";
import { HELP_REWRITE, type DocArticle } from "../types";

/*
 * Import, export and connected apps (settings/DataSection.tsx, Connected apps settings, the MCP server and REST API in
 * convex/http, webhooks, the web clipper, email-in), and Troubleshooting (LibrarySection.tsx, SyncStatus.tsx,
 * components/auth).
 */

const webhookVerify = `import crypto from "node:crypto";
import express from "express";

const secret = process.env.FOLEVI_WEBHOOK_SECRET; // whsec_...
const app = express();

// Read the body raw: the signature covers the exact bytes Folevi sent.
app.post("/folevi", express.raw({ type: "application/json" }), (req, res) => {
  const parts = Object.fromEntries((req.get("Folevi-Signature") ?? "").split(",").map((p) => p.split("=")));
  const expected = crypto.createHmac("sha256", secret).update(\`\${parts.t}.\${req.body}\`).digest("hex");
  const valid = typeof parts.v1 === "string" && parts.v1.length === expected.length && crypto.timingSafeEqual(Buffer.from(parts.v1), Buffer.from(expected));
  const recent = Math.abs(Date.now() / 1000 - Number(parts.t)) < 300;
  if (!valid || !recent) return res.status(400).send("Bad signature");

  const event = JSON.parse(req.body);
  console.log(event.type, event.data.id);
  res.sendStatus(200);
});

app.listen(3000);`;

export const connectArticles: DocArticle[] = [
  {
    slug: "import-and-export",
    section: "connect",
    title: "Import notes and export everything",
    nav: "Import and export",
    description: "Import Markdown, Obsidian vaults, Notion, Evernote, Word, HTML and CSV into Folevi, and export any note as Markdown, HTML or PDF, or everything as a ZIP.",
    keywords: ["import", "export", "notion", "evernote", "enex", "obsidian", "markdown", "word", "docx", "csv", "pdf", "zip", "backup", "migrate"],
    legacyAnchor: "import-export",
    published: "2026-09-25",
    updated: HELP_REWRITE,
    faq: [
      { q: "Can I import my Notion workspace into Folevi?", a: "Yes. Export from Notion as Markdown & CSV, then choose the ZIP in Settings → Import & export. Pages keep their nesting and databases come in as tables." },
      { q: "Can I export all my Folevi notes?", a: "Yes. Settings → Import & export makes a ZIP of every note as Markdown, in folders that match your sidebar, with attachments." },
    ],
    body: () => (
      <>
        <h2 id="import">Import</h2>
        <ol>
          <li>Open Settings → Import & export.</li>
          <li>Choose files or a whole folder.</li>
          <li>Check the list of anything Folevi couldn’t bring across.</li>
        </ol>
        <Table
          label="What Folevi imports"
          head={["From", "What to choose"]}
          rows={[
            ["Notion", "The ZIP from Notion’s Export, as Markdown & CSV."],
            ["Evernote", ".enex files. Each notebook becomes a folder."],
            ["Obsidian and Markdown", "A folder or ZIP of .md files. Linked images come too."],
            ["Word, HTML, CSV", ".docx, .html, and .csv as a table."],
            ["Apple Notes", <HelpLink key="an" slug="import-from-apple-notes">In the Mac app</HelpLink>],
          ]}
        />
        <p>Folders keep their nesting, up to 5 levels. Up to 400 notes go in one import.</p>
        <h2 id="export">Export</h2>
        <ul>
          <li>One note: choose <strong>Export…</strong> from its ••• menu, then Markdown, HTML or PDF.</li>
          <li>Everything: Settings → Import & export makes a ZIP of every note as Markdown, with attachments and a <code>manifest.json</code>.</li>
        </ul>
        <p>A free library is already plain files in a folder you chose.</p>
      </>
    ),
  },
  {
    slug: "connected-apps",
    section: "connect",
    title: "Connect Claude, ChatGPT and other AI apps (MCP)",
    nav: "Connected apps (MCP)",
    description: "Let Claude, ChatGPT, Cursor or any MCP app read, write, edit and organize your Folevi notes and manage tasks, with your permission. Remove access at any time.",
    keywords: ["mcp", "claude", "chatgpt", "cursor", "connector", "model context protocol", "integration", "ai apps"],
    published: "2026-10-14",
    updated: HELP_REWRITE,
    body: () => (
      <>
        <ol>
          <li>
            In the AI app, add a custom connector (or remote MCP server) with the address <code>https://app.folevi.com/mcp</code>.
          </li>
          <li>Sign in to Folevi in the page that opens.</li>
          <li>Pick what the app may do and which places it may use, then choose Allow.</li>
        </ol>
        <p>
          In Claude Code: <code>claude mcp add --transport http folevi https://app.folevi.com/mcp</code>. In Cursor or VS Code, add a server with <code>&quot;url&quot;: &quot;https://app.folevi.com/mcp&quot;</code>.
        </p>
        <Table
          label="What connected apps can do"
          head={["Permission", "What it allows"]}
          rows={[
            ["Read notes", "Search, read a note as Markdown, list notes, folders and tags."],
            ["Create and add", "Create a note and add to the end of one. Nothing already there changes."],
            ["Edit, organize and delete", "Change or rewrite a note, rename, move, tag and archive it, make folders, add pictures and files, comment, go back to a version, and move notes to Trash."],
            ["Publish and invite", "Ask to make a public link or share a note with someone. Each one waits until you accept it."],
            ["Read tasks", "List your tasks."],
            ["Write tasks", "Add, complete or change a task."],
          ]}
        />
        <h2 id="review">Review changes first</h2>
        <p>
          Turn on <strong>Ask me before changes are made to existing notes</strong> in Settings → Connected apps. Changes to a note’s text, and notes and folders an app deletes, then wait in <HelpLink slug="sharing-and-permissions" hash="changes">Changes</HelpLink> until you accept or reject them. Publishing and inviting wait there even with this off.
        </p>
        <h2 id="undo">Undo what an app did</h2>
        <ul>
          <li>Folevi saves a version before an app changes a note’s text. Go back to it from the note’s version history.</li>
          <li>Deleted notes stay in Trash for 30 days. Apps can’t delete anything for good.</li>
          <li>A deleted folder can’t be restored. Its notes move to Drafts.</li>
        </ul>
        <h2 id="reconnect">Give an app more access</h2>
        <p>An app you connected before December 2026 can only read notes and add to them. Disconnect it in Settings → Connected apps, connect it again, and choose what it may do.</p>
        <h2 id="encrypted">Encrypted notes</h2>
        <p>With Apps and integrations on, apps can edit and organize encrypted notes. Text changes, names, tags and folders are made the next time one of your devices is online. Files, versions, comments and sharing are only in Folevi itself.</p>
        <h2 id="careful">Choose what you allow</h2>
        <p>An AI app may act on what it reads, and a note can hold text someone else wrote. Give an app only the places and permissions it needs.</p>
        <Fig caption="Settings → Connected apps.">
          <SettingsCard
            path="Settings → Connected apps"
            title="Connected apps"
            rows={[
              { label: "Claude", hint: "Reads, edits and deletes notes · Personal", control: <Btn>Remove</Btn> },
              { label: "Ask me before changes are made to existing notes", control: <Switch on /> },
            ]}
          />
        </Fig>
        <p>Remove an app in Settings → Connected apps and it loses access at once. Using Folevi from another app spends no Folevi credits.</p>
      </>
    ),
  },
  {
    slug: "rest-api",
    section: "connect",
    title: "The Folevi REST API",
    nav: "REST API",
    description: "Read, write and organize Folevi notes and tasks from your own scripts or from Zapier, n8n and Make, with a personal access token. Endpoints, examples, retries and limits.",
    keywords: ["api", "rest", "token", "zapier", "n8n", "make", "automation", "openapi", "developer", "curl"],
    published: "2026-10-14",
    updated: HELP_REWRITE,
    body: () => (
      <>
        <p>
          The API is at <code>https://app.folevi.com/api/v1</code>. The OpenAPI 3.1 description is at <a href="https://app.folevi.com/api/v1/openapi.json">/api/v1/openapi.json</a>.
        </p>
        <h2 id="tokens">Make a token</h2>
        <ol>
          <li>Open Settings → Connected apps and choose <strong>New token</strong>.</li>
          <li>Name it, pick its scopes and places, and when it expires.</li>
          <li>Copy the token. It starts with <code>fvpat_</code> and is shown only once.</li>
        </ol>
        <p>
          Scopes: <code>notes:read</code>, <code>notes:write</code> (create notes and add to them), <code>notes:edit</code> (change, organize and delete), <code>notes:share</code> (ask to publish or invite), <code>tasks:read</code>, <code>tasks:write</code>. A token’s scopes never change, so make a new one to allow more. You can have up to 20 tokens. Revoke one and it stops at once.
        </p>
        <h2 id="connect">Connect an app without a token</h2>
        <p>
          If you build an app for other people, let them press <strong>Allow</strong> in Folevi instead of pasting a token. It’s OAuth 2.1 with PKCE, and your app registers itself. Its addresses are at <a href="https://app.folevi.com/.well-known/oauth-authorization-server">/.well-known/oauth-authorization-server</a>.
        </p>
        <ul>
          <li>
            Send <code>resource=https://app.folevi.com/api/v1</code> when you ask for access. Without it the token won’t work here.
          </li>
          <li>
            Ask for what you need. Besides the scopes above there are two small ones: <code>account:read</code> (the person’s name and the places they picked) and <code>folders:create</code> (make folders, but not see or change any).
          </li>
          <li>
            Add <code>offline_access</code> to get a refresh token. Access tokens last an hour. A refresh token lasts 30 days and is replaced each time you use it.
          </li>
          <li>Redirect addresses are https, or http on localhost.</li>
        </ul>
        <p>People see your app in Settings → Connected apps and can disconnect it there.</p>
        <h2 id="requests">Send requests</h2>
        <p>Put your token in a <code>FOLEVI_TOKEN</code> environment variable, then send requests with it:</p>
        <pre tabIndex={0}>
          <code>{`curl "https://app.folevi.com/api/v1/notes?q=roadmap&limit=5" \\
  -H "Authorization: Bearer $FOLEVI_TOKEN"

curl https://app.folevi.com/api/v1/tasks \\
  -H "Authorization: Bearer $FOLEVI_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"text": "Call the venue", "dueDate": "2026-12-20", "priority": "high"}'`}</code>
        </pre>
        <Table
          label="Endpoints"
          head={["Endpoint", "What it does"]}
          rows={[
            ["GET /me", "Whose token this is: an id and a name."],
            ["GET /places", "Your Personal and the workspaces the token may use."],
            ["GET /notes", "Search with q, or list recent notes. Page with limit and cursor."],
            ["GET /notes/{id}", "One note as Markdown, with its folder, tags and link."],
            ["POST /notes", "Create a note from a title and markdown, or from a templateId."],
            ["GET /templates", "Your templates and Folevi’s built-in ones."],
            ["POST /notes/{id}/append", "Add markdown to the end of a note."],
            ["POST /notes/{id}/edit", "Replace exact text, or replace, insert and delete lines."],
            ["PUT /notes/{id}/content", "Rewrite a whole note. Send the version you read."],
            ["PATCH /notes/{id}", "Change its title, folder, tags, star, archive, icon or cover."],
            ["DELETE /notes/{id}", "Move it to Trash. POST /notes/{id}/restore brings it back."],
            ["GET, POST, PATCH, DELETE /folders", "List, make, change and delete folders and subfolders."],
            ["POST /notes/{id}/files", "Add a picture or file from a public https link."],
            ["POST /notes/{id}/uploads", "Get an address to upload a file to, then finish it."],
            ["GET /notes/{id}/versions", "Earlier versions. Read one, or go back to it."],
            ["GET, POST /notes/{id}/comments", "Read, add and resolve comments."],
            ["POST /notes/{id}/publish", "Ask for a public link. It waits for you in Changes."],
            ["GET /changes/{id}", "What became of a change that had to wait."],
            ["GET /tasks", "Tasks, by place, status and due_before."],
            ["POST /tasks", "Add a task."],
            ["PATCH /tasks/{id}", "Complete a task or change its date, priority or repeat."],
            ["GET, POST, DELETE /webhooks", "List, add and remove the token’s own webhooks."],
          ]}
        />
        <p>The OpenAPI description lists every endpoint and field.</p>
        <h2 id="editing">Edit a note</h2>
        <p>Read the note, then send its <code>version</code> back with the change. If someone changed the note in between, the answer is a 409 and nothing is lost.</p>
        <pre tabIndex={0}>
          <code>{`curl https://app.folevi.com/api/v1/notes/$NOTE_ID/edit \\
  -H "Authorization: Bearer $FOLEVI_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"version": "1042", "edits": [{"action": "replace_text", "find": "Monday", "replace": "Tuesday"}]}'`}</code>
        </pre>
        <h2 id="uploading">Upload a file</h2>
        <ol>
          <li>Send its name and size to <code>POST /notes/{`{id}`}/uploads</code>. The answer has an <code>uploadId</code> and an <code>uploadUrl</code>.</li>
          <li>Send the file’s bytes to <code>uploadUrl</code> with POST. The answer has a <code>storageId</code>.</li>
          <li>Send the <code>storageId</code> to <code>POST /notes/{`{id}`}/uploads/{`{uploadId}`}/finish</code>.</li>
        </ol>
        <h2 id="safety">Retries and limits</h2>
        <ul>
          <li>Send an <code>Idempotency-Key</code> header with writes. A repeat within 24 hours gets the first answer.</li>
          <li>Reads: 300 a minute. Searches: 120 a minute. Writes: 120 a minute and 5,000 a day, per token. Files: 600 an hour.</li>
          <li>Errors look like <code>{`{"error": {"code": "…", "message": "…"}}`}</code>. A 429 comes with <code>Retry-After</code>.</li>
          <li>If you review changes first, a change to a note’s text or a deletion answers <code>202</code> with <code>proposed: true</code>. Publishing and inviting always do.</li>
        </ul>
        <p>To hear about changes as they happen, use <HelpLink slug="webhooks">webhooks</HelpLink>.</p>
      </>
    ),
  },
  {
    slug: "webhooks",
    section: "connect",
    title: "Webhooks",
    nav: "Webhooks",
    description: "Have Folevi call your server when notes, tasks and comments change. Add a webhook, pick events, and check each request’s HMAC signature with your secret.",
    keywords: ["webhook", "events", "signature", "hmac", "zapier", "n8n", "make", "automation", "developer"],
    published: "2026-10-14",
    updated: HELP_REWRITE,
    body: () => (
      <>
        <ol>
          <li>Open Settings → Connected apps and choose <strong>Add webhook</strong>.</li>
          <li>Enter an <code>https://</code> address, and pick the events and places.</li>
          <li>Copy the signing secret. It starts with <code>whsec_</code> and is shown only once.</li>
          <li>Choose <strong>Send test event</strong> to check it.</li>
        </ol>
        <Table
          label="Webhook events"
          head={["Event", "When it’s sent"]}
          rows={[
            ["note.created", "A note is created (about 30 seconds later)."],
            ["note.updated", "A note’s text or title changes. At most once a minute per note."],
            ["note.deleted", "A note is moved to Trash."],
            ["task.created", "A to-do is added."],
            ["task.completed", "A to-do is checked off."],
            ["comment.created", "A comment or reply is written."],
          ]}
        />
        <p>Payloads carry a note’s title and link, never its content. Fetch more with the <HelpLink slug="rest-api">REST API</HelpLink>. You can have up to five webhooks.</p>
        <p>An API token can add its own webhook with <code>POST /webhooks</code>. It sees only the ones it made, and they go when you revoke it.</p>
        <h2 id="verify">Check the signature</h2>
        <p>
          The <code>Folevi-Signature</code> header looks like <code>t=…,v1=…</code>. <code>v1</code> is the HMAC-SHA256, in hex, of <code>t</code>, a period and the raw body, keyed with your secret. Refuse requests older than five minutes.
        </p>
        <pre tabIndex={0}>
          <code>{webhookVerify}</code>
        </pre>
        <h2 id="order">Repeats and order</h2>
        <p>
          An event keeps its <code>id</code> when it’s sent again, so you can skip one you’ve had. Its <code>sequence</code> goes up with every event sent to that webhook. If an event about a note arrives with a lower number than the last one you handled for that note, ignore it.
        </p>
        <h2 id="retries">Retries</h2>
        <p>
          Answer with a 2xx within 10 seconds. Failures are retried after 1 minute, 10 minutes, 1 hour, 6 hours and 16 hours. After three events in a row fail every attempt, Folevi turns the webhook off and tells you.
        </p>
      </>
    ),
  },
  {
    slug: "web-clipper",
    section: "connect",
    title: "Clip web pages with Folevi Web Clipper",
    nav: "Web clipper",
    description: "Save the article you are reading, or just the part you selected, as a clean note in your Folevi Inbox, from Chrome or Microsoft Edge with Folevi Web Clipper.",
    keywords: ["web clipper", "chrome", "edge", "extension", "save article", "bookmark", "read later"],
    published: "2026-10-14",
    updated: HELP_REWRITE,
    body: () => (
      <>
        <p>The clipper isn’t in the Chrome Web Store or Edge Add-ons yet. This page will link to it once it is.</p>
        <ol>
          <li>Click the Folevi button in the browser toolbar and choose <strong>Sign in to Folevi</strong>.</li>
          <li>Pick where clips may go, then choose Allow.</li>
          <li>On a page, open the clipper and choose <strong>Clip article</strong>, or select text first for <strong>Clip selection</strong>.</li>
        </ol>
        <Fig caption="The right-click menu on a page.">
          <MenuMock items={[{ label: "Back" }, { label: "Reload" }, "-", { label: "Clip to Folevi", on: true }]} />
        </Fig>
        <p>
          Each clip becomes a note under your Inbox, with a link back to the page. The clipper can only add notes: it can’t read or change what you wrote. Disconnect it in Settings → Connected apps.
        </p>
      </>
    ),
  },
  {
    slug: "email-to-folevi",
    section: "connect",
    title: "Email notes to Folevi",
    nav: "Email to Folevi",
    description: "Send or forward email to your private Folevi address and it becomes a note in your Inbox. Only mail from your own addresses is saved. Change it any time.",
    keywords: ["email", "forward", "inbox", "mail to note", "address"],
    published: "2026-10-14",
    updated: HELP_REWRITE,
    body: () => (
      <>
        <ol>
          <li>Open Settings → Import & export.</li>
          <li>Under Email to Folevi, choose <strong>Create my address</strong>.</li>
          <li>Under <strong>Notes go to</strong>, pick your Personal or a workspace.</li>
          <li>Send or forward an email to the address.</li>
        </ol>
        <p>
          The subject becomes the title, and the text becomes the note. Attachments aren’t imported yet; their names are listed at the end. Each address saves up to 50 emails a day.
        </p>
        <h2 id="who-can-send">Who can send</h2>
        <p>
          Only mail from your account’s address, and up to five more of yours, is saved. It must pass DMARC, as mail from Gmail, Outlook and iCloud does. Other mail is ignored.
        </p>
        <h2 id="new-address">Change or turn off the address</h2>
        <p>
          <strong>Get a new address</strong> stops the old one at once. <strong>Turn off</strong> ends it. Saved notes stay.
        </p>
      </>
    ),
  },

  /* Troubleshooting ----------------------------------------------------------------------------------------------------- */
  {
    slug: "sync-problems",
    section: "trouble",
    title: "Fix sync problems",
    nav: "Sync problems",
    description: "What to do when Folevi notes don’t sync: a library in iCloud Drive, Dropbox or Google Drive that can’t be reached, or Folevi Cloud edits that are Not saved.",
    keywords: ["not syncing", "sync stuck", "offline", "not saved", "conflict", "icloud not working", "dropbox", "reconnect", "missing notes", "troubleshoot"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    faq: [
      { q: "Why are my Folevi notes not syncing between devices?", a: "For a free library, open Settings → Library and check Status. Folevi may not be able to reach the place, or a file may still be downloading. For an account, check the sync status at the top of a note." },
    ],
    body: () => (
      <>
        <h2 id="library">A free library</h2>
        <ol>
          <li>Open Settings → Library and read <strong>Status</strong>.</li>
          <li>If it says Folevi can’t reach the library, check the device is online and signed in to the cloud. Your edits are kept on the device meanwhile.</li>
          <li>For Dropbox or Google Drive, choose <strong>Reconnect</strong> if it asks.</li>
          <li>Choose <strong>Sync now</strong>.</li>
        </ol>
        <Fig caption="Settings → Library when the library can’t be reached.">
          <LibraryCard place="dropbox" value="Dropbox" status="Can’t reach it" />
        </Fig>
        <ul>
          <li><strong>Locked</strong> means the library has a passphrase: enter it to sync.</li>
          <li>Library health lists files that are still downloading or waiting for another device. Leave that device online for a while.</li>
          <li>For iCloud Drive on a Mac, turn it on in System Settings, under your name, then iCloud.</li>
        </ul>
        <h2 id="cloud">Folevi Cloud</h2>
        <Fig caption="The status at the top of a note.">
          <StatusPill status="Offline" detail="3 changes waiting" />
          <StatusPill status="Error" detail="Not saved" />
        </Fig>
        <ul>
          <li><strong>Offline</strong>: your changes wait on the device and go up in order when you reconnect.</li>
          <li><strong>Not saved</strong>: open the status and choose <strong>Retry</strong>, or <strong>Discard</strong> if you no longer have access.</li>
          <li><strong>Conflict</strong>: choose <strong>Keep mine</strong>, <strong>Keep theirs</strong> or <strong>Keep both</strong>.</li>
        </ul>
        <p>
          If it still doesn’t sync, write to support with the status text. See also <HelpLink slug="sync-and-offline">Sync and offline</HelpLink>.
        </p>
      </>
    ),
  },
  {
    slug: "sign-in-problems",
    section: "trouble",
    title: "Can’t sign in to Folevi",
    nav: "Sign-in problems",
    description: "Reset a forgotten Folevi password, sign in with a backup code when you lose your authenticator, fix passkeys in the apps, and connect to your own server again.",
    keywords: ["forgot password", "reset password", "can't log in", "login", "backup code", "lost phone", "authenticator", "2fa", "locked out", "passkey"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    faq: [
      { q: "I lost the phone with my authenticator app. How do I sign in?", a: "On the code step, choose Use a backup code instead and enter one of the backup codes you saved when you set up two-step verification." },
    ],
    body: () => (
      <>
        <h2 id="password">Forgot your password</h2>
        <ol>
          <li>On the sign-in page, choose <strong>Forgot your password?</strong>.</li>
          <li>Enter your account’s email. Folevi sends a link to choose a new password.</li>
          <li>If the link has expired, choose <strong>Request a new reset link</strong>.</li>
        </ol>
        <h2 id="code">Lost your authenticator</h2>
        <p>
          On the code step, choose <strong>Use a backup code instead</strong> and enter one of your backup codes. Then set up a new authenticator in Settings → Security with <strong>Move to a new authenticator app</strong>.
        </p>
        <Fig caption="The second sign-in step.">
          <div className="help-panel w-[280px] p-4 mk-ui-13">
            <p className="text-center font-semibold text-(--color-heading)">Two-step verification</p>
            <p className="mt-1 text-center mk-ui-12 text-muted">Enter the 6-digit code from your authenticator app.</p>
            <div className="help-field mt-3 justify-center tracking-[0.3em]">•••  •••</div>
            <p className="mt-3 text-center mk-ui-12 font-medium text-(--color-heading) underline">Use a backup code instead</p>
          </div>
        </Fig>
        <h2 id="apps">In the apps</h2>
        <ul>
          <li>The Mac, iPhone and iPad apps can’t add a passkey yet. Add one in a browser.</li>
          <li>If your own server says it needs a newer version of Folevi, update the app first.</li>
          <li>A free library needs no sign-in. If it asks for a passphrase, see <HelpLink slug="move-a-library" hash="passphrase">library passphrases</HelpLink>.</li>
        </ul>
        <p>
          If you still can’t sign in, <Link href="/support">contact support</Link> from the email on your account.
        </p>
      </>
    ),
  },
];
