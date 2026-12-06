import Link from "next/link";
import { DocShell } from "@/components/marketing/DocShell";
import { pageMetadata, JsonLd, breadcrumbLd } from "@/components/marketing/seo";
import { SUPPORT_EMAIL } from "@/components/marketing/site";
import { PageHeader } from "@/components/marketing/ui";
import { PageFrame } from "@/components/marketing/cards";

export const metadata = pageMetadata({
  title: "Folevi status: is Folevi working?",
  description: "Check whether Folevi is working for you: what the sync status on each page means, where the Help Center explains it, and how to report a problem to us.",
  path: "/status",
});

const toc = [
  { id: "in-app", label: "Status in the app" },
  { id: "report", label: "Reporting a problem" },
];

export default function StatusPage() {
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: "Status", path: "/status" }])} />
      <PageFrame>
        <PageHeader eyebrow="Status" title="Is Folevi working?" lede="There’s no public status dashboard yet. The sync status on each page is the best signal." />
        <DocShell toc={toc}>
          <h2 id="in-app">Status in the app</h2>
          <p>Your writing is saved on your device first, so an outage doesn’t lose work.</p>
          <ul>
            <li>
              <strong>Saved:</strong> everything is on our servers.
            </li>
            <li>
              <strong>Saving:</strong> recent edits are on their way.
            </li>
            <li>
              <strong>Offline:</strong> edits wait on this device and sync later.
            </li>
            <li>
              <strong>Syncing:</strong> reconnecting and catching up.
            </li>
            <li>
              <strong>Conflict:</strong> the same block changed in two places; the app shows both.
            </li>
            <li>
              <strong>Error:</strong> open the status for details and retry.
            </li>
          </ul>
          <p>
            More in the Help Center: <Link href="/help-center/sync-and-offline">Sync and offline</Link>.
          </p>

          <h2 id="report">Reporting a problem</h2>
          <p>
            Use the <Link href="/support">support form</Link> or email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. Say what
            happened, which app and version, the sync status shown and roughly when. Leave out the content of your notes.
          </p>
        </DocShell>
      </PageFrame>
    </>
  );
}
