import { Check, Minus } from "lucide-react";
import { BetaNote, ComingSoonBadge } from "@/components/marketing/Beta";
import { Card, HeaderCard, PageFrame } from "@/components/marketing/cards";
import { Float, Mark, Sticker } from "@/components/marketing/fun";
import { MacPicture } from "@/components/marketing/home/GetApps";
import { TouchDevicesPicture } from "@/components/marketing/product/TouchDevices";
import { YourFiles } from "@/components/marketing/home/YourFiles";
import { FreeSyncPlaces } from "@/components/marketing/home/SyncPlaces";
import { FaqSection } from "@/components/marketing/parts";
import { SyncPiece } from "@/components/marketing/pieces";
import { JsonLd, pageMetadata, softwareLd, type FaqItem } from "@/components/marketing/seo";
import { PlatformMark, type PlatformMarkName } from "@/components/marketing/PlatformMark";
import { APP_STORE_URL, COMING_SOON_NOTE, IOS_REQUIREMENT, MAC_DOWNLOAD_URL, MAC_REQUIREMENT, WEB_APP_URL } from "@/components/marketing/site";
import { ButtonLink, Eyebrow, SectionHeading, cx } from "@/components/marketing/ui";
import { PRICES, formatPrice } from "@/lib/plans";

export const metadata = pageMetadata({
  title: "Folevi apps for Mac, iPhone and iPad: free, no account",
  description:
    "Get Folevi for Mac, iPhone and iPad, free with every feature and no account. Your notes sync through iCloud Drive, Dropbox or Google Drive and work offline.",
  path: "/apps",
});

const CRUMBS = [
  { name: "Home", path: "/" },
  { name: "Apps", path: "/apps" },
];

/** The two ways to use the apps, from the first screen they show (docs/LOCAL_MODE_PLAN.md). */
const MODES: Array<{ label: string; local: boolean | string; cloud: boolean | string }> = [
  { label: "Price", local: "Free forever", cloud: `Free plan, or from ${formatPrice(PRICES.core.month)} a month` },
  { label: "Account", local: "None", cloud: "A Folevi account" },
  { label: "Where notes live", local: "iCloud Drive, Dropbox, Google Drive, any folder or this device", cloud: "Folevi Cloud, synced to every device" },
  { label: "Mac, iPhone and iPad apps", local: true, cloud: true },
  { label: "Works offline", local: true, cloud: true },
  { label: "Docs, tasks, databases, themes, Foli DNA", local: true, cloud: true },
  { label: "Foli AI", local: "Your own AI key, or Apple’s on-device model", cloud: "Foli AI credits on every device" },
  { label: "The web app", local: false, cloud: true },
  { label: "Share, comment and edit together", local: false, cloud: true },
  { label: "Public pages and workspaces", local: false, cloud: true },
];

const MAC_POINTS = [
  "Quick Add from any app (⌥Space)",
  "Windows, tabs and split view",
  "Spotlight, Shortcuts and the Share menu",
  "Import from Apple Notes",
];
const IOS_POINTS = [
  "Widgets, including the Lock Screen",
  "Save to Folevi from any app",
  "Siri, Shortcuts and Spotlight",
  "A document scanner",
];
/** The paused apps (owner, 2026-11-28), shown as Coming soon with no download. */
const COMING_SOON: Array<{ name: string; mark: PlatformMarkName }> = [
  { name: "Android", mark: "android" },
  { name: "Windows", mark: "windows" },
  { name: "Linux", mark: "linux" },
];

const FAQS: FaqItem[] = [
  {
    q: "Are the apps free?",
    a: `Yes. Choose Keep notes on my devices when the app opens and the whole workspace (docs, tasks, databases and themes) is free forever on your Mac, iPhone and iPad: no account, no trial and no limit on notes. ${COMING_SOON_NOTE}`,
  },
  {
    q: "Can I sign in to my Folevi account in the apps?",
    a: "Yes. Choose Sign in to Folevi instead, and the apps open your Folevi Cloud notes, with sharing, workspaces and Foli AI credits from your plan.",
  },
  {
    q: "How do I sync without an account?",
    a: "Keep your library in iCloud Drive, Dropbox or Google Drive, and it appears on every device signed in to that account. Any other synced folder works too.",
  },
  {
    q: "Can I switch later?",
    a: "Yes, both ways. Sign in to move a library on your devices to Folevi Cloud, or export your account’s notes into a folder and keep them on your devices.",
  },
  {
    q: "Why is the Mac app not on the Mac App Store?",
    a: "Folevi for Mac is downloaded from folevi.com, signed and notarized by Apple, and it updates itself. The iPhone and iPad app is on the App Store.",
  },
  {
    q: "What do the apps need?",
    a: `Folevi for Mac needs ${MAC_REQUIREMENT}, on Apple silicon or Intel. Folevi for iPhone and iPad needs ${IOS_REQUIREMENT}. The web app runs in Chrome, Safari, Edge and Firefox. ${COMING_SOON_NOTE}`,
  },
];

function Cell({ value }: { value: boolean | string }) {
  if (value === true) return <Check size={18} aria-label="Yes" className="text-(--mk-violet-ink)" />;
  if (value === false) return <Minus size={18} aria-label="No" className="text-muted" />;
  return <span>{value}</span>;
}

function AppCard({ id, eyebrow, title, lede, points, picture, pictureLabel, actions, requirement, beta = false }: {
  id: string;
  eyebrow: string;
  title: React.ReactNode;
  lede: string;
  points: string[];
  picture?: React.ReactNode;
  /** Describes the picture for assistive tech. */
  pictureLabel?: string;
  actions: React.ReactNode;
  requirement: React.ReactNode;
  /** Still in beta (lib/beta.ts): the Beta badge and its note above the downloads. */
  beta?: boolean;
}) {
  return (
    <Card id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20">
      <div className={picture ? "grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:items-center lg:gap-16" : "grid gap-10"}>
        <div>
          <SectionHeading id={`${id}-title`} eyebrow={eyebrow} title={title} lede={lede} />
          <ul className="mt-7 grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
            {points.map((p) => (
              <li key={p} className="mk-text-body flex gap-2.5">
                <Check size={16} aria-hidden="true" className="mt-0.5 flex-none text-(--mk-violet-ink)" />
                {p}
              </li>
            ))}
          </ul>
          {beta ? <BetaNote badge className="mt-7" /> : null}
          <div className={cx(beta ? "mt-4" : "mt-8", "flex flex-wrap gap-2.5")}>{actions}</div>
          <div className="mk-text-caption mt-4 text-muted">{requirement}</div>
        </div>
        {picture ? (
          <div role="img" aria-label={pictureLabel} className="mk-mini-stage flex items-center justify-center" style={{ height: 300 }}>
            <div aria-hidden="true" className="contents">
              {picture}
            </div>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

export default function AppsPage() {
  return (
    <>
      <JsonLd data={softwareLd()} />
      <PageFrame>
        <HeaderCard crumbs={CRUMBS}>
          <Float depth={0.05} className="right-[4%] top-6 max-xl:hidden [--tilt:4deg]">
            <SyncPiece label="Saved to iCloud Drive" />
          </Float>
          <div className="pointer-events-none absolute bottom-10 right-[8%] z-10 hidden lg:block">
            <Sticker tone="violet" rotate={7}>
              Free forever. No account.
            </Sticker>
          </div>
          <Eyebrow>Folevi apps</Eyebrow>
          <h1 className="mk-text-h1 mt-5 max-w-[15ch]">
            Folevi on your Mac, iPhone and <Mark>iPad.</Mark>
          </h1>
          <p className="mk-text-lead mt-6 max-w-[56ch]">Every feature, free, with no account. Your notes sync through a drive you already use.</p>
          <FreeSyncPlaces className="mt-6" />
          <div className="mt-8 flex flex-wrap gap-2.5">
            <ButtonLink href={MAC_DOWNLOAD_URL} lead="mac" size="lg">
              Download for Mac
            </ButtonLink>
            <ButtonLink href={APP_STORE_URL} lead="app-store" size="lg">
              Get it on the App Store
            </ButtonLink>
            <ButtonLink href={WEB_APP_URL} variant="secondary" size="lg">
              Open the web app
            </ButtonLink>
          </div>
        </HeaderCard>

        <Card aria-labelledby="modes-title">
          <SectionHeading
            id="modes-title"
            eyebrow="Two ways to use them"
            title={
              <>
                Keep notes on your devices, or <Mark kind="squiggle">sign in</Mark>.
              </>
            }
            lede="The apps ask once, when they first open. You can switch later."
          />
          <div className="mt-8 overflow-x-auto">
            <table className="mk-text-small w-full min-w-[560px] border-collapse text-left">
              <thead>
                <tr className="border-b mk-hair">
                  <th scope="col" className="py-3 pr-4 font-medium text-muted">
                    <span className="sr-only">Feature</span>
                  </th>
                  <th scope="col" className="mk-text-label w-[34%] py-3 pr-4 text-(--color-heading)">Keep notes on my devices</th>
                  <th scope="col" className="mk-text-label w-[34%] py-3 text-(--color-heading)">Sign in to Folevi</th>
                </tr>
              </thead>
              <tbody>
                {MODES.map((row, i) => (
                  <tr key={row.label} className={cx(i > 0 && "border-t mk-hair")}>
                    <th scope="row" className="py-3 pr-4 font-medium text-(--color-heading)">
                      {row.label}
                    </th>
                    <td className="py-3 pr-4 text-muted">
                      <Cell value={row.local} />
                    </td>
                    <td className="py-3 text-muted">
                      <Cell value={row.cloud} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <AppCard
          id="mac"
          eyebrow="For Mac"
          title={
            <>
              A Mac app that feels <Mark>at home</Mark>.
            </>
          }
          lede="Native windows, the menu bar and the keyboard shortcuts you expect."
          points={MAC_POINTS}
          picture={<MacPicture />}
          pictureLabel="Folevi for Mac with a note open"
          actions={
            <>
              <ButtonLink href={MAC_DOWNLOAD_URL} lead="mac">
                Download for Mac
              </ButtonLink>
              <ButtonLink href="/mac" variant="secondary">
                More about the Mac app
              </ButtonLink>
            </>
          }
          requirement={`${MAC_REQUIREMENT}, Apple silicon or Intel. Signed and notarized by Apple.`}
        />

        <AppCard
          id="iphone-ipad"
          eyebrow="For iPhone and iPad"
          title={
            <>
              Your workspace, everywhere you <Mark>go.</Mark>
            </>
          }
          lede="The same workspace, with widgets and the Share sheet."
          points={IOS_POINTS}
          picture={<TouchDevicesPicture />}
          pictureLabel="Folevi on an iPad, with the sidebar, tabs along the top and All notes with Filter notes, and on an iPhone, with All notes, Filter notes and the tab bar"
          actions={
            <ButtonLink href={APP_STORE_URL} lead="app-store">
              Get it on the App Store
            </ButtonLink>
          }
          requirement={`${IOS_REQUIREMENT}.`}
        />

        <Card id="coming-soon" aria-labelledby="coming-soon-title" className="scroll-mt-20">
          <SectionHeading
            id="coming-soon-title"
            eyebrow="Android, Windows and Linux"
            title={
              <>
                Coming <Mark>soon.</Mark>
              </>
            }
            lede="Until then, the web app runs in any browser."
          />
          <ul className="mt-7 flex flex-wrap gap-3">
            {COMING_SOON.map((p) => (
              <li key={p.name} className="mk-card mk-text-small flex items-center gap-3 px-4 py-3 font-medium text-(--color-heading)">
                <PlatformMark name={p.mark} size={20} className="shrink-0" />
                {p.name}
                <ComingSoonBadge />
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap gap-2.5">
            <ButtonLink href={WEB_APP_URL} variant="secondary">
              Open the web app
            </ButtonLink>
          </div>
        </Card>
        <Card tint aria-labelledby="server-title">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-end lg:gap-16">
            <div>
              <SectionHeading
                id="server-title"
                eyebrow="Folevi Server"
                title={
                  <>
                    Or run Folevi on your own <Mark>NAS.</Mark>
                  </>
                }
                lede="Run Folevi Server on a Synology NAS or a Linux server, and sign in to it from every Folevi app."
              />
              <BetaNote badge className="mt-5" />
            </div>
            <div className="flex flex-wrap gap-2.5">
              <ButtonLink href="/server" variant="secondary" icon="arrow-right">
                Get Folevi Server
              </ButtonLink>
            </div>
          </div>
        </Card>

        <YourFiles />

        <FaqSection faqs={FAQS} path="/apps" collapsed />
      </PageFrame>
    </>
  );
}
