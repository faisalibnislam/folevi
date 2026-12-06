import Link from "next/link";
import { BLOG_AUTHOR, Table, type BlogPost } from "./shared";
import { InstallTerminal, PackageCenterMenu, Shot, thumb } from "./pictures";
import { OwnServerPicture } from "../features/WritingPictures";
import { ConnectAppsMock, ServerSignInMock } from "../help/figures";

/*
 * Folevi Server (Early Beta). Facts: app/(marketing)/server/page.tsx (requirements, Synology steps, the Linux
 * one-line install), packaging/README.md (system user, data kept on uninstall, pre-update backup, apt repository),
 * content/docs.tsx (your-own-server: sign in by address, QR code or network; Folevi Connect), CHANGELOG.md 1.6.78.
 * The server page shows "Coming soon" for any download the release manifest doesn't list yet, so the posts send
 * people there instead of naming files.
 */

const REQUIREMENTS: Array<[string, string]> = [
  ["Processor", "64-bit: Intel or AMD (x86-64), or ARM64"],
  ["Memory", "2 GB free, 4 GB recommended"],
  ["Linux", "Debian 12 or later, or Ubuntu 22.04 or later, for the one-line install"],
  ["Synology", "DSM 7.2 or later"],
];

export const SERVER_POSTS: BlogPost[] = [
  {
    slug: "self-hosted-notes-app-on-synology-nas",
    keyword: "synology notes app",
    title: "Run your own notes server on a Synology NAS",
    description: "Install Folevi Server (Early Beta) on a Synology NAS from Package Center, keep its data in a shared folder, and connect the Folevi apps from home or away.",
    excerpt: "Folevi Server installs from Synology’s Package Center. Your notes stay on your NAS, and everyone uses the normal Folevi apps.",
    published: "2026-11-26",
    updated: "2026-11-26",
    author: BLOG_AUTHOR,
    tags: ["Self-hosting", "Folevi Server"],
    related: ["self-host-notes-on-linux", "end-to-end-encrypted-notes"],
    thumbnail: thumb("art-11", 520, () => <OwnServerPicture />),
    body: () => (
      <>
        <p>
          Folevi Server, in Early Beta, runs the whole Folevi workspace on a Synology NAS with DSM 7.2 or later. Install it from Package Center, open its admin panel, add your people, and sign in from the Folevi apps on the web, Mac, iPhone and iPad.
        </p>
        <p>Running it yourself is free, and nothing about your notes passes through Folevi.</p>

        <h2 id="chip">Check your NAS first</h2>
        <p>
          In DSM, open Control Panel, then Info Center. The CPU line names your processor: Intel or AMD, or ARM. The server needs a 64-bit chip and about 2 GB of free memory, with 4 GB recommended.
        </p>

        <h2 id="install">Install from Package Center</h2>
        <ol>
          <li>In Package Center, open Settings, then Package Sources, and add Folevi’s package source. The address is on the <Link href="/server">Folevi Server page</Link>.</li>
          <li>Find Folevi in Package Center and install it.</li>
          <li>Pick the shared folder Folevi should keep its data in.</li>
          <li>Open the admin panel and add the people who should use it.</li>
        </ol>
        <Shot art="art-11" motion="list" label="Package Center with Manual Install highlighted.">
          <PackageCenterMenu />
        </Shot>
        <p>
          If you’d rather not add a source, download the package for your chip from the same page and use Manual Install in Package Center.
        </p>

        <h2 id="data">Where the data goes</h2>
        <p>
          Folevi keeps its data in the shared folder you chose, so your NAS’s snapshots and backup jobs cover it like any other folder. Uninstalling the package leaves that folder in place.
        </p>
        <p>
          Updates arrive in Package Center with an Update button. Before each update, Folevi takes a backup with the version you’re leaving.
        </p>

        <h2 id="connect">Connecting the apps</h2>
        <p>
          On the sign-in screen of any Folevi app, choose <strong>Your own server</strong> and type the address the admin panel shows in <strong>Server address</strong>. On iPhone and iPad you can tap <strong>Scan QR code</strong> and point the camera at the code on the admin panel instead. At home, the Mac, iPhone and iPad apps list the servers they find under <strong>On this network</strong>, so you can tap yours without typing anything.
        </p>
        <Shot art="art-11" motion="rise" label="The server's Connect your apps panel with a QR code and its address, beside the apps' Your own server sign-in.">
          <ConnectAppsMock />
          <ServerSignInMock />
        </Shot>
        <p>
          Link the server to a Folevi account and it gets its own address through Folevi Connect, so the apps reach it away from home without opening a port on your router. The Help Center article <Link href="/help-center/your-own-server">sign in to your own server</Link> has the details.
        </p>

        <h2 id="beta">What Early Beta means</h2>
        <p>
          The server works with Folevi apps from version 1.6.0 on, and it changes often. Keep your NAS backups running while it’s in beta. Packages for QNAP, Unraid and other systems are listed on the <Link href="/server">Folevi Server page</Link> as they’re ready, and the <Link href="/features/self-hosting">self-hosting</Link> page explains how it compares with Folevi Cloud.
        </p>
      </>
    ),
  },
  {
    slug: "self-host-notes-on-linux",
    keyword: "self-hosted notes app",
    title: "A self-hosted notes app for your Linux server",
    description: "Install Folevi Server (Early Beta) on Debian or Ubuntu with one command, as a system service with apt updates, then sign in from the Folevi apps.",
    excerpt: "One command installs Folevi Server on Debian or Ubuntu as a system service. Updates come with apt, and the normal Folevi apps sign in to it.",
    published: "2026-11-25",
    updated: "2026-11-25",
    author: BLOG_AUTHOR,
    tags: ["Self-hosting", "Folevi Server"],
    related: ["self-hosted-notes-app-on-synology-nas", "end-to-end-encrypted-notes"],
    thumbnail: thumb("art-11", 560, () => <InstallTerminal />),
    body: () => (
      <>
        <p>
          Folevi Server is the self-hosted version of Folevi, in Early Beta. On Debian 12 or later, or Ubuntu 22.04 or later, one command adds Folevi’s package repository, installs the server as a system service and prints the address where you finish setup.
        </p>
        <p>It’s free to run, and it serves the whole workspace: notes, tasks, databases, sharing and comments, for you and the people you add.</p>

        <h2 id="needs">What the server needs</h2>
        <Table label="Folevi Server requirements" head={["Item", "Needs"]} rows={REQUIREMENTS} />

        <h2 id="install">Install</h2>
        <ol>
          <li>Copy the install command from the <Link href="/server">Folevi Server page</Link> and run it on the server.</li>
          <li>Open the setup address it prints to finish setup.</li>
          <li>In the admin panel, add the people who should use it.</li>
        </ol>
        <Shot art="art-11" motion="lines" label="A terminal installs the Folevi Server package and prints the address to open for setup.">
          <InstallTerminal />
        </Shot>
        <p>
          There are .deb and .rpm packages for Intel and AMD (amd64) and ARM64 machines too, if you prefer to install by hand. The packages add the repository, so the server updates with the rest of the system.
        </p>

        <h2 id="runs">How it runs</h2>
        <ul>
          <li>The server runs as its own unprivileged <code>folevi</code> system user.</li>
          <li>Removing the package leaves your data where it is.</li>
          <li>Before each update, it takes a backup with the old version.</li>
        </ul>
        <p>Include the server’s data folder in your normal backups as well.</p>

        <h2 id="apps">Signing in from the apps</h2>
        <p>
          In the web app or the Mac, iPhone or iPad app, choose <strong>Your own server</strong> on the sign-in screen. Type the server&rsquo;s address, or on iPhone and iPad scan the QR code from the admin panel. At home, the Mac, iPhone and iPad apps also list the servers they find under <strong>On this network</strong>. The apps then work as they do with Folevi Cloud, offline editing included.
        </p>
        <Shot art="art-11" motion="rise">
          <OwnServerPicture />
        </Shot>
        <p>
          A server linked to a Folevi account gets an address through Folevi Connect, so you can reach it from anywhere without opening a port. Details are in <Link href="/help-center/your-own-server">sign in to your own server</Link>.
        </p>

        <h2 id="why">Why self-host</h2>
        <p>
          Your notes and files stay on hardware you control, and Folevi never holds them. If you want no server at all, the Mac, iPhone and iPad apps can also keep notes in iCloud Drive, Dropbox or Google Drive with no account; see <Link href="/blog/sync-notes-with-icloud-drive">syncing through iCloud Drive</Link>. A container image and more NAS packages are listed on the <Link href="/server">Folevi Server page</Link> as they’re ready.
        </p>
      </>
    ),
  },
];
