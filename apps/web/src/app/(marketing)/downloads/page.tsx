import { BetaBadge, BetaNote } from "@/components/marketing/Beta";
import { Card, HeaderCard, PageFrame } from "@/components/marketing/cards";
import { DownloadsBar } from "@/components/marketing/DownloadsBar";
import { PlatformMark, type PlatformMarkName } from "@/components/marketing/PlatformMark";
import { pageMetadata } from "@/components/marketing/seo";
import { APP_STORE_URL, IOS_REQUIREMENT, MAC_DOWNLOAD_URL, MAC_REQUIREMENT, SERVER_COMING_SOON_NOTE, WEB_APP_URL } from "@/components/marketing/site";
import { Eyebrow, cx } from "@/components/marketing/ui";

export const metadata = pageMetadata({
  title: "Download Folevi for Mac, iPhone, iPad and the web",
  description: "Download the free Folevi apps for Mac, iPhone and iPad, or open the web app in any browser.",
  path: "/downloads",
});

const CRUMBS = [
  { name: "Home", path: "/" },
  { name: "Downloads", path: "/downloads" },
];

/** One download. `links`, when set, are its buttons (one per kind of PC); otherwise `href` and `action`. */
type Item = { name: string; detail: string; href?: string; action: string; links?: Array<{ label: string; href: string; describe: string }> };
/** `beta`: still in beta (lib/beta.ts): a Beta badge by the title and the Beta note under the list. */
type Platform = { id: string; title: string; mark: PlatformMarkName; note?: string; beta?: boolean; items: Item[] };

/**
 * A paused app's section (Android, Windows and Linux, owner 2026-11-28): one row with the muted "Coming soon"
 * chip and no link. Their download links stay in site.ts for when they come back.
 */
function comingSoon(id: string, mark: PlatformMarkName, title: string, detail: string): Platform {
  return { id, mark, title, items: [{ name: `Folevi for ${title}`, detail, action: "Coming soon" }] };
}

/** Every download Folevi offers, one row each, then the paused apps. Links come from components/marketing/site.ts. */
function platforms(): Platform[] {
  return [
  {
    id: "mac",
    mark: "apple",
    title: "Mac",
    note: `${MAC_REQUIREMENT}. Notarized by Apple, and it updates itself.`,
    items: [{ name: "Folevi for Mac", detail: "Apple silicon and Intel (.dmg)", href: MAC_DOWNLOAD_URL, action: "Download" }],
  },
  {
    id: "iphone-ipad",
    mark: "apple",
    title: "iPhone and iPad",
    note: `${IOS_REQUIREMENT}.`,
    items: [{ name: "Folevi for iPhone and iPad", detail: "On the App Store", href: APP_STORE_URL, action: "App Store" }],
  },
  {
    id: "web",
    mark: "web",
    title: "Web",
    note: "Nothing to install.",
    items: [{ name: "Folevi on the web", detail: "Chrome, Safari, Edge and Firefox", href: WEB_APP_URL, action: "Open" }],
  },
  {
    id: "server",
    mark: "server",
    title: "Folevi Server",
    // Paused (owner, 2026-12-15): no packages are offered. serverItems() stays for when it comes back.
    note: SERVER_COMING_SOON_NOTE,
    items: [{ name: "Folevi Server", detail: "Linux and Synology NAS", action: "Coming soon" }],
  },
  comingSoon("windows", "windows", "Windows", "Arm, Intel and AMD PCs"),
  comingSoon("linux", "linux", "Linux", "AppImage, .deb and .rpm"),
  comingSoon("android", "android", "Android", "Phones and tablets"),
  ];
}

export default function DownloadsPage() {
  const PLATFORMS = platforms();
  return (
    <PageFrame>
      <HeaderCard crumbs={CRUMBS}>
        <Eyebrow>Downloads</Eyebrow>
        <h1 className="mk-text-h1 mt-5">Download Folevi.</h1>
        <p className="mk-text-lead mt-5 max-w-[52ch]">The apps are free and need no account.</p>
      </HeaderCard>

      {PLATFORMS.map((p) => (
        <Card key={p.id} id={p.id} aria-labelledby={`${p.id}-title`} className="scroll-mt-20">
          <h2 id={`${p.id}-title`} className="mk-text-h3 flex flex-wrap items-center gap-3">
            <PlatformMark name={p.mark} size={26} className="shrink-0" />
            {p.title}
            {p.beta ? <BetaBadge /> : null}
          </h2>
          <ul className="mt-4">
            {p.items.map((item, i) => (
              <li key={`${item.name}-${item.detail}`} className={cx("flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3", i > 0 && "border-t mk-hair")}>
                <div className="min-w-0">
                  <div className="mk-text-h4">{item.name}</div>
                  <div className="mk-text-small text-muted">{item.detail}</div>
                </div>
                {item.links ? (
                  <div className="flex flex-wrap gap-2">
                    {item.links.map((link) => (
                      <a key={link.href} href={link.href} className="mk-btn mk-btn-primary h-9 px-4 mk-text-small">
                        {link.label}
                        <span className="sr-only"> ({link.describe})</span>
                      </a>
                    ))}
                  </div>
                ) : item.href ? (
                  <a href={item.href} className="mk-btn mk-btn-primary h-9 px-4 mk-text-small">
                    {item.action}
                    <span className="sr-only">
                      {" "}
                      {item.name}, {item.detail}
                    </span>
                  </a>
                ) : (
                  <span className="inline-flex h-9 items-center rounded-control border mk-hair px-4 mk-text-small font-medium text-muted">{item.action}</span>
                )}
              </li>
            ))}
          </ul>
          {p.note ? <p className="mt-3 mk-text-caption text-muted">{p.note}</p> : null}
          {p.beta ? <BetaNote className="mt-2" /> : null}
        </Card>
      ))}
      <DownloadsBar items={PLATFORMS.map(({ id, title, mark, beta }) => ({ id, title, mark, beta }))} />
    </PageFrame>
  );
}
