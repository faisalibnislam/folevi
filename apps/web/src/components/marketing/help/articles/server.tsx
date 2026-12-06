import Link from "next/link";
import { SYNOLOGY_PACKAGE_SOURCE_URL } from "../../server/manifest";
import { ConnectAppsMock, Fig, MenuMock, ServerSignInMock, TerminalMock } from "../figures";
import { HelpLink } from "../prose";
import { HELP_REWRITE, type DocArticle } from "../types";

/*
 * Folevi Server, Early Beta: packaging/linux and packaging/synology READMEs, scripts/postinstall.sh,
 * components/server/SetupFlow.tsx, ConnectApps.tsx, OwnServerSignIn.tsx, admin/server/MachineViews.tsx.
 */

function FirstRun() {
  return (
    <>
      <h2 id="set-up">Set it up</h2>
      <ol>
        <li>Open the setup address in a browser.</li>
        <li>Under <strong>Welcome to Folevi Server</strong>, give the server a name and choose <strong>Continue</strong>.</li>
        <li>Under <strong>Create your account</strong>, enter your name, email and a password of at least 10 characters. You become the server’s owner.</li>
        <li>Work through Remote access, Email, Foli AI, Backups, People and Apps, or choose <strong>Skip for now</strong>.</li>
      </ol>
      <p>
        Then <HelpLink slug="your-own-server">connect the apps</HelpLink>.
      </p>
    </>
  );
}

export const serverArticles: DocArticle[] = [
  {
    slug: "install-server-on-linux",
    section: "server",
    title: "Install Folevi Server on Linux",
    nav: "Install on Linux",
    description: "Install Folevi Server (Early Beta) on Debian, Ubuntu, Fedora or RHEL from a .deb or .rpm package for amd64 or arm64, then finish setup in your browser.",
    keywords: ["self-host", "self-hosted", "linux", "ubuntu", "debian", "fedora", "deb", "rpm", "systemd", "server", "port 8460"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    faq: [
      { q: "Which port does Folevi Server use?", a: "Port 8460 by default. Settings live in /etc/default/folevi-server; restart the service after changing them." },
      { q: "Where does Folevi Server keep its data on Linux?", a: "In /var/lib/folevi. The service is folevi-server and runs as the user folevi." },
    ],
    body: () => (
      <>
        <p>Folevi Server is in Early Beta. Packages run on amd64 and arm64.</p>
        <ol>
          <li>
            Download the <code>.deb</code> (Debian, Ubuntu) or <code>.rpm</code> (Fedora, RHEL) for your processor from the <Link href="/server#linux">Folevi Server page</Link>.
          </li>
          <li>
            Install it: <code>sudo apt install ./folevi-server_*.deb</code> or <code>sudo dnf install ./folevi-server-*.rpm</code>.
          </li>
          <li>The installer prints the setup address. Open it in a browser. If it doesn’t, run <code>sudo -u folevi /opt/folevi/bin/folevid setup-url --data /var/lib/folevi --bundle /opt/folevi</code>.</li>
        </ol>
        <Fig caption="The installer ends with the address to open.">
          <TerminalMock
            lines={[
              { cmd: "sudo apt install ./folevi-server_1.0.0-1_amd64.deb" },
              { out: "Folevi Server is installed." },
              { out: "Open this address in a browser to set it up:" },
              { out: "  http://192.168.1.20:8460/…" },
            ]}
          />
        </Fig>
        <p>
          It runs as the <code>folevi-server</code> service on port 8460, with data in <code>/var/lib/folevi</code>. Change settings in <code>/etc/default/folevi-server</code>, then run <code>sudo systemctl restart folevi-server</code>. Updates come with the machine’s normal system updates.
        </p>
        <FirstRun />
      </>
    ),
  },
  {
    slug: "install-server-on-synology",
    section: "server",
    title: "Install Folevi Server on a Synology NAS",
    nav: "Install on Synology",
    description: "Install Folevi Server (Early Beta) on a Synology NAS with DSM 7.2 or later from Package Center, using Folevi’s package source or a downloaded .spk file.",
    keywords: ["synology", "nas", "dsm", "package center", "spk", "self-host", "home server"],
    published: HELP_REWRITE,
    updated: HELP_REWRITE,
    body: () => (
      <>
        <p>Folevi Server needs DSM 7.2 or later.</p>
        <h2 id="package-source">From the package source</h2>
        <ol>
          <li>In Package Center, open Settings, then Package Sources, and add <code>{SYNOLOGY_PACKAGE_SOURCE_URL}</code>.</li>
          <li>Find Folevi Server in Package Center and install it.</li>
        </ol>
        <h2 id="manual">From a downloaded package</h2>
        <ol>
          <li>Download the <code>.spk</code> for your NAS from the <Link href="/server#synology">Folevi Server page</Link>. Control Panel, then Info Center, names your processor.</li>
          <li>In Package Center, choose Manual Install and pick the file.</li>
          <li>Accept the third-party package warning and finish the wizard.</li>
        </ol>
        <Fig caption="Manual Install in Package Center.">
          <MenuMock title="Package Center" items={[{ label: "Manual Install", on: true }, { label: "Settings" }, "-", { label: "Folevi Server" }]} />
        </Fig>
        <p>
          Open Folevi Server from the DSM main menu to reach the setup page. If it doesn’t open, Package Center, then Folevi Server, then View log shows the address. Its data stays in <code>/volume1/folevi</code>, even if you uninstall. Updates come from Package Center.
        </p>
        <FirstRun />
      </>
    ),
  },
  {
    slug: "your-own-server",
    section: "server",
    title: "Connect the Folevi apps to your own server",
    nav: "Connect the apps",
    description: "Sign in to your Folevi Server (Early Beta) from the web, Mac, iPhone and iPad apps by address, QR code or On this network, at home or away with Folevi Connect.",
    keywords: ["self-host", "sign in", "qr code", "address", "on this network", "remote access", "folevi connect", "folevi.app", "server"],
    published: "2026-11-27",
    updated: HELP_REWRITE,
    body: () => (
      <>
        <ol>
          <li>On the server’s admin page, choose <strong>Connect your apps</strong>.</li>
          <li>In Folevi on your device, choose <strong>Your own server</strong> on the sign-in screen.</li>
          <li>Choose <strong>Scan QR code</strong> and scan the code, or type the address into <strong>Server address</strong>. At home, the Mac, iPhone and iPad apps also list the servers they find under <strong>On this network</strong>: choose yours there instead.</li>
          <li>Sign in with your account on that server.</li>
        </ol>
        <Fig caption="The server shows a code; the app scans it, takes the address, or finds the server on your network.">
          <ConnectAppsMock />
          <ServerSignInMock />
        </Fig>
        <p>The app then works as it does with Folevi Cloud, offline editing included. A server needs Folevi apps from version 1.6.0.</p>
        <h2 id="away">Reach it away from home</h2>
        <ol>
          <li>On the admin page, open Remote access.</li>
          <li>Under Folevi Connect, choose <strong>Link to a Folevi account</strong> and approve the code on folevi.com.</li>
          <li>Back on the admin page, choose <strong>Check again</strong>.</li>
        </ol>
        <p>A linked server gets a folevi.app address that works at home and away with no router setup, and shows up in every app signed in to that account.</p>
        <h2 id="backups">Backups and updates</h2>
        <p>
          In Backups, turn on <strong>Back up every night</strong> or choose <strong>Back up now</strong>. Folevi Server also takes a backup before every update and goes back to it if the update fails.
        </p>
      </>
    ),
  },
];
