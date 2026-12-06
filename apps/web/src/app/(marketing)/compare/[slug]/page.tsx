import Link from "next/link";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { COMPETITORS, FOLEVI_ROWS, TRIAL_LINE, checkedRange, comparePath, competitorBySlug, trademarkLine, type Competitor } from "@/components/marketing/content/compare";
import { Card, HeaderCard, PageFrame } from "@/components/marketing/cards";
import { FaqSection, LinkCard, SignUpPanel } from "@/components/marketing/parts";
import { JsonLd, pageMetadata } from "@/components/marketing/seo";
import { SIGN_UP_URL, absoluteUrl, formatDay } from "@/components/marketing/site";
import { SyncPlacesRow } from "@/components/marketing/SyncMarks";
import { CompetitorLogo } from "@/components/marketing/CompetitorLogos";
import { FoleviLogo } from "@/components/brand/FoleviMark";
import { ButtonLink, Eyebrow, container, cx } from "@/components/marketing/ui";

export const dynamicParams = false;

export function generateStaticParams() {
  return COMPETITORS.map((x) => ({ slug: x.slug }));
}

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params) {
  const competitor = competitorBySlug((await params).slug);
  if (!competitor) return {};
  return pageMetadata({ title: competitor.title, description: competitor.description, path: comparePath(competitor.slug), absoluteTitle: true, ogImage: "segment" });
}

function webPageLd(competitor: Competitor): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: competitor.h1,
    description: competitor.description,
    url: absoluteUrl(comparePath(competitor.slug)),
    dateModified: competitor.updated,
    isPartOf: { "@type": "WebSite", name: "Folevi", url: absoluteUrl("/") },
    about: [
      { "@type": "SoftwareApplication", name: "Folevi", applicationCategory: "ProductivityApplication", operatingSystem: "macOS 26, iOS 26, iPadOS 26, Web" },
      { "@type": "SoftwareApplication", name: competitor.name, applicationCategory: "ProductivityApplication" },
    ],
  };
}

/** "on 30 September 2026", or "between 30 September 2026 and 6 November 2026" when sources were checked on different days. */
function CheckedDays({ competitor }: { competitor: Competitor }) {
  const { first, last } = checkedRange(competitor.sources);
  if (first === last) {
    return (
      <>
        on <time dateTime={first}>{formatDay(first)}</time>
      </>
    );
  }
  return (
    <>
      between <time dateTime={first}>{formatDay(first)}</time> and <time dateTime={last}>{formatDay(last)}</time>
    </>
  );
}

/** The comparison table: one row per fact, a plain value per product, and the sources for the other one. */
function CompareTable({ competitor }: { competitor: Competitor }) {
  const number = (id: string) => competitor.sources.findIndex((s) => s.id === id) + 1;
  const sourceNumbers = (ids: string[]) => {
    const numbers = ids.map(number).filter((x) => x > 0);
    return numbers.length ? (
      <sup className="mk-text-caption ml-0.5 whitespace-nowrap font-medium text-muted">
        <span className="sr-only"> Sources: </span>
        {numbers.join(", ")}
      </sup>
    ) : null;
  };
  return (
    <>
      {/* Phones: one card per fact, both products stacked, so neither column scrolls out of view. */}
      <dl className="mk-card px-5 sm:hidden">
        {competitor.rows.map((row, i) => (
          <div key={row.key} className={cx("py-4", i > 0 && "border-t mk-hair")}>
            <dt className="mk-text-h4">{FOLEVI_ROWS[row.key].label}</dt>
            <dd className="mk-text-small mt-2 grid gap-2.5">
              <p>
                <span className="mk-caps block">Folevi</span>
                {FOLEVI_ROWS[row.key].value}
              </p>
              <p>
                <span className="mk-caps block">{competitor.name}</span>
                {row.them}
                {sourceNumbers(row.sources)}
              </p>
            </dd>
          </div>
        ))}
      </dl>
      <CompareTableWide competitor={competitor} sourceNumbers={sourceNumbers} />
    </>
  );
}

function CompareTableWide({ competitor, sourceNumbers }: { competitor: Competitor; sourceNumbers: (ids: string[]) => ReactNode }) {
  return (
    <div className="mk-table-card overflow-x-auto max-sm:hidden" role="region" aria-label={`Folevi and ${competitor.name} compared`} tabIndex={0}>
      <table className="min-w-[560px]">
        <caption className="sr-only">
          Folevi and {competitor.name} compared. {competitor.name}’s details are from its website, checked <CheckedDays competitor={competitor} />; the numbers after each one point to the sources below.
        </caption>
        <thead>
          <tr>
            <th scope="col" className="w-[24%]">
              <span className="sr-only">Feature</span>
            </th>
            <th scope="col" className="w-[38%]">
              Folevi
            </th>
            <th scope="col" className="w-[38%]">
              {competitor.name}
            </th>
          </tr>
        </thead>
        <tbody>
          {competitor.rows.map((row) => (
            <tr key={row.key}>
              <th scope="row" className="font-semibold text-(--color-heading)">
                {FOLEVI_ROWS[row.key].label}
              </th>
              <td>{FOLEVI_ROWS[row.key].value}</td>
              <td>
                {row.them}
                {sourceNumbers(row.sources)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One side of "Who should pick which": a short list, one reason per line. */
function PickCard({ title, items, accent = false, children }: { title: string; items: string[]; accent?: boolean; children?: ReactNode }) {
  return (
    <div className={cx("rounded-panel border mk-hair p-6", accent ? "bg-[color-mix(in_oklab,var(--mk-violet)_9%,var(--color-surface))]" : "bg-(--color-surface)")}>
      <h3 className="mk-text-h4">{title}</h3>
      <ul className="mt-4 space-y-3">
        {items.map((item) => (
          <li key={item} className="mk-text-body flex gap-2.5">
            <Check size={18} strokeWidth={1.25} aria-hidden="true" className="mt-1 flex-none text-(--mk-violet-strong)" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}

/** A card of the comparison: the prose styles at a readable measure. */
const proseCard = "mk-box mk-prose min-w-0 px-5 py-8 sm:px-10 sm:py-10 lg:px-14 lg:py-12 [&>*]:max-w-[760px]";

export default async function ComparePage({ params }: Params) {
  const competitor = competitorBySlug((await params).slug);
  if (!competitor) notFound();
  const path = comparePath(competitor.slug);
  const others = COMPETITORS.filter((x) => x.slug !== competitor.slug).slice(0, 3);
  const toc = [
    { id: "at-a-glance", label: "At a glance" },
    { id: "who-should-pick", label: "Who should pick which" },
    { id: "switching", label: `Moving from ${competitor.name}` },
    { id: "faq-title", label: "Questions" },
    { id: "sources", label: "Sources" },
  ];

  return (
    <>
      <JsonLd data={webPageLd(competitor)} />
      <PageFrame>
        <HeaderCard
          crumbs={[
            { name: "Home", path: "/" },
            { name: "Compare", path: "/compare" },
            { name: competitor.h1, path },
          ]}
        >
          <Eyebrow>Compare</Eyebrow>
          {/* The two logos side by side; the h1 below names both, so they are hidden from screen readers. */}
          <div aria-hidden="true" className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
            <FoleviLogo height={30} title={null} className="flex-none text-(--color-heading)" />
            <span className="mk-text-small text-muted">vs</span>
            <CompetitorLogo slug={competitor.slug} height={28} decorative />
          </div>
          <h1 className="mk-text-h1 mt-4 max-w-[20ch]">{competitor.h1}</h1>
          <p className="mk-text-lead mt-5 max-w-[62ch]">{competitor.intro}</p>
          <div className="mt-8 flex flex-wrap items-center gap-2.5">
            <ButtonLink href={SIGN_UP_URL} icon="arrow-right" size="lg">
              Try Folevi free
            </ButtonLink>
            <ButtonLink href="/pricing" variant="secondary" size="lg">
              See pricing
            </ButtonLink>
          </div>
          <p className="mk-text-caption mt-4 text-muted">
            {competitor.name}’s details checked <CheckedDays competitor={competitor} />. Updated <time dateTime={competitor.updated}>{formatDay(competitor.updated)}</time>.
          </p>
        </HeaderCard>

        <div className={cx(container, "grid gap-(--mk-stack-gap) xl:grid-cols-[260px_minmax(0,1fr)]")}>
          <nav aria-label="On this page" className="mk-box self-start px-3 py-4 xl:sticky xl:top-8">
            <p className="mk-caps px-2.5 pb-2 xl:pl-3.5">On this page</p>
            <ol className="flex flex-wrap gap-1 mk-hair xl:block xl:space-y-0.5 xl:border-l">
              {toc.map((item) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    className="flex min-h-11 items-center rounded-chip px-2.5 py-1 mk-text-small text-muted transition-colors duration-150 hover:bg-(--color-surface-sunken) hover:text-(--color-heading) max-xl:bg-(--color-surface-sunken) xl:-ml-px xl:min-h-8 xl:rounded-l-none xl:border-l xl:border-transparent xl:pl-3.5 xl:hover:border-(--color-heading)"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="min-w-0 space-y-(--mk-stack-gap)">
            <section aria-labelledby="at-a-glance" className={proseCard}>
              <h2 id="at-a-glance">At a glance</h2>
              <CompareTable competitor={competitor} />
            </section>

            <section aria-labelledby="who-should-pick" className="mk-box min-w-0 px-5 py-8 sm:px-10 sm:py-10 lg:px-14 lg:py-12">
              <h2 id="who-should-pick" className="mk-text-h3">
                Who should pick which
              </h2>
              <div className="mt-6 grid gap-4 md:grid-cols-2">
                <PickCard title="Pick Folevi if" items={competitor.pickFolevi} accent>
                  <SyncPlacesRow size={18} className="mt-5" />
                </PickCard>
                <PickCard title={`Pick ${competitor.name} if`} items={competitor.pickThem} />
              </div>
            </section>

            <section aria-labelledby="switching" className={proseCard}>
              <h2 id="switching">Moving from {competitor.name}</h2>
              {competitor.switching}
              <p>
                Step by step, with every format Folevi reads: <Link href="/help-center/import-and-export">Import and export</Link> in the Help Center.
              </p>
            </section>

            <FaqSection faqs={competitor.faq} path={path} bare />

            <section aria-labelledby="sources" className={proseCard}>
              <h2 id="sources">Sources</h2>
              <p>
                {competitor.name}’s details come from its own website, checked <CheckedDays competitor={competitor} />. Each source below shows the day it was checked. Folevi’s come from our <Link href="/pricing">pricing</Link>, <Link href="/features">features</Link> and <Link href="/help-center">Help Center</Link>.
              </p>
              <ol className="mk-text-small">
                {competitor.sources.map((s) => (
                  <li key={s.id} id={`source-${s.id}`}>
                    <a href={s.url} rel="noopener">
                      {s.title}
                    </a>
                    <span className="text-muted">, checked {formatDay(s.checked)}</span>
                  </li>
                ))}
              </ol>
              <p className="mk-text-caption text-muted">
                Prices and features of other products are from their public websites on the days shown and may have changed since. {trademarkLine(competitor.trademarks)} If something here is out of date, <Link href="/support">tell us</Link> and we’ll fix it.
              </p>
            </section>
          </div>
        </div>

        <Card aria-labelledby="more-title">
          <h2 id="more-title" className="mk-text-h2">
            More comparisons
          </h2>
          <ul className="mt-8 grid gap-4 md:grid-cols-3">
            {others.map((x) => (
              <li key={x.slug}>
                <LinkCard href={comparePath(x.slug)} title={x.h1} body={x.summary} />
              </li>
            ))}
          </ul>
          <p className="mk-text-small mt-6 text-muted">
            <Link href="/compare" className="mk-link">
              All comparisons
            </Link>
          </p>
        </Card>

        <SignUpPanel body={TRIAL_LINE} secondary={{ label: "See pricing", href: "/pricing" }} />
      </PageFrame>
    </>
  );
}
