import Link from "next/link";
import { APP_STORE_URL, MAC_DOWNLOAD_URL } from "../site";
import { BLOG_AUTHOR, type BlogPost } from "./shared";
import { FeaturePiece, LibraryShot, PassphraseCard, Shot, StatusTrio, thumb } from "./pictures";
import { LibraryCard } from "../help/figures";

/*
 * Posts about where notes live and how they sync. Facts: content/docs.tsx (apps-and-local-notes, the places and
 * what needs an account), components/views/settings/LibrarySection.tsx (Move library, devices, Library health,
 * passphrase, Touch ID lock), components/app/LibrarySetup.tsx (MIN_PASSPHRASE, the passphrase warning),
 * packages/local-store/src/crypto/envelope.ts (AES-256-GCM per file, HMAC'd file names), docs/SYNC_PROTOCOL.md.
 */

/** The same closing paragraph for the three sync-place posts. */
function GetTheApps() {
  return (
    <p>
      The apps are free: <a href={MAC_DOWNLOAD_URL}>Folevi for Mac</a> and <a href={APP_STORE_URL}>Folevi for iPhone and iPad</a>, both on the <Link href="/downloads">downloads page</Link>. The Help Center covers every place in <Link href="/help-center/apps-and-local-notes">the apps and notes on your devices</Link>.
    </p>
  );
}

export const SYNC_POSTS: BlogPost[] = [
  {
    slug: "sync-notes-with-icloud-drive",
    keyword: "sync notes with icloud drive",
    title: "Sync your notes with iCloud Drive, no account needed",
    description: "Keep Folevi notes in iCloud Drive and they sync across your Mac, iPhone and iPad with no Folevi account. How to set it up, encrypt it and move it later.",
    excerpt: "Pick iCloud Drive when you set up Folevi on a Mac, iPhone or iPad, and the same notes appear on every device signed in to your iCloud account.",
    published: "2026-11-23",
    updated: "2026-11-23",
    author: BLOG_AUTHOR,
    tags: ["Sync", "Apps"],
    related: ["sync-notes-with-dropbox", "sync-notes-with-google-drive"],
    thumbnail: thumb("art-13", 560, () => <LibraryShot place="icloud" />),
    body: () => (
      <>
        <p>
          Folevi can keep your notes in iCloud Drive, and iCloud syncs them to your Mac, iPhone and iPad. You don’t need a Folevi account: choose <strong>Keep notes on my devices</strong>, then <strong>Sync with iCloud</strong>.
        </p>

        <h2 id="setup">Setting it up</h2>
        <ol>
          <li>Open Folevi on your first device and choose Keep notes on my devices.</li>
          <li>Choose Sync with iCloud. Folevi makes a Folevi folder in iCloud Drive.</li>
          <li>On your other devices, open Folevi, choose Keep notes on my devices and pick iCloud again. They open the same library.</li>
        </ol>
        <Shot art="art-13" motion="pick" label="The library setup with Sync with iCloud chosen.">
          <LibraryShot place="icloud" />
        </Shot>
        <p>Every device must be signed in to the same iCloud account.</p>

        <h2 id="files">What’s in the folder</h2>
        <p>
          A library is a folder of files: one file for each note and a small index beside them. iCloud moves the files between devices, and Folevi merges changes made on two devices. Folevi’s servers never see the notes, and if you stop using Folevi, the folder is still yours.
        </p>

        <h2 id="encrypt">Encrypting the synced copy</h2>
        <p>
          You can add a passphrase in Settings → Library (or when you create the library). Folevi then encrypts every file before it reaches iCloud, file names included, with AES-256-GCM. Your other devices ask for it before they sync.
        </p>
        <p>Folevi can’t reset or recover a lost passphrase, so write it down somewhere safe.</p>

        <h2 id="settings">Library settings</h2>
        <ul>
          <li><strong>Sync now</strong> checks iCloud for changes straight away.</li>
          <li><strong>Devices</strong> lists the devices that use the library.</li>
          <li><strong>Library health</strong> lists files that couldn’t be read or that iCloud hasn’t downloaded yet.</li>
          <li><strong>Move library</strong> copies every file to a new place, such as Dropbox, checks each one arrived, then switches. Move your other devices too.</li>
        </ul>
        <Shot art="art-13" motion="settings" label="Settings, Library: the library syncs with iCloud Drive, synced just now, with Sync now and Move library.">
          <LibraryCard place="icloud" value="iCloud Drive" />
        </Shot>

        <h2 id="web">What about the web?</h2>
        <p>
          A library in iCloud is for the Mac, iPhone and iPad apps. The web app needs a Folevi account (or your own <Link href="/server">Folevi Server</Link>), with Folevi Cloud Free at no cost. You can sign in later and upload the library if you want the web app.
        </p>
        <GetTheApps />
      </>
    ),
  },
  {
    slug: "sync-notes-with-dropbox",
    keyword: "notes app that syncs with dropbox",
    title: "A notes app that syncs with Dropbox",
    description: "Folevi for Mac, iPhone and iPad can keep your notes in Dropbox, in its own Apps folder, with no Folevi account. Setup, privacy and what the folder holds.",
    excerpt: "Sign in to Dropbox once and Folevi keeps your library in Apps › Folevi. It only touches its own folder, and Folevi’s servers never see the notes.",
    published: "2026-11-22",
    updated: "2026-11-22",
    author: BLOG_AUTHOR,
    tags: ["Sync", "Apps"],
    related: ["sync-notes-with-icloud-drive", "sync-notes-with-google-drive"],
    thumbnail: thumb("art-13", 560, () => <LibraryShot place="dropbox" />),
    body: () => (
      <>
        <p>
          Folevi for Mac, iPhone and iPad can sync your notes through Dropbox. Choose <strong>Keep notes on my devices</strong>, then <strong>Sync with Dropbox</strong>, and sign in to Dropbox once.
        </p>

        <h2 id="folder">Folevi’s own folder</h2>
        <p>
          Folevi asks Dropbox for access to one app folder, Apps › Folevi, and nothing else. It can’t see or change your other Dropbox files. Inside the folder is your library: one file for each note and a small index.
        </p>
        <Shot art="art-13" motion="pick" label="The library setup with Sync with Dropbox chosen.">
          <LibraryShot place="dropbox" />
        </Shot>
        <p>Folevi talks to Dropbox directly from your device. Your notes don’t go through Folevi’s servers on the way.</p>

        <h2 id="devices">On more than one device</h2>
        <p>
          On each device, open Folevi, choose Keep notes on my devices, pick Dropbox and sign in with the same Dropbox account. The devices share the library, and Folevi merges changes made on two of them. Settings → Library lists the devices that use it.
        </p>
        
        <h2 id="encrypt">Encrypting what Dropbox stores</h2>
        <p>
          Add a passphrase in Settings → Library and Folevi encrypts each file on your device before upload, file names included. Dropbox then holds only encrypted files. If the passphrase is lost, nobody can open that copy, Folevi included.
        </p>

        <h2 id="move">Moving later</h2>
        <p>
          Move library, in the same settings, copies everything to another place, such as iCloud Drive or a folder on your Mac, and checks every file before it switches over. You can also sign in to a Folevi account later and upload the library to Folevi Cloud.
        </p>
        <Shot art="art-13" motion="settings" label="Settings, Library: the library syncs with Dropbox, with Sync now and Move library.">
          <LibraryCard place="dropbox" value="Dropbox" />
        </Shot>

        <h2 id="web">The web app</h2>
        <p>
          Dropbox sync is in the Mac, iPhone and iPad apps. The web app uses Folevi Cloud or your own <Link href="/server">Folevi Server</Link>; plans are on the <Link href="/pricing">pricing page</Link>.
        </p>
        <GetTheApps />
      </>
    ),
  },
  {
    slug: "sync-notes-with-google-drive",
    keyword: "notes app google drive sync",
    title: "Keep your notes in Google Drive and sync them",
    description: "Folevi for Mac, iPhone and iPad syncs notes through your Google Drive, seeing only the files it makes. It needs no Folevi account, and passphrase encryption is optional.",
    excerpt: "Sign in to Google once and Folevi stores your library in your Drive. It only sees the files it creates.",
    published: "2026-11-21",
    updated: "2026-11-21",
    author: BLOG_AUTHOR,
    tags: ["Sync", "Apps"],
    related: ["sync-notes-with-dropbox", "end-to-end-encrypted-notes"],
    thumbnail: thumb("art-13", 560, () => <LibraryCard place="gdrive" value="Google Drive" />),
    body: () => (
      <>
        <p>
          Folevi for Mac, iPhone and iPad can keep your notes in Google Drive and sync them between your devices. Choose <strong>Keep notes on my devices</strong>, then <strong>Sync with Google Drive</strong>, and sign in to Google once.
        </p>

        <h2 id="access">What Folevi can see in your Drive</h2>
        <p>
          Folevi asks Google only for the files it makes itself. Your documents, photos and other Drive files stay out of its reach. The library it creates holds one file for each note and a small index.
        </p>
        <Shot art="art-13" motion="pick" label="The library setup with Sync with Google Drive chosen.">
          <LibraryShot place="gdrive" />
        </Shot>
        <p>The app talks to Google Drive from your device, so the notes never pass through Folevi’s servers.</p>

        <h2 id="setup">Adding another device</h2>
        <ol>
          <li>Install Folevi on the other Mac, iPhone or iPad.</li>
          <li>Choose Keep notes on my devices, then Google Drive.</li>
          <li>Sign in with the same Google account. The library opens with your notes.</li>
        </ol>
        <p>Edits made on two devices are merged. Sync now, in Settings → Library, checks for changes straight away.</p>

        <h2 id="encrypt">Encrypting the files in Drive</h2>
        <p>
          Add a passphrase and Folevi encrypts every note, attachment and file name before it uploads. Google then stores only encrypted files. The passphrase needs at least eight characters, and Folevi can’t recover it for you.
        </p>
        <Shot art="art-13" motion="settings" label="Encrypt with a passphrase: the passphrase typed twice, and the switch to confirm Folevi can't recover a lost one.">
          <PassphraseCard />
        </Shot>

        <h2 id="limits">Things to know</h2>
        <ul>
          <li>Google Drive sync is in the Mac, iPhone and iPad apps. The web app uses a Folevi account or your own <Link href="/server">Folevi Server</Link>.</li>
          <li>The library uses your Google storage, so its size counts toward your Drive quota.</li>
          <li>Move library copies everything to another place, such as iCloud Drive, if you change your mind.</li>
        </ul>
        <GetTheApps />
      </>
    ),
  },
  {
    slug: "offline-notes-app",
    keyword: "offline notes app",
    title: "An offline notes app that still syncs",
    description: "Folevi writes every edit to your device first, so notes open and save with no connection on the web, Mac, iPhone and iPad, then sync when you're back online.",
    excerpt: "Folevi saves each edit on your device before anything is sent, so it works on a plane and syncs when the connection returns.",
    published: "2026-11-17",
    updated: "2026-11-17",
    author: BLOG_AUTHOR,
    tags: ["Offline", "Sync"],
    related: ["how-offline-first-notes-work", "sync-notes-with-icloud-drive"],
    thumbnail: thumb("art-13", 520, () => <StatusTrio />),
    body: () => (
      <>
        <p>
          Folevi works offline on the web, Mac, iPhone and iPad. Every edit is saved on your device first and sent when there’s a connection, so you can open, write and organize notes with no internet at all.
        </p>

        <h2 id="what">What works with no connection</h2>
        <ul>
          <li>Opening every note this device has seen.</li>
          <li>Writing, creating notes and folders, and moving blocks around.</li>
          <li>Ticking off tasks and changing their dates.</li>
          <li>Attaching files, which upload once you’re back online.</li>
        </ul>
        <p>Foli AI, sharing and public pages need a connection, since they run on a server.</p>

        <h2 id="status">Knowing what’s saved</h2>
        <p>
          With a Folevi account, each page shows a sync status. Saved means the server has confirmed every change, including the sentence you’re typing. Offline means the edits are on this device, with a count of how many are waiting. They stay there through a reload or a restart.
        </p>
        <Shot art="art-13" motion="list">
          <FeaturePiece visual="offline" art="art-13" />
        </Shot>

        <h2 id="two-ways">Two ways to keep notes</h2>
        <p>
          <strong>With Folevi Cloud</strong>, the device keeps a queue of changes and sends them when it can. If two devices change the same block before syncing, Folevi keeps both and lets you pick. <Link href="/blog/how-offline-first-notes-work">How offline-first notes work</Link> explains the queue, the statuses and conflicts in detail.
        </p>
        <p>
          <strong>With no account</strong>, the Mac, iPhone and iPad apps keep your library as files in a folder: iCloud Drive, Dropbox, Google Drive, any folder, or the device alone. The notes are local files, so being offline changes nothing until the folder syncs again.
        </p>

        <h2 id="web">Offline in a browser</h2>
        <p>
          After one visit online, the web app opens with no connection and shows your notes as the browser last saw them. Install it as a web app from your browser if you want it in its own window.
        </p>

        <h2 id="more">More</h2>
        <p>
          The feature page is <Link href="/features/offline-notes">offline notes</Link>, and the Help Center article <Link href="/help-center/sync-and-offline">sync and offline</Link> has the short reference. The apps are on the <Link href="/downloads">downloads page</Link>.
        </p>
      </>
    ),
  },
];
