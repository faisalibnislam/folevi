import Link from "next/link";
import { CREDIT_PACKS, MONTHLY_CREDITS, PACK_VALID_MONTHS, TIER_NAMES, TRIAL_CREDITS, TRIAL_DAYS, formatPrice } from "@/lib/plans";
import { SECURITY_EMAIL } from "../../site";
import { AgentMock, Btn, Fig, HealthMock, SettingsCard, ShareMock, Switch, VaultMock } from "../figures";
import { HelpLink, Table } from "../prose";
import { HELP_REWRITE, type DocArticle } from "../types";

/*
 * Sharing and publishing (doc/ShareDialog.tsx, lib/publishThemes.ts), Vault and security (components/vault,
 * lib/e2ee/copy.ts, settings/SecuritySection.tsx, PrivacySection.tsx, AppLock), Foli AI (settings/AccountSection.tsx,
 * OwnKeyCard.tsx, LocalAiSection.tsx, AiUsage.tsx, ai/chat/AgentRunCard.tsx).
 */

export const peopleArticles: DocArticle[] = [
  {
    slug: "sharing-and-permissions",
    section: "sharing",
    title: "Share a note and work on it together",
    nav: "Share and work together",
    description: "Share a Folevi note with people who can view, comment or edit, restrict who can open it, see who is in the note with you, and review changes others made.",
    keywords: ["share", "invite", "permissions", "collaborate", "comments", "guest", "presence", "changes", "restrict"],
    legacyAnchor: "sharing",
    published: "2026-09-25",
    updated: HELP_REWRITE,
    body: () => (
      <>
        <ol>
          <li>Open the note and choose <strong>Share</strong>.</li>
          <li>Type an email address and pick <strong>Can view</strong>, <strong>Can comment</strong> or <strong>Can edit</strong>.</li>
          <li>Choose <strong>Share</strong>. They get an email and find the note under Shared.</li>
        </ol>
        <Fig caption="The Share dialog, with the public link off.">
          <ShareMock publicLink={false} />
        </Fig>
        <p>
          Notes in your Personal are private to you. Notes in a workspace are open to its members unless you restrict them. People outside a workspace join the note as guests, who aren’t billed.
        </p>
        <h2 id="together">Working together</h2>
        <p>
          When someone else has the note open, their picture shows at the top and their caret appears in their color. Edits reach each other within a moment. Add <Link href="/features/comments">comments</Link> from a selection.
        </p>
        <h2 id="changes">Changes</h2>
        <p>
          <strong>Changes</strong> in the sidebar lists notes changed since you last looked, by people, by Foli AI or by a connected app. Open one to see the lines, mark it as seen, or undo the change.
        </p>
      </>
    ),
  },
  {
    slug: "publish-to-the-web",
    section: "sharing",
    title: "Publish a note to the web",
    nav: "Publish to the web",
    description: "Publish a Folevi note as a public web page in one of four looks, with an optional password, an expiry date, a view count and a choice about search engines.",
    keywords: ["publish", "public link", "website", "blog", "password", "expire", "seo", "search engines", "theme", "article", "docs"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    faq: [
      { q: "Can I password-protect a published Folevi page?", a: "Yes. In Link settings, set a password of at least 5 characters. You can also set an expiry date and revoke the link at any time." },
      { q: "Do search engines find published pages?", a: "Only if you turn on Let search engines find it for that link. It is off unless you choose it." },
    ],
    body: () => (
      <>
        <ol>
          <li>Open the note and choose <strong>Share</strong>.</li>
          <li>Turn on <strong>Public link</strong>.</li>
          <li>Open <strong>Link settings</strong> to set <strong>Expires</strong>, a <strong>Password</strong> of at least 5 characters, the <strong>Look</strong>, and <strong>Let search engines find it</strong>.</li>
          <li>Choose <strong>Copy</strong> and send the link.</li>
        </ol>
        <Fig caption="A public link with an expiry, a password and the Article look.">
          <ShareMock />
        </Fig>
        <Table
          label="Looks"
          head={["Look", "What it does"]}
          rows={[
            ["Note", "The note’s own style."],
            ["Article", "Serif and narrow, for reading."],
            ["Docs", "Wide, with contents beside it."],
            ["Minimal", "Plain paper, no cover."],
          ]}
        />
        <p>
          The line under the link shows its view count. <strong>Revoke</strong> stops the link at once. Readers can present the page with <strong>Present</strong>.
        </p>
        <p>
          An <HelpLink slug="end-to-end-encryption">end-to-end encrypted</HelpLink> note can only be published as a readable copy, which Folevi asks you to confirm.
        </p>
      </>
    ),
  },

  /* Vault and security ----------------------------------------------------------------------------------------------- */
  {
    slug: "vault",
    section: "security",
    title: "The Vault: passwords, keys and private files",
    nav: "The Vault",
    description: "Keep passwords, API keys, cards and private files in Folevi’s end-to-end encrypted Vault. Set a passcode, check password health and import from 1Password.",
    keywords: ["vault", "password manager", "passwords", "1password", "bitwarden", "lastpass", "api key", "breach", "pwned", "encrypted files", "passcode"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    faq: [
      { q: "Can Folevi read what is in my Vault?", a: "No. Items are encrypted on your device before they are sent, and Folevi never receives your passcode. Its servers keep a locked copy of the Vault’s key that only the right passcode opens, with a limit on wrong tries." },
      { q: "Which password managers can I import from?", a: "A CSV from 1Password, Bitwarden, LastPass, Chrome, Safari or Firefox, or a Folevi Vault backup. Import is on the web for now." },
    ],
    body: () => (
      <>
        <ol>
          <li>Choose <strong>Vault</strong> in the sidebar, then <strong>Set up the Vault</strong>.</li>
          <li>Choose a passcode: a PIN of 6, 8 or 12 digits.</li>
          <li>Save the Vault recovery key somewhere safe, away from this device.</li>
        </ol>
        <h2 id="open">Open it</h2>
        <p>
          Type your passcode. The Vault opens on the last digit, on any device where you’re signed in. On an iPhone, iPad or Mac with Face ID or Touch ID, Folevi asks once whether to use that next time. You can change it in Vault Settings.
        </p>
        <p>
          Five wrong passcodes in a row lock the Vault for 15 minutes. A 12 digit passcode is much harder to guess than a 6 digit one. If you forget it, choose <strong>Forgot your passcode?</strong> and use your Vault recovery key.
        </p>
        <Fig caption="The Vault, with its sections and a few items.">
          <VaultMock />
        </Fig>
        <h2 id="items">Add items</h2>
        <p>
          In <strong>Passwords & Credentials</strong>, add a Login, API key, Card, Bank account, Secure note, SSH key, Wi-Fi or Software licence. <strong>Generate</strong> makes a random password and <strong>Memorable</strong> a passphrase. In <strong>Files & Notes</strong>, upload files or write notes.
        </p>
        <h2 id="health">Health</h2>
        <p>
          <strong>Health</strong> flags passwords that are weak, used more than once, expiring, or found in a data breach. The breach check sends only the first 5 characters of a hash of the password.
        </p>
        <Fig caption="Health, with a few things to fix.">
          <HealthMock />
        </Fig>
        <h2 id="import">Import and back up</h2>
        <p>
          On the web, in Vault Settings, choose <strong>Import…</strong> for a CSV from 1Password, Bitwarden, LastPass, Chrome, Safari or Firefox. <strong>Encrypted backup</strong> saves the whole Vault in one encrypted file.
        </p>
        <h2 id="share">Share and lock</h2>
        <ul>
          <li>Share an item with a person (<strong>Can view</strong> or <strong>Can edit</strong>), or make a <strong>One-time link</strong> that works a set number of times and expires.</li>
          <li>The Vault locks itself after 5 idle minutes. Change it in <strong>Lock after</strong>, or choose <strong>Lock now</strong>.</li>
          <li>A workspace can have a team Vault, with custodians and an <strong>Activity</strong> log.</li>
        </ul>
      </>
    ),
  },
  {
    slug: "end-to-end-encryption",
    section: "security",
    title: "Turn on end-to-end encryption for your notes",
    nav: "End-to-end encryption",
    description: "Encrypt your Folevi notes end to end so Folevi’s servers can’t read them. Choose how much to encrypt, set two ways to unlock, and see what needs to read notes.",
    keywords: ["e2ee", "encryption", "encrypted", "privacy", "recovery key", "zero knowledge", "private"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    faq: [
      { q: "What happens if I lose every way to unlock my encrypted notes?", a: "Nobody can read them again, not even Folevi. That is why setup asks for at least two ways to unlock, such as a recovery key and a passkey." },
    ],
    body: () => (
      <>
        <ol>
          <li>Open Settings → Privacy and choose <strong>Turn on encryption</strong>.</li>
          <li>Pick at least two ways to unlock: Recovery key, Passkey, Encryption passphrase or Another device.</li>
          <li>Save the recovery key, then type the two groups Folevi asks for to check it.</li>
          <li>Choose <strong>Turn on encryption</strong>.</li>
        </ol>
        <Fig caption="Settings → Privacy: how much of your Personal Folevi can read.">
          <SettingsCard
            path="Settings → Privacy"
            title="How private your notes are"
            rows={[
              { label: "Standard", control: <span className="size-3 rounded-container border border-(--color-line-strong)" /> },
              { label: "Encrypted, with the features you pick", control: <span className="size-3 rounded-container bg-(--color-heading)" /> },
              { label: "Fully encrypted", control: <span className="size-3 rounded-container border border-(--color-line-strong)" /> },
            ]}
          />
        </Fig>
        <h2 id="features">Features that need to read notes</h2>
        <p>
          With <strong>Encrypted, with the features you pick</strong>, you choose which of these stay on: Foli AI, search everywhere, apps and integrations, email to note, the web clipper and notification previews. <strong>Fully encrypted</strong> turns them all off, and search runs on your devices.
        </p>
        <p>
          To encrypt one folder or note only, choose <strong>Always fully encrypted</strong> from its menu. Workspace owners and admins turn it on for a workspace with <strong>Encrypt this workspace</strong>.
        </p>
        <h2 id="links">Encrypted share links</h2>
        <p>The key is in the link itself, after the #. Copy the whole link when it’s shown: Folevi can’t show it again.</p>
      </>
    ),
  },
  {
    slug: "account-security",
    section: "security",
    title: "Passkeys and two-step verification",
    nav: "Passkeys and 2FA",
    description: "Protect your Folevi account with a passkey or two-step verification, keep your backup codes safe, and delete your account if you must, in Settings → Security.",
    keywords: ["passkey", "2fa", "two-factor", "two-step", "authenticator", "totp", "backup codes", "password", "delete account", "security"],
    legacyAnchor: "account-security",
    published: "2026-09-25",
    updated: HELP_REWRITE,
    body: () => (
      <>
        <h2 id="passkey">Add a passkey</h2>
        <ol>
          <li>Open Settings → Security in a browser.</li>
          <li>Under <strong>Passkeys</strong>, choose <strong>Add a passkey</strong> and follow your device.</li>
        </ol>
        <p>A passkey signs you in with your fingerprint, face or screen lock. It only works on Folevi, so it can’t be phished. The Mac, iPhone and iPad apps can’t add one yet.</p>
        <h2 id="two-step">Turn on two-step verification</h2>
        <ol>
          <li>In Settings → Security, choose <strong>Turn on two-step verification</strong>.</li>
          <li>Scan the code with your authenticator app and type the 6-digit code.</li>
          <li>Save the 10 backup codes. Each works once.</li>
        </ol>
        <Fig caption="Settings → Security.">
          <SettingsCard
            path="Settings → Security"
            title="Two-step verification"
            description="Optional. Signing in on a new device needs a code from your authenticator app as well as your password."
            rows={[
              { label: "Authenticator app", control: <Btn primary>Turn on two-step verification</Btn> },
              { label: "Passkeys", hint: "Sign in with your fingerprint, face or screen lock.", control: <Btn>Add a passkey</Btn> },
            ]}
          />
        </Fig>
        <h2 id="more">Passwords and deleting your account</h2>
        <ul>
          <li>Passwords need at least 10 characters. Folevi refuses passwords found in known data breaches.</li>
          <li>You can delete your account at any time. After a 7-day grace period, it is deleted for good.</li>
        </ul>
        <p>
          More on the <Link href="/security">Security</Link> page. To report a vulnerability, email <a href={`mailto:${SECURITY_EMAIL}`}>{SECURITY_EMAIL}</a>.
        </p>
      </>
    ),
  },
  {
    slug: "app-lock",
    section: "security",
    title: "Lock Folevi with Face ID or Touch ID",
    nav: "App lock",
    description: "Make Folevi ask for Face ID, Touch ID or your passcode when it opens on iPhone, iPad and Mac, and hide your notes in the app switcher until you unlock it.",
    keywords: ["face id", "touch id", "optic id", "lock", "passcode", "privacy", "app switcher"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    body: () => (
      <>
        <h2 id="iphone">On iPhone and iPad</h2>
        <ol>
          <li>Open Settings → App lock in Folevi.</li>
          <li>Turn on <strong>Lock with Face ID</strong> (or Touch ID, or passcode).</li>
          <li>Pick when to <strong>Ask again</strong>: from Immediately to After 15 minutes.</li>
        </ol>
        <Fig caption="App lock on iPhone.">
          <SettingsCard
            path="Settings → App lock"
            title="Lock"
            description="Folevi asks for Face ID when it opens, and hides your notes in the app switcher."
            rows={[
              { label: "Lock with Face ID", control: <Switch on /> },
              { label: "Ask again", control: <span className="text-muted">After 1 minute</span> },
            ]}
          />
        </Fig>
        <h2 id="mac">On the Mac</h2>
        <p>
          With a library on your devices, open Settings → Library and turn on <strong>Lock Folevi with Touch ID</strong>. With an account, <strong>Ask for Touch ID to unlock encrypted notes</strong> protects <HelpLink slug="end-to-end-encryption">encrypted notes</HelpLink>.
        </p>
        <p>App lock is kept on each device and doesn’t sync.</p>
      </>
    ),
  },
  {
    slug: "crash-reports",
    section: "security",
    title: "Crash reports and how to turn them off",
    nav: "Crash reports",
    description: "What Folevi’s crash reports contain (never your notes, titles, file names or searches) and how to turn off Send crash reports on the web, Mac, iPhone and iPad.",
    keywords: ["crash", "sentry", "diagnostics", "telemetry", "privacy", "turn off", "opt out"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    faq: [
      { q: "Do Folevi crash reports include my notes?", a: "No. A crash report says what broke and where. It never includes your notes, their titles, file names or what you search for." },
    ],
    body: () => (
      <>
        <p>When something breaks, Folevi can send what broke and where, so it can be fixed. Reports never include your notes, their titles, file names or what you search for. Crash reports are on until you turn them off.</p>
        <ol>
          <li>On the web, open Settings → Privacy. In the Mac, iPhone and iPad apps, open Settings → About.</li>
          <li>Under <strong>Crash reports</strong>, turn off <strong>Send crash reports</strong>.</li>
        </ol>
        <Fig caption="The Crash reports switch.">
          <SettingsCard
            title="Crash reports"
            rows={[{ label: "Send crash reports", hint: "Helps us find and fix bugs. Never includes your notes.", control: <Switch /> }]}
          />
        </Fig>
        <p>The switch is per device, so turn it off on each one. See the <Link href="/privacy">Privacy policy</Link>.</p>
      </>
    ),
  },

  /* Foli AI ---------------------------------------------------------------------------------------------------------- */
  {
    slug: "ai-assistant",
    section: "ai",
    title: "Use Foli AI and AI credits",
    nav: "Use Foli AI",
    description: "Ask Foli AI about your notes with ⌘J, edit a selection, approve the changes it proposes, and see how AI credits work on each plan. Turn it off any time.",
    keywords: ["ai", "foli", "assistant", "chat", "ask", "credits", "summarize", "rewrite", "research", "flashcards", "turn off", "agent"],
    published: "2026-09-30",
    updated: HELP_REWRITE,
    faq: [
      { q: "How do I turn off Foli AI?", a: "Turn off the Foli AI switch in Settings → Foli AI. Owners and admins can turn it off for a whole workspace in the workspace's Privacy settings." },
      { q: "What is an AI credit?", a: "A credit is one cent of what the AI costs to run. A short rewrite is usually 1 credit; a question or a new flowchart usually 3 to 5." },
    ],
    body: () => (
      <>
        <ol>
          <li>Press <code>⌘J</code> outside a note to ask about your notes. Answers link to the notes they used.</li>
          <li>Select text and press <code>⌘J</code> to rewrite, shorten, translate or summarize it.</li>
          <li>When Foli AI proposes changes to notes, read them and choose <strong>Approve all</strong> or <strong>Discard</strong>.</li>
        </ol>
        <Fig caption="Nothing changes until you approve.">
          <AgentMock />
        </Fig>
        <p>
          In the composer, switch from <strong>Chat</strong> to <strong>Research</strong> for an answer with web sources. Foli AI can also make flashcards and quizzes from a note.
        </p>
        <h2 id="credits">AI credits</h2>
        <Table
          label="AI credits by plan"
          head={["Plan", "Credits"]}
          rows={[
            [TIER_NAMES.free, `${MONTHLY_CREDITS.free} a month`],
            [TIER_NAMES.core, "None included. Buy a pack to use Foli AI."],
            [TIER_NAMES.pro, `${MONTHLY_CREDITS.pro} a month`],
            [TIER_NAMES.pro_ai, `${MONTHLY_CREDITS.pro_ai} a month`],
            ["Trial", `${TRIAL_CREDITS} credits for ${TRIAL_DAYS} days`],
          ]}
        />
        <p>
          A short rewrite is usually 1 credit; a question usually 3 to 5. Packs of {CREDIT_PACKS.credits_500.credits} ({formatPrice(CREDIT_PACKS.credits_500.priceCents)}) or {CREDIT_PACKS.credits_1000.credits.toLocaleString("en-US")} ({formatPrice(CREDIT_PACKS.credits_1000.priceCents)}) last {PACK_VALID_MONTHS} months. See what’s left in the <strong>Usage</strong> card in Settings → Foli AI. <HelpLink slug="foli-ai-own-key">Your own key</HelpLink> uses no credits.
        </p>
        <h2 id="off">Turn it off</h2>
        <p>
          Turn off the <strong>Foli AI</strong> switch in Settings → Foli AI. The app hides Foli AI and sends none of your notes to it. Owners and admins can turn it off for a workspace in the workspace’s Privacy settings. Read the <Link href="/ai-policy">AI policy</Link>.
        </p>
      </>
    ),
  },
  {
    slug: "foli-ai-own-key",
    section: "ai",
    title: "Use your own AI key or Apple Intelligence",
    nav: "Your own key and on-device",
    description: "Run Foli AI with your own Anthropic, OpenAI or Google Gemini key, or with Apple Intelligence on Mac, iPhone and iPad. Neither way uses your Folevi AI credits.",
    keywords: ["api key", "byok", "openai", "anthropic", "claude", "gemini", "google", "apple intelligence", "on-device", "local ai", "private ai"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    body: () => (
      <>
        <h2 id="own-key">Add your own key</h2>
        <ol>
          <li>Open Settings → Foli AI.</li>
          <li>In <strong>Your own AI key</strong>, turn on <strong>Use my own key</strong>.</li>
          <li>Pick the <strong>Provider</strong> (Anthropic, OpenAI or Google Gemini) and paste your key.</li>
          <li>Choose <strong>Test key</strong>, then <strong>Save</strong>.</li>
        </ol>
        <Fig caption="Settings → Foli AI, with your own key.">
          <SettingsCard
            path="Settings → Foli AI"
            title="Your own AI key"
            rows={[
              { label: "Use my own key", control: <Switch on /> },
              { label: "Provider", control: <Btn>Anthropic</Btn> },
              { label: "Key", control: <span className="help-field mk-ui-12 w-[150px] text-muted">Paste your Anthropic key</span> },
              { label: "", control: <span className="flex w-full justify-end gap-1.5"><Btn>Test key</Btn><Btn primary>Save</Btn></span> },
            ]}
          />
        </Fig>
        <p>Requests then go to that provider and use no Folevi credits. The provider’s own terms apply to what you send.</p>
        <h2 id="on-device">Apple Intelligence</h2>
        <p>
          In a <HelpLink slug="apps-and-local-notes">library on your devices</HelpLink>, Settings → Foli AI offers <strong>Apple Intelligence</strong> on Macs, iPhones and iPads that support it. It runs on the device, so your notes don’t leave it.
        </p>
      </>
    ),
  },
];
