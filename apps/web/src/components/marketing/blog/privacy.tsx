import Link from "next/link";
import { BLOG_AUTHOR, Table, type BlogPost } from "./shared";
import { CrashReportsCard, PrivacyLevelsCard, Shot, thumb } from "./pictures";
import { VaultPicture } from "../features/NewPictures";
import { HealthMock } from "../help/figures";

/*
 * Privacy posts. Facts: docs/VAULT_PLAN.md and components/vault/* (Health.tsx, ImportExport.tsx, the breach check
 * through Pwned Passwords' range API, lib/vault/breach.ts), components/e2ee/hooks.ts (DEFAULT_SWITCHES,
 * FULL_SWITCHES), app/(marketing)/security/page.tsx, and for crash reports lib/diagnostics/* (client.ts,
 * dataCollection.ts, scrub.ts, consent.ts) and CHANGELOG.md 1.9.91. The Vault and account end-to-end encryption are
 * behind the `vault` and `e2ee` flags (convex/lib/flags.ts); these posts describe them as they work when on.
 */

export const PRIVACY_POSTS: BlogPost[] = [
  {
    slug: "what-folevi-crash-reports-collect",
    keyword: "app crash reports privacy",
    title: "What Folevi’s crash reports collect (and never do)",
    description: "Folevi sends crash reports from the web, Mac, iPhone and iPad. They never include note text, titles, file names or searches, and you can turn them off.",
    excerpt: "Since 1.9.91, Folevi reports crashes so we can fix them. Here is exactly what a report holds, what is stripped first, and the switch that stops it.",
    published: "2026-12-01",
    updated: "2026-12-01",
    author: BLOG_AUTHOR,
    tags: ["Privacy", "Releases"],
    related: ["folevi-1-9-releases", "end-to-end-encrypted-notes"],
    thumbnail: thumb("art-01", 560, () => <CrashReportsCard />),
    body: () => (
      <>
        <p>
          Since version 1.9.91, Folevi sends a report when something breaks in the web app or the Mac, iPhone and iPad apps. A report says what broke and where. It never includes your notes, titles, file names or searches, and you can turn reports off on each device.
        </p>

        <h2 id="what">What a report contains</h2>
        <ul>
          <li>The error and its stack trace: which part of Folevi failed.</li>
          <li>The Folevi version, the system version and, on the web, the browser.</li>
          <li>How long some steps took, from one session in ten, so we can find slow screens.</li>
          <li>The address of the screen, with anything after a <code>?</code> or <code>#</code> removed.</li>
        </ul>

        <h2 id="never">What a report never contains</h2>
        <p>Folevi strips these out on your device, before anything is sent:</p>
        <ul>
          <li>Note text, titles, file names and search terms.</li>
          <li>Your name, email address and cookies.</li>
          <li>Request bodies, and every header except the browser’s user agent.</li>
          <li>Console messages and keystrokes, and the labels of things you click.</li>
          <li>What you send to Foli AI or get back from it.</li>
        </ul>
        <p>There are no screen recordings or session replays.</p>

        <h2 id="where">Where reports go</h2>
        <p>
          Reports are handled by Sentry, which is listed with our other providers on the <Link href="/security">Security</Link> page. On the web, the browser sends them to folevi.com first, which passes them on, so the page never loads anything from another domain.
        </p>
        <p>A self-hosted <Link href="/server">Folevi Server</Link> doesn’t send reports to us.</p>

        <h2 id="off">Turning them off</h2>
        <Table
          label="Where the crash report switch is"
          head={["App", "Setting"]}
          rows={[
            ["Web", "Settings → Privacy → Send crash reports"],
            ["Mac, iPhone and iPad", "Settings → About → Send crash reports"],
          ]}
        />
        <Shot art="art-01" motion="settings" label="Settings, Privacy: the Send crash reports switch, turned off.">
          <CrashReportsCard />
        </Shot>
        <p>
          The switch is per device, and reports are on to start. On the web, turning it off stops reports straight away, with no reload.
        </p>

        <h2 id="why">Why we added them</h2>
        <p>
          A report shows which version and which screen failed, so we can fix a crash without waiting for someone to write in. The full list of what Folevi stores is on the <Link href="/privacy">Privacy</Link> page.
        </p>
      </>
    ),
  },
  {
    slug: "password-manager-in-your-notes-app",
    keyword: "password manager in notes app",
    title: "A password manager inside your notes: the Vault",
    description: "Folevi’s Vault keeps passwords, 2FA codes, API keys and private files end-to-end encrypted next to your notes, with breach checks and imports from 1Password.",
    excerpt: "The Vault sits in Folevi’s sidebar. It holds passwords, 2FA codes, API keys and sensitive files, encrypted on your device with a passcode only you know.",
    published: "2026-11-20",
    updated: "2026-11-20",
    author: BLOG_AUTHOR,
    tags: ["Privacy", "Vault"],
    related: ["end-to-end-encrypted-notes", "what-folevi-crash-reports-collect"],
    thumbnail: thumb("art-01", 600, () => <VaultPicture />),
    body: () => (
      <>
        <p>
          Folevi has a password manager built in, called the Vault. It keeps passwords, 2FA codes, API keys and private files in your sidebar, end-to-end encrypted, so Folevi can’t read them.
        </p>

        <h2 id="holds">What it holds</h2>
        <ul>
          <li>Logins, with a password generator and one-time 2FA codes.</li>
          <li>API keys, SSH keys, Wi-Fi passwords, software licences, cards, bank details and identities.</li>
          <li>Files and notes, such as a passport scan or a recovery sheet.</li>
        </ul>
        <Shot art="art-01" motion="list">
          <VaultPicture />
        </Shot>
        <p>Your Personal has a Vault, and each workspace has a team Vault.</p>

        <h2 id="lock">How it’s locked</h2>
        <p>
          The first time you open the Vault, you choose a passcode and save a recovery key. Items are encrypted on your device before they’re sent. Five wrong passcodes in a row lock the Vault for 15 minutes.
        </p>
        <p>Keep the recovery key somewhere safe. It’s how you get back in if you forget the passcode.</p>

        <h2 id="health">Health</h2>
        <p>
          Health lists passwords that are weak, reused or found in a data breach, and API keys or licences close to their expiry. The breach check uses Have I Been Pwned’s Pwned Passwords: only the first five characters of a hash of the password leave your device, and the match is made locally.
        </p>
        <Shot art="art-01" motion="rise" label="Vault Health, with a few things to fix.">
          <HealthMock />
        </Shot>

        <h2 id="import">Importing from another password manager</h2>
        <p>
          Import a CSV from 1Password, Bitwarden, LastPass, Chrome, Safari or Firefox. Every item is encrypted on your device before it’s saved. You can export an encrypted backup with its own passphrase, or a readable CSV after a warning.
        </p>

        <h2 id="share">Sharing safely</h2>
        <p>
          In a team Vault, people have roles, and custodians can help a member who lost their passcode. You can share a single item, or send a one-time secret link that stops working after it’s opened. An activity log records unlocks, reveals, copies and exports.
        </p>

        <h2 id="why">Why keep passwords next to notes</h2>
        <p>
          A project often needs both: the notes about a server and the key to it, the onboarding doc and the Wi-Fi password. In Folevi you can move a note into the Vault from its menu when it turns out to hold something sensitive.
        </p>
        <p>
          The Vault needs a Folevi account and is on every plan, Free included (see <Link href="/pricing">pricing</Link>). Read more about <Link href="/blog/end-to-end-encrypted-notes">end-to-end encrypted notes</Link>, or the <Link href="/features/security-and-privacy">security and privacy</Link> overview.
        </p>
      </>
    ),
  },
  {
    slug: "end-to-end-encrypted-notes",
    keyword: "end-to-end encrypted notes app",
    title: "End-to-end encrypted notes: how Folevi does it",
    description: "Turn on end-to-end encryption in Folevi and your notes are encrypted on your devices before they sync. Pick which features may still read them, on every plan.",
    excerpt: "End-to-end encryption is a setting in Folevi, on every plan. You choose how strict it is, from a few helpful features to fully encrypted.",
    published: "2026-11-19",
    updated: "2026-11-19",
    author: BLOG_AUTHOR,
    tags: ["Privacy", "Security"],
    related: ["password-manager-in-your-notes-app", "self-host-notes-on-linux"],
    thumbnail: thumb("art-01", 560, () => <PrivacyLevelsCard />),
    body: () => (
      <>
        <p>
          Folevi can encrypt your notes end to end. Turn it on in Settings → Privacy, on any plan, and your notes are encrypted on your devices before they’re sent, so Folevi’s servers store text they can’t read.
        </p>

        <h2 id="levels">Two levels</h2>
        <p>
          Some features need to read a note to work: search across all your notes, Foli AI, email to Folevi, the web clipper. Folevi lets you decide how much of that to keep.
        </p>
        <Shot art="art-01" motion="settings" label="Settings, Privacy: Standard, Encrypted with the features you pick, and Fully encrypted, which is chosen.">
          <PrivacyLevelsCard />
        </Shot>
        <Table
          label="End-to-end encryption levels"
          head={["Level", "What it means"]}
          rows={[
            ["Encrypted, with the features you pick", "Everything is encrypted, and you switch on the features that may still read a note when you use them. Foli AI asks each time, to start."],
            ["Fully encrypted", "Every one of those features is off and stays off. Only your devices can read your notes."],
          ]}
        />
        <p>The features you can allow are Foli AI, background AI, search across everything, connected apps, email to Folevi, the web clipper and notification previews.</p>

        <h2 id="always">Always fully encrypted</h2>
        <p>
          You can mark a single folder or note as Always fully encrypted, whatever the level of the rest. A journal or a client folder can stay sealed while the rest of your notes keep Foli AI.
        </p>

        <h2 id="share">Sharing an encrypted note</h2>
        <p>
          A public link to an encrypted note is encrypted too: the key travels in the link itself, so the server can’t read the page. Copy the whole link when it’s made, because Folevi can’t show it again.
        </p>

        <h2 id="other">Other ways to keep notes private</h2>
        <ul>
          <li>In the Mac, iPhone and iPad apps with no account, your notes never reach Folevi at all. A passphrase encrypts the copy in iCloud Drive, Dropbox or Google Drive (<Link href="/blog/sync-notes-with-icloud-drive">how that works</Link>).</li>
          <li>On your own <Link href="/server">Folevi Server</Link>, the notes stay on your hardware.</li>
          <li>For passwords and secrets, the <Link href="/blog/password-manager-in-your-notes-app">Vault</Link> is end-to-end encrypted with its own passcode.</li>
        </ul>
        <p>
          The <Link href="/security">Security</Link> page covers encryption in transit and at rest, sign-in and who can see what. The Help Center article on <Link href="/help-center/account-security">account security</Link> covers passkeys and two-step verification.
        </p>
      </>
    ),
  },
];
