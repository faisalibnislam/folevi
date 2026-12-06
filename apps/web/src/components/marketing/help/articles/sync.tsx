import Link from "next/link";
import { MONTHLY_CREDITS, PRICES, STORAGE_BYTES, TIER_NAMES, formatPrice, sizeLabel } from "@/lib/plans";
import { StatusPill } from "../../mini";
import { Btn, Field, Fig, LibraryCard, PlaceSheet, SettingsCard, Switch } from "../figures";
import { HelpLink, Table } from "../prose";
import { HELP_REWRITE, type DocArticle } from "../types";

/*
 * Sync and the free apps (LibrarySetup.tsx, LibrarySection.tsx, lib/local/libraryPlace.ts, WebGates.swift) and
 * Folevi Cloud and plans (SyncStatus.tsx, convex/lib/plans.ts).
 */

function SecondDevice({ place }: { place: string }) {
  return (
    <>
      <h2 id="second-device">Add another device</h2>
      <ol>
        <li>Install Folevi on the other device and choose <strong>Keep notes on my devices</strong>.</li>
        <li>Pick {place} again. Folevi finds the library and shows <strong>Joining your library…</strong> while it downloads.</li>
      </ol>
    </>
  );
}

function PassphraseNote() {
  return (
    <p>
      Before you finish, you can turn on <strong>Encrypt with a passphrase</strong> so no one can read the synced copy without it. See <HelpLink slug="move-a-library" hash="passphrase">library passphrases</HelpLink>.
    </p>
  );
}

const tiers = ["core", "pro", "pro_ai"] as const;

export const syncArticles: DocArticle[] = [
  {
    slug: "sync-with-icloud-drive",
    section: "sync",
    title: "Sync your notes with iCloud Drive",
    nav: "iCloud Drive",
    description: "Keep your Folevi library in iCloud Drive for free and it syncs to every iPhone, iPad and Mac signed in to your Apple Account, with no Folevi account needed.",
    keywords: ["icloud", "apple", "iphone", "ipad", "mac", "free sync", "no account"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    faq: [
      { q: "Does Folevi sync through iCloud for free?", a: "Yes. The Mac, iPhone and iPad apps can keep your library in iCloud Drive with no Folevi account and no fee." },
      { q: "Why can't Folevi reach iCloud Drive on my Mac?", a: "iCloud Drive may be off, or the Mac may not be signed in to iCloud. Turn it on in System Settings, under your name, then iCloud, then iCloud Drive." },
    ],
    body: () => (
      <>
        <p>The library goes into a Folevi folder in iCloud Drive. It works in the Mac, iPhone and iPad apps.</p>
        <ol>
          <li>Open Folevi and choose <strong>Keep notes on my devices</strong>.</li>
          <li>Choose <strong>Sync with iCloud</strong>.</li>
          <li>Choose <strong>Open Folevi</strong>.</li>
        </ol>
        <Fig caption="Sync with iCloud, chosen in the library setup.">
          <PlaceSheet selected="icloud" />
        </Fig>
        <PassphraseNote />
        <SecondDevice place="Sync with iCloud" />
        <h2 id="problems">If it won’t sync</h2>
        <p>
          On a Mac, turn on iCloud Drive in System Settings, under your name, then iCloud, then iCloud Drive. On iPhone and iPad, check that iCloud Drive is on in the Settings app. Then choose <strong>Sync now</strong> in Settings → Library.
        </p>
      </>
    ),
  },
  {
    slug: "sync-with-dropbox",
    section: "sync",
    title: "Sync your notes with Dropbox",
    nav: "Dropbox",
    description: "Keep your Folevi library in your own Dropbox for free. Sign in once and the Mac, iPhone and iPad apps sync through a folder of Folevi’s own, Apps › Folevi.",
    keywords: ["dropbox", "free sync", "no account", "apps folder"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    body: () => (
      <>
        <p>Folevi only uses its own folder in your Dropbox: Apps › Folevi.</p>
        <ol>
          <li>Open Folevi and choose <strong>Keep notes on my devices</strong>.</li>
          <li>Choose <strong>Sync with Dropbox</strong>.</li>
          <li>Sign in to Dropbox in the page that opens and allow access. Then come back to Folevi.</li>
          <li>Choose <strong>Open Folevi</strong>.</li>
        </ol>
        <Fig caption="Sync with Dropbox, chosen in the library setup.">
          <PlaceSheet selected="dropbox" />
        </Fig>
        <PassphraseNote />
        <SecondDevice place="Sync with Dropbox" />
        <h2 id="reconnect">Reconnect Dropbox</h2>
        <p>
          If the access expires or you remove it, Settings → Library says Dropbox stopped letting Folevi in. Choose <strong>Reconnect Dropbox</strong>. Your notes stay on the device meanwhile.
        </p>
      </>
    ),
  },
  {
    slug: "sync-with-google-drive",
    section: "sync",
    title: "Sync your notes with Google Drive",
    nav: "Google Drive",
    description: "Keep your Folevi library in your own Google Drive for free. Sign in once, and Folevi sees only the files it makes. Works in the Mac, iPhone and iPad apps.",
    keywords: ["google drive", "google", "free sync", "no account"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    body: () => (
      <>
        <p>Folevi can only see the files it makes in your Drive.</p>
        <ol>
          <li>Open Folevi and choose <strong>Keep notes on my devices</strong>.</li>
          <li>Choose <strong>Sync with Google Drive</strong>.</li>
          <li>Sign in to Google in the page that opens and allow access. Then come back to Folevi.</li>
          <li>Choose <strong>Open Folevi</strong>.</li>
        </ol>
        <Fig caption="Settings → Library for a library in Google Drive.">
          <LibraryCard place="gdrive" value="Google Drive" />
        </Fig>
        <PassphraseNote />
        <SecondDevice place="Sync with Google Drive" />
        <h2 id="reconnect">Reconnect Google Drive</h2>
        <p>
          If the access expires, choose <strong>Reconnect Google Drive</strong> in Settings → Library. To stop syncing, choose <strong>Sign out of Google Drive…</strong>. Your notes stay on the device and in Drive.
        </p>
      </>
    ),
  },
  {
    slug: "sync-with-a-folder",
    section: "sync",
    title: "Keep your notes in any folder",
    nav: "Any folder",
    description: "Keep your Folevi library in any folder you choose, such as one OneDrive syncs. On iPhone and iPad, pick any folder that the Files app can reach.",
    keywords: ["folder", "onedrive", "files app", "network drive", "nas", "syncthing", "local folder"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    body: () => (
      <>
        <p>Whatever syncs that folder syncs your notes. Folevi keeps one file for each note, with a small index beside them.</p>
        <ol>
          <li>Open Folevi and choose <strong>Keep notes on my devices</strong>.</li>
          <li>Choose <strong>Choose a folder</strong>.</li>
          <li>Pick an empty folder, or one that already holds your library.</li>
          <li>Choose <strong>Open Folevi</strong>.</li>
        </ol>
        <Fig caption="Choose a folder, in the library setup.">
          <PlaceSheet selected="folder" />
        </Fig>
        <p>On iPhone and iPad, the Files app offers Dropbox, Google Drive, OneDrive and any other folder it can reach.</p>
        <PassphraseNote />
        <SecondDevice place="the same folder" />
      </>
    ),
  },
  {
    slug: "this-device-only",
    section: "sync",
    title: "Keep your notes on this device only",
    nav: "This device only",
    description: "Keep a Folevi library on one Mac, iPhone or iPad with no sync and no account. Your notes never leave the device, and you can turn on sync later in Settings.",
    keywords: ["offline", "local only", "private", "no sync", "no cloud", "airplane"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    body: () => (
      <>
        <ol>
          <li>Open Folevi and choose <strong>Keep notes on my devices</strong>.</li>
          <li>Choose <strong>This device only</strong>.</li>
          <li>Choose <strong>Open Folevi</strong>.</li>
        </ol>
        <Fig caption="This device only: no sync.">
          <PlaceSheet selected="device" />
        </Fig>
        <p>
          Your notes stay on the device. When it is online, the app only checks Folevi for new note styles and sends nothing about you or your notes.
        </p>
        <p>
          To sync later, use <strong>Move library…</strong> in Settings → Library. See <HelpLink slug="move-a-library">Move a library</HelpLink>.
        </p>
      </>
    ),
  },
  {
    slug: "move-a-library",
    section: "sync",
    title: "Move a library and protect it with a passphrase",
    nav: "Move a library",
    description: "Move your Folevi library between iCloud Drive, Dropbox, Google Drive, a folder or this device, and encrypt the synced copy with a passphrase only you know.",
    keywords: ["move", "switch", "migrate", "passphrase", "encrypt", "encryption", "change place"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    faq: [
      { q: "What happens if I forget my library passphrase?", a: "Nobody can reset it, Folevi included. If another device still opens the library, change the passphrase there in Settings, under Library. Without one, the synced copy can't be read." },
    ],
    body: () => (
      <>
        <h2 id="move">Move a library</h2>
        <ol>
          <li>Open Settings → Library.</li>
          <li>Choose <strong>Move library…</strong>.</li>
          <li>Under <strong>Move the library to</strong>, pick the new place.</li>
          <li>Keep Folevi open until it says the library moved.</li>
        </ol>
        <Fig caption="Settings → Library, where the move starts.">
          <LibraryCard place="device" value="This Mac only" status="Not synced yet" />
        </Fig>
        <p>Folevi copies every file, checks each one arrived, then uses the new place. Move your other devices too.</p>
        <h2 id="passphrase">Add a passphrase</h2>
        <ol>
          <li>In Settings → Library, choose <strong>Encrypt with a passphrase…</strong>.</li>
          <li>Type a passphrase of at least 8 characters, twice.</li>
          <li>Tick <strong>I understand Folevi can’t recover a lost passphrase</strong>.</li>
        </ol>
        <Fig caption="The passphrase fields.">
          <SettingsCard
            title="Encrypt with a passphrase"
            description="Optional. No one can read the synced copy without it."
            rows={[
              { label: "", control: <div className="grid w-full gap-2"><Field label="Passphrase" value="••••••••••••" /><Field label="Type it again" value="••••••••••••" /></div> },
              { label: "I understand Folevi can’t recover a lost passphrase", control: <Switch on /> },
            ]}
          />
        </Fig>
        <p>
          Other devices ask for it once with <strong>Enter your library’s passphrase</strong>. Change or remove it later in the <strong>Passphrase</strong> card. Nobody can reset a lost one, Folevi included.
        </p>
      </>
    ),
  },

  /* Folevi Cloud and plans ------------------------------------------------------------------------------------------- */
  {
    slug: "sync-and-offline",
    section: "cloud",
    title: "Folevi Cloud: sync, offline and conflicts",
    nav: "Sync and offline",
    description: "How Folevi Cloud saves every change on your device first, what works offline, what Saved, Offline and Conflict mean, and how to resolve a conflict.",
    keywords: ["sync", "offline", "saved", "saving", "conflict", "not saved", "status", "version history", "account"],
    legacyAnchor: "sync",
    published: "2026-09-25",
    updated: HELP_REWRITE,
    faq: [
      { q: "Can I use Folevi offline?", a: "Yes. Folevi saves every change on your device first. You can write, organize folders, comment and edit databases offline, and changes sync when you reconnect." },
      { q: "What does Conflict mean in Folevi?", a: "The same block was changed in two places. Folevi keeps both versions; choose Keep mine, Keep theirs or Keep both." },
    ],
    body: () => (
      <>
        <p>
          With a Folevi account, every change is saved on your device first, then synced. You can keep working with no connection. A free library syncs through your own cloud instead: see <HelpLink slug="apps-and-local-notes">Free apps or an account</HelpLink>.
        </p>
        <Fig caption="The sync status at the top of a note.">
          <StatusPill status="Saved" />
          <StatusPill status="Offline" detail="3 changes waiting" />
          <StatusPill status="Conflict" />
        </Fig>
        <Table
          label="Sync statuses"
          head={["Status", "What it means"]}
          rows={[
            ["Saved", "Everything reached Folevi’s servers and was confirmed."],
            ["Saving…", "You’re online and recent edits are on their way."],
            ["Offline", "No connection. Edits wait on this device, with a count."],
            ["Syncing…", "Back online: fetching changes and sending yours."],
            ["Conflict", "The same block changed in two places. Both versions are kept."],
            ["Not saved", "A change couldn’t be applied. Open it for Retry or Discard."],
          ]}
        />
        <h2 id="conflict">Resolve a conflict</h2>
        <p>
          Choose <strong>Keep mine</strong>, <strong>Keep theirs</strong> or <strong>Keep both</strong>.
        </p>
        <h2 id="offline">What works offline</h2>
        <p>
          Writing, new notes, folders, comments and database edits. Changes are sent in order when you reconnect. Notes you opened before stay readable. Earlier states of a note are in <Link href="/features/version-history">version history</Link>.
        </p>
      </>
    ),
  },
  {
    slug: "workspaces-and-plans",
    section: "cloud",
    title: "Folevi plans, storage and workspaces",
    nav: "Plans and workspaces",
    description: "What each Folevi Cloud plan includes: storage, Foli AI credits and price. How workspaces, roles and seats work, and how to create a workspace and invite people.",
    keywords: ["pricing", "price", "plan", "free", "core", "pro", "storage", "workspace", "team", "invite", "members", "roles", "seats", "billing"],
    legacyAnchor: "workspaces",
    published: "2026-09-25",
    updated: HELP_REWRITE,
    body: () => (
      <>
        <Table
          label="Folevi Cloud plans"
          head={["Plan", "What it includes"]}
          rows={[
            [TIER_NAMES.free, `${sizeLabel(STORAGE_BYTES.free)} of storage and ${MONTHLY_CREDITS.free} AI credits a month. No charge.`],
            ...tiers.map(
              (t): [string, string] => [
                TIER_NAMES[t],
                `${formatPrice(PRICES[t].month)} a month or ${formatPrice(PRICES[t].year)} a year. ${sizeLabel(STORAGE_BYTES[t])} of storage, ${MONTHLY_CREDITS[t] ? `${MONTHLY_CREDITS[t]} AI credits a month` : "no AI credits"}.`,
              ],
            ),
          ]}
        />
        <p>
          Manage your plan in Settings → Plan & billing. Full details are on <Link href="/pricing">Pricing</Link>. The free apps with a library in your own cloud need no plan.
        </p>
        <h2 id="workspace">Create a workspace</h2>
        <ol>
          <li>Open the menu at the bottom of the sidebar and choose <strong>New workspace…</strong>.</li>
          <li>Name it and choose <strong>Create workspace</strong>.</li>
          <li>In Settings → Members, choose <strong>Invite people</strong>, add email addresses and pick a role.</li>
        </ol>
        <Fig caption="Settings → Members.">
          <SettingsCard
            path="Settings → Members"
            title="Members"
            rows={[
              { label: "Ada Park", hint: "ada@example.com", control: <span className="text-muted">Owner</span> },
              { label: "Sam Ortiz", hint: "sam@example.com", control: <span className="text-muted">Admin</span> },
              { label: "", control: <span className="flex w-full justify-end"><Btn primary>Invite people</Btn></span> },
            ]}
          />
        </Fig>
        <h2 id="roles">Roles and seats</h2>
        <ul>
          <li>The owner and admins manage members and settings. Members work on pages; some can only comment or view.</li>
          <li>Guests see only the pages shared with them, and aren’t billed.</li>
          <li>Paid workspace plans are billed per member. Your Personal and each workspace have separate plans.</li>
        </ul>
        <p>Content in a workspace stays when someone leaves. A deleted workspace is removed after 7 days.</p>
      </>
    ),
  },
];
