import { Globe, Laptop, Smartphone, Tablet, type LucideIcon } from "lucide-react";
import { Card, HeaderCard, PageFrame } from "@/components/marketing/cards";
import { Checks } from "@/components/marketing/Checks";
import { BetaNote } from "@/components/marketing/Beta";
import { Mark, Sticker } from "@/components/marketing/fun";
import { pageMetadata } from "@/components/marketing/seo";
import { APP_STORE_URL, MAC_DOWNLOAD_URL } from "@/components/marketing/site";
import { ButtonLink, Eyebrow, SectionHeading, cx } from "@/components/marketing/ui";
import {
  SYNOLOGY_PACKAGE_SOURCE_URL,
  fetchServerManifest,
  formatReleaseDay,
  installCommand,
  serverFile,
  type ServerManifest,
} from "@/components/marketing/server/manifest";
import { ChipDownloads, ComingSoon, CopyLine, DownloadRow, PlatformTitle, WhichChip } from "@/components/marketing/server/parts";

export const metadata = pageMetadata({
  title: "Folevi Server (Early Beta): self-host your notes",
  description:
    "Self-host Folevi on a Linux server or Synology NAS with Folevi Server (Early Beta). It’s free to run, and the Folevi apps for Mac, iPhone, iPad and web connect.",
  path: "/server",
});

// Re-read the release manifest about every ten minutes (SERVER_MANIFEST_REVALIDATE in components/marketing/server/manifest.ts).
export const revalidate = 600;

const CRUMBS = [
  { name: "Home", path: "/" },
  { name: "Folevi Server", path: "/server" },
];

const APPS: Array<{ icon: LucideIcon; name: string }> = [
  { icon: Laptop, name: "Mac" },
  { icon: Smartphone, name: "iPhone" },
  { icon: Tablet, name: "iPad" },
  { icon: Globe, name: "Any browser" },
];

function Release({ manifest }: { manifest: ServerManifest | null }) {
  if (!manifest) return <p className="mk-text-body text-muted">The downloads appear on this page as soon as the Early Beta is out.</p>;
  return (
    <>
      <p className="mk-text-label text-muted">Latest release</p>
      <p className="mk-text-h3 mt-1">Version {manifest.version}</p>
      {manifest.releasedAt ? <p className="mt-1 mk-text-caption text-muted">Released {formatReleaseDay(manifest.releasedAt)}</p> : null}
      <div className="mt-6 flex flex-wrap gap-2.5">
        <ButtonLink href="#synology">Get Folevi Server</ButtonLink>
        {manifest.notesUrl ? (
          <ButtonLink href={manifest.notesUrl} variant="secondary">
            Release notes
          </ButtonLink>
        ) : null}
      </div>
    </>
  );
}

export default async function ServerPage() {
  const manifest = await fetchServerManifest();
  const command = installCommand(manifest);
  const hasSynology = Boolean(serverFile(manifest, "synology", "x86_64") || serverFile(manifest, "synology", "aarch64"));
  const hasQnap = Boolean(serverFile(manifest, "qnap", "x86_64") || serverFile(manifest, "qnap", "aarch64"));
  // Still on the way until the manifest carries them.
  const later = [
    !hasQnap && { name: "QNAP", detail: "QTS 5 and QuTS hero" },
    !manifest?.unraidPluginUrl && { name: "Unraid", detail: "Plugin" },
    !manifest?.dockerImage && { name: "Docker", detail: "Container image" },
  ].filter((item): item is { name: string; detail: string } => Boolean(item));
  return (
    <PageFrame>
      <HeaderCard crumbs={CRUMBS}>
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-end lg:gap-16">
          <div>
            <Eyebrow>Folevi Server</Eyebrow>
            <h1 className="mk-text-h1 mt-5 max-w-[14ch]">
              Your notes on your own <Mark>server</Mark>.
            </h1>
            <p className="mk-text-lead mt-5 max-w-[48ch]">Run Folevi on a Linux machine or Synology NAS you own. The Folevi apps connect to it.</p>
            <Checks
              className="mt-6"
              items={[
                <>Free to run yourself</>,
                <>Your notes are stored on your machine</>,
                <>Apps sign in by address, QR code or on your home network</>,
                <>A backup is taken before every update</>,
              ]}
            />
          </div>
          <div className="mk-card relative p-6 pt-12 sm:p-7 sm:pt-14">
            <p className="absolute -top-5 left-5 sm:-left-4">
              <Sticker tone="violet" rotate={-8}>
                Early Beta
              </Sticker>
            </p>
            <Release manifest={manifest} />
            <BetaNote className="mt-5 border-t mk-hair pt-4" />
          </div>
        </div>
      </HeaderCard>

      <Card id="synology" aria-labelledby="synology-title" className="scroll-mt-20">
        <SectionHeading
          id="synology-title"
          eyebrow="Synology"
          title={
            <>
              Install it from <Mark kind="squiggle">Package Center</Mark>.
            </>
          }
          lede="DSM 7.2 or later. Folevi keeps its data in a shared folder you pick, so your snapshots cover it."
        />
        <div className="mt-10 grid gap-10 lg:grid-cols-2 [&>*]:min-w-0">
          <div>
            <PlatformTitle name="Package source" detail="updates in Package Center" />
            <p className="mt-2 mk-text-body text-ink">Add it under Settings, then Package Sources. Or download a package and use Manual Install.</p>
            {hasSynology ? (
              <CopyLine className="mt-4" value={SYNOLOGY_PACKAGE_SOURCE_URL} label="Folevi’s Synology package source" />
            ) : (
              <p className="mt-4 flex items-center gap-3 mk-text-small text-muted">
                Package source <ComingSoon />
              </p>
            )}
            <WhichChip where="In DSM, open Control Panel, then Info Center. The CPU line names your processor." />
          </div>
          <ChipDownloads manifest={manifest} platform="synology" product="Folevi Server for Synology" />
        </div>
      </Card>

      <Card tint id="linux" aria-labelledby="linux-title" className="scroll-mt-20">
        <SectionHeading
          id="linux-title"
          eyebrow="Linux"
          title={
            <>
              On any <Mark>Linux</Mark> server.
            </>
          }
          lede="Packages for Debian and Ubuntu (.deb) and for Fedora, RHEL and openSUSE (.rpm). Folevi Server runs as a system service."
          wide
        />
        {command ? <CopyLine className="mt-8 max-w-[640px]" value={command} label="the install command" /> : null}
        <div className="mt-8 grid gap-3 lg:grid-cols-2 [&>*]:min-w-0">
          <DownloadRow manifest={manifest} platform="deb" arch="x86_64" kind=".deb" product="Folevi Server" />
          <DownloadRow manifest={manifest} platform="deb" arch="aarch64" kind=".deb" product="Folevi Server" />
          <DownloadRow manifest={manifest} platform="rpm" arch="x86_64" kind=".rpm" product="Folevi Server" />
          <DownloadRow manifest={manifest} platform="rpm" arch="aarch64" kind=".rpm" product="Folevi Server" />
        </div>
        {manifest?.dockerImage ? (
          <div className="mt-8 max-w-[640px]">
            <h3 className="mk-text-h4">Container image</h3>
            <CopyLine className="mt-3" value={manifest.dockerImage} label="the container image" />
          </div>
        ) : null}
      </Card>

      {later.length ? (
        <Card aria-labelledby="soon-title">
          <h2 id="soon-title" className="mk-text-h3">
            Coming soon
          </h2>
          <ul className="mt-6 grid gap-3 sm:grid-cols-3">
            {later.map((item) => (
              <li key={item.name} className="mk-card flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="mk-text-h4">{item.name}</p>
                  <p className="mk-text-caption text-muted">{item.detail}</p>
                </div>
                <ComingSoon />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card tint={!later.length} aria-labelledby="requirements-title">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16">
          <SectionHeading id="requirements-title" eyebrow="Requirements" title="What your machine needs." lede="Memory matters most." />
          <dl className="mk-card self-start px-5 mk-text-small">
            {[
              ["Processor", "64-bit Intel or AMD (amd64), or ARM (arm64)"],
              ["Memory", "2 GB free, 4 GB recommended"],
              ["Runs on", "Synology DSM 7.2 or later, Debian, Ubuntu, Fedora, RHEL, openSUSE"],
            ].map(([term, detail], index) => (
              <div key={term} className={cx("grid gap-1 py-4 sm:grid-cols-[110px_1fr] sm:gap-4", index > 0 && "border-t mk-hair")}>
                <dt className="text-muted">{term}</dt>
                <dd className="font-medium text-ink">{detail}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Card>

      <Card tint={Boolean(later.length)} aria-labelledby="connect-title">
        <SectionHeading
          id="connect-title"
          eyebrow="Connect your apps"
          title={
            <>
              Use the normal <Mark kind="circle">Folevi</Mark> apps.
            </>
          }
          lede="Choose Your own server when you sign in, then enter the address or scan the QR code."
        />
        <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {APPS.map(({ icon: AppIcon, name }) => (
            <li key={name} className="mk-card flex items-center gap-3.5 p-4 sm:p-5">
              <span className="mk-tile flex-none">
                <AppIcon size={17} strokeWidth={1.25} aria-hidden="true" />
              </span>
              <h3 className="mk-text-h4">{name}</h3>
            </li>
          ))}
        </ul>
        <div className="mt-8 flex flex-wrap gap-2.5">
          <ButtonLink href={MAC_DOWNLOAD_URL} lead="mac">
            Download for Mac
          </ButtonLink>
          <ButtonLink href={APP_STORE_URL} lead="app-store">
            App Store
          </ButtonLink>
          <ButtonLink href="/downloads" variant="secondary">
            All downloads
          </ButtonLink>
        </div>
      </Card>
    </PageFrame>
  );
}
