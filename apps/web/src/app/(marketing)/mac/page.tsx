import { Icon, type IconName } from "@/components/marketing/icons";
import { MacMenuBar } from "@/components/marketing/mac/MacMenuBar";
import { ShortcutTable } from "@/components/marketing/mac/ShortcutTable";
import { AppWindow, READING_NOTE, artById, artThumb } from "@/components/marketing/product/Replica";
import { JsonLd, pageMetadata, softwareLd } from "@/components/marketing/seo";
import { APP_STORE_URL, IOS_REQUIREMENT, MAC_DOWNLOAD_URL, MAC_REQUIREMENT, SIGN_UP_URL, WEB_APP_URL } from "@/components/marketing/site";
import { LibraryPlaces } from "@/components/marketing/mac/LibraryPlaces";
import { Card, HeaderCard, PageFrame } from "@/components/marketing/cards";
import { ButtonLink, Eyebrow, SectionHeading, cx } from "@/components/marketing/ui";
import { Float, Hand, Mark, Sticker } from "@/components/marketing/fun";
import { KeysPiece, SyncPiece } from "@/components/marketing/pieces";

export const metadata = pageMetadata({
  title: "Folevi for Mac: a free notes app with iCloud sync",
  description: `Folevi for Mac is a free native workspace for notes, docs and tasks. Sync through iCloud Drive, Dropbox or Google Drive without an account. ${MAC_REQUIREMENT}.`,
  path: "/mac",
});

const features: Array<{ icon: IconName; title: string }> = [
  { icon: "keyboard", title: "Keyboard first" },
  { icon: "offline", title: "Offline by design" },
  { icon: "window", title: "As many windows as you need" },
  { icon: "mail", title: "Notifications and a Dock badge" },
  { icon: "finder", title: "Drag from Finder" },
  { icon: "sparkle", title: "Quick Add from any app" },
  { icon: "export", title: "Import everything from Apple Notes" },
  { icon: "check", title: "Spell check and Tab prediction" },
  { icon: "page", title: "Float a note above other windows" },
];

export default function MacPage() {
  const art = artById("art-39");
  return (
    <>
      <JsonLd data={softwareLd()} />
      <PageFrame art="art-39">
        <HeaderCard>
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-end lg:gap-16">
            <div>
              <Eyebrow>Folevi for Mac</Eyebrow>
              <h1 className="mk-text-h1 mt-5 max-w-[13ch]">
                Folevi, in a window of <Mark>its own</Mark>.
              </h1>
              <p className="mk-text-lead mt-6 max-w-[50ch]">
                Docs, tasks and databases in a native Mac app. It’s free, needs no account and syncs through your own drive.
              </p>
            </div>
            <div className="mk-card relative p-6 pt-12 sm:p-7 sm:pt-14">
              <p className="absolute -top-5 left-5 sm:-left-4">
                <Sticker tone="violet" rotate={-8} className="mk-text-h4 px-5 py-2.5">
                  Free
                </Sticker>
              </p>
              <p className="mk-text-body text-muted">Drag Folevi to Applications. It updates itself.</p>
              <div className="mt-6 flex flex-wrap gap-2.5">
                <ButtonLink href={MAC_DOWNLOAD_URL} lead="mac">
                  Download for Mac
                </ButtonLink>
                <ButtonLink href={WEB_APP_URL} variant="secondary">
                  Open the web app
                </ButtonLink>
              </div>
              <p className="mk-text-caption mt-5 text-muted">{MAC_REQUIREMENT}, Apple silicon or Intel.</p>
            </div>
          </div>
          <Float depth={0.14} delay={300} className="right-[5%] top-5 hidden xl:block [--tilt:4deg]">
            <KeysPiece keys={["⌥", "Space"]} label="Quick Add" />
          </Float>
        </HeaderCard>
        <Card as="div" inner="p-4 sm:p-5">
          <div className="mk-stage p-4 pb-12 sm:p-8 sm:pb-14" style={{ ["--stage-art" as string]: artThumb(art) }}>
            <MacMenuBar initial="File" />
            <AppWindow
              art={art}
              note={READING_NOTE}
              sidebar="main"
              chrome="mac"
              active={null}
              label="Folevi for Mac: the sidebar with Home, Drafts, Tasks and folders, and a note called Reading list open in a tab."
              className="mt-4 h-[420px] sm:mt-6 sm:h-[580px]"
            />
          </div>
        </Card>

        <Card tint aria-labelledby="why-title" className="relative">
          <Float depth={0.12} className="right-[10%] top-24 hidden xl:block [--tilt:3deg]">
            <SyncPiece label="Saved on this Mac" />
          </Float>
          <SectionHeading
            id="why-title"
            eyebrow="What it adds"
            title={
              <>
                Everything on the web, plus <Mark kind="circle">more</Mark>.
              </>
            }
            lede="Your notes live on your Mac, so nothing waits on the network."
          />
          <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => (
              <li key={feature.title} className="mk-card flex items-center gap-3.5 p-4 sm:p-5">
                <span className="mk-tile flex-none">
                  <Icon name={feature.icon} size={17} />
                </span>
                <h3 className="mk-text-h4">{feature.title}</h3>
              </li>
            ))}
          </ul>
        </Card>

        <Card aria-labelledby="local-title">
          <div className="grid gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-center lg:gap-16">
            <div className="relative">
              <SectionHeading
                id="local-title"
                eyebrow="No account"
                title={
                  <>
                    Synced through <Mark kind="squiggle">your</Mark> drive.
                  </>
                }
                lede="Choose Keep notes on my devices when Folevi opens. Each note is a file, and Folevi’s servers never see it."
              />
            </div>
            <LibraryPlaces className="mx-auto w-full max-w-[420px]" />
          </div>
        </Card>

        <Card tint aria-labelledby="glass-title">
          <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
            <div className="relative">
              <SectionHeading id="glass-title" eyebrow="On your Mac" title="A clean window and a menu bar icon." />
              <p className="mk-text-lead mt-4 max-w-[54ch]">The page gets the whole window. The menu bar icon has Quick Add, recent notes and sync status.</p>
            </div>
            <div className="relative self-center">
              <h3 className="mk-text-label text-muted">System requirements</h3>
              <dl className="mk-card mk-text-small mt-4 px-5">
                {[
                  ["macOS", MAC_REQUIREMENT],
                  ["Mac", "Apple silicon or Intel"],
                  ["Account", "Not needed"],
                  ["Download", "Free, from this page. Updates install themselves"],
                ].map(([term, detail], index) => (
                  <div key={term} className={cx("grid gap-1 py-4 sm:grid-cols-[110px_1fr] sm:gap-4", index > 0 && "border-t mk-hair")}>
                    <dt className="text-muted">{term}</dt>
                    <dd className="font-medium text-ink">{detail}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </Card>

        <Card aria-labelledby="keys-title">
          <div className="grid gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
            <div className="lg:sticky lg:top-12 lg:self-start">
              <SectionHeading
                id="keys-title"
                eyebrow="Keyboard"
                title={
                  <>
                    Hands stay on the <Mark kind="squiggle">keys</Mark>.
                  </>
                }
                lede="Most of these work on the web too. ⌘N, ⇧⌘N and ⌥Space are Mac only."
              />
              <div aria-hidden="true" className="pointer-events-none mt-12 hidden pl-16 xl:block">
                <Hand rotate={-5} arrow="up-left">
                  try ⌥Space first
                </Hand>
              </div>
            </div>
            <div className="mk-card p-5 sm:p-7">
              <ShortcutTable caption="Keyboard shortcuts in Folevi for Mac" />
            </div>
          </div>
        </Card>

        <Card tint aria-labelledby="ios-title">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-end lg:gap-16">
            <SectionHeading
              id="ios-title"
              eyebrow="Also on iPhone and iPad"
              title={
                <>
                  The same library in your <Mark>pocket</Mark>.
                </>
              }
              lede="Free on the App Store, with no account. Keep your library in iCloud Drive, Dropbox or Google Drive and it’s on every device."
            />
            <div>
              <div className="flex flex-wrap gap-2.5">
                <ButtonLink href={APP_STORE_URL} lead="app-store">
                  Get it on the App Store
                </ButtonLink>
                <ButtonLink href="/apps" variant="secondary">
                  All the apps
                </ButtonLink>
              </div>
              <p className="mk-text-caption mt-4 text-muted">{IOS_REQUIREMENT}.</p>
            </div>
          </div>
        </Card>

        <Card aria-labelledby="web-title">
          <SectionHeading
            align="center"
            id="web-title"
            eyebrow="Also on the web"
            title={
              <>
                The same workspace in <Mark kind="squiggle">any browser</Mark>.
              </>
            }
            lede="With a Folevi Cloud account, the same notes open in any browser and you can invite your team."
          />
          <div className="mx-auto mt-12 max-w-[1080px]">
            <AppWindow
              art={artById("art-03")}
              label="Folevi on the web: the page sidebar with the note’s table of contents, and a note called Seed library in the Irises theme."
              className="h-[440px] sm:h-[560px]"
            />
          </div>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <ButtonLink href={SIGN_UP_URL} icon="arrow-right" size="lg">
              Start writing
            </ButtonLink>
          </div>
        </Card>
      </PageFrame>
    </>
  );
}
