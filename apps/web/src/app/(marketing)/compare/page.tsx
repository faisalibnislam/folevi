import Link from "next/link";
import { COMPARE_CHECKED, COMPARE_LAST_CHECKED, COMPETITORS, TRIAL_LINE, comparePath, trademarkLine } from "@/components/marketing/content/compare";
import { Card, HeaderCard, PageFrame } from "@/components/marketing/cards";
import { Checks } from "@/components/marketing/Checks";
import { CompareChart } from "@/components/marketing/CompareChart";
import { CompetitorLogo } from "@/components/marketing/CompetitorLogos";
import { LinkCard, SignUpPanel } from "@/components/marketing/parts";
import { JsonLd, pageMetadata } from "@/components/marketing/seo";
import { absoluteUrl, formatDay } from "@/components/marketing/site";
import { SyncPlacesRow } from "@/components/marketing/SyncMarks";
import { Float, Hand, Mark, Sticker } from "@/components/marketing/fun";
import { CursorPiece, SearchPiece } from "@/components/marketing/pieces";
import { Eyebrow } from "@/components/marketing/ui";

export const metadata = pageMetadata({
  title: "Folevi alternatives compared: Notion, Obsidian and more",
  description:
    "Compare Folevi with Notion, Obsidian, Apple Notes, Evernote, Bear, Craft, Anytype and Joplin: prices, sync, encryption, AI and apps, with every fact sourced.",
  path: "/compare",
  ogImage: "segment",
});

function collectionLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Folevi alternatives and comparisons",
    url: absoluteUrl("/compare"),
    hasPart: COMPETITORS.map((x) => ({ "@type": "WebPage", name: x.h1, url: absoluteUrl(comparePath(x.slug)) })),
  };
}

export default function CompareIndexPage() {
  return (
    <>
      <JsonLd data={collectionLd()} />
      <PageFrame>
        <HeaderCard
          crumbs={[
            { name: "Home", path: "/" },
            { name: "Compare", path: "/compare" },
          ]}
        >
          <Float depth={0.14} className="right-[19%] top-[9%] max-xl:hidden [--tilt:-3deg]">
            <SearchPiece query="Folevi or Notion?" />
          </Float>
          <Float depth={0.08} delay={700} className="bottom-[14%] right-[30%] max-xl:hidden">
            <CursorPiece name="You" />
          </Float>
          <div aria-hidden="true" className="pointer-events-none absolute bottom-10 right-[7%] z-10 hidden lg:block">
            <Sticker tone="ink" rotate={-7}>
              Every fact sourced
            </Sticker>
          </div>
          <Eyebrow>Compare</Eyebrow>
          <h1 className="mk-text-h1 mt-5 max-w-[14ch]">
            How Folevi <Mark>compares.</Mark>
          </h1>
          <p className="mk-text-lead mt-6 max-w-[54ch]">Folevi’s Mac, iPhone and iPad apps are free and sync through your own cloud, with no account.</p>
          <SyncPlacesRow className="mt-6" />
        </HeaderCard>
        <Card as="div">
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {COMPETITORS.map((x) => (
              <li key={x.slug}>
                <LinkCard href={comparePath(x.slug)} title={x.h1} body={x.summary} headingLevel="h2" icon={<CompetitorLogo slug={x.slug} height={26} decorative className="h-[26px] align-top" />} />
              </li>
            ))}
          </ul>
        </Card>
        <Card aria-labelledby="side-by-side">
          <h2 id="side-by-side" className="mk-text-h2">
            Side by <Mark kind="squiggle">side</Mark>
          </h2>
          <p className="mk-text-lead mt-4 max-w-[60ch]">Nine apps, one topic per row. Scroll sideways for the rest.</p>
          <div className="mt-12">
            <CompareChart />
          </div>
        </Card>
        <Card tint aria-labelledby="how-we-compare">
          <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
            <div>
              <h2 id="how-we-compare" className="mk-text-h2">
                How we compare
              </h2>
              <p className="mk-text-lead mt-4 max-w-[60ch]">Only facts we could confirm on each maker’s own website.</p>
            </div>
            <div aria-hidden="true" className="relative pb-2 pr-6 max-md:hidden">
              <Hand rotate={-4}>no stars, no rankings</Hand>
            </div>
          </div>
          <Checks
            className="mt-5"
            items={[
              <>Every page lists its sources, with links</>,
              <>“Not listed” means the maker’s website doesn’t say</>,
              <>
                Checked {COMPARE_CHECKED === COMPARE_LAST_CHECKED ? <>on {formatDay(COMPARE_CHECKED)}</> : <>between {formatDay(COMPARE_CHECKED)} and {formatDay(COMPARE_LAST_CHECKED)}</>}. Out of date?{" "}
                <Link href="/support" className="mk-link">
                  Tell us
                </Link>
              </>,
            ]}
          />
          <p className="mk-text-caption mt-6 max-w-[760px] text-muted">{trademarkLine(COMPETITORS.flatMap((x) => x.trademarks).filter((name, i, all) => all.indexOf(name) === i))}</p>
        </Card>
        <SignUpPanel body={TRIAL_LINE} secondary={{ label: "See pricing", href: "/pricing" }} />
      </PageFrame>
    </>
  );
}
