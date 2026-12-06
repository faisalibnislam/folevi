import Link from "next/link";
import { DOC_ARTICLES, LEGACY_DOC_ANCHORS, docBySlug, docPath, docsInSection } from "@/components/marketing/content/docs";
import { LegacyAnchor } from "@/components/marketing/docs/LegacyAnchor";
import { HelpSearch, type HelpSearchItem } from "@/components/marketing/help/HelpSearch";
import { HELP_SECTIONS, helpSection, helpSectionAnchor } from "@/components/marketing/help/sections";
import { Card, HeaderCard, PageFrame } from "@/components/marketing/cards";
import { LinkCard, SignUpPanel } from "@/components/marketing/parts";
import { HelpArticleIcon, HelpSectionIcon } from "@/components/marketing/help/icons";
import { JsonLd, pageMetadata } from "@/components/marketing/seo";
import { absoluteUrl } from "@/components/marketing/site";
import { Float, Mark } from "@/components/marketing/fun";
import { SlashPiece } from "@/components/marketing/pieces";
import { Eyebrow } from "@/components/marketing/ui";

export const metadata = pageMetadata({
  title: "Folevi Help Center: guides for the apps and sync",
  description:
    "Step-by-step Folevi guides: the free Mac, iPhone and iPad apps, sync with iCloud Drive, Dropbox or Google Drive, Folevi Server, the Vault, Foli AI and more.",
  path: "/help-center",
  ogImage: "segment",
});

/** Where a new reader usually starts. */
const START_WITH = ["getting-started", "apps-and-local-notes", "sync-with-icloud-drive", "your-own-server"];

function collectionLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Folevi Help Center",
    url: absoluteUrl("/help-center"),
    hasPart: DOC_ARTICLES.map((a) => ({ "@type": "TechArticle", headline: a.title, url: absoluteUrl(docPath(a.slug)) })),
  };
}

export default function HelpCenterPage() {
  const searchItems: HelpSearchItem[] = DOC_ARTICLES.map((a) => ({
    href: docPath(a.slug),
    title: a.title,
    description: a.description,
    section: helpSection(a.section).title,
    keywords: (a.keywords ?? []).join(" "),
  }));
  const start = START_WITH.map((s) => docBySlug(s)).filter((a) => a !== undefined);

  return (
    <>
      <JsonLd data={collectionLd()} />
      <LegacyAnchor anchors={LEGACY_DOC_ANCHORS} />
      <PageFrame>
        <HeaderCard
          crumbs={[
            { name: "Home", path: "/" },
            { name: "Help Center", path: "/help-center" },
          ]}
        >
          <Float depth={0.16} className="right-[12%] top-[14%] max-xl:hidden [--tilt:4deg]">
            <SlashPiece />
          </Float>
          <Eyebrow>Help Center</Eyebrow>
          <h1 className="mk-text-h1 mt-5 max-w-[16ch]">
            How can we <Mark kind="circle">help?</Mark>
          </h1>
          <p className="mk-text-lead mt-4 max-w-[56ch]">{DOC_ARTICLES.length} short guides, steps first.</p>
          <div className="mt-8">
            <HelpSearch items={searchItems} />
          </div>
        </HeaderCard>

        <Card aria-labelledby="start-title">
          <h2 id="start-title" className="mk-text-h3">
            Good places to start
          </h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2">
            {start.map((a) => (
              <li key={a.slug}>
                <LinkCard href={docPath(a.slug)} title={a.nav} body={a.description} icon={<HelpArticleIcon slug={a.slug} size={20} className="mk-tile text-(--color-heading)" />} />
              </li>
            ))}
          </ul>
        </Card>

        <Card as="div">
          <h2 className="sr-only">All sections</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {HELP_SECTIONS.map((s) => {
              const articles = docsInSection(s.id);
              return (
                <section key={s.id} id={helpSectionAnchor(s.id)} aria-labelledby={`${s.id}-title`} className="mk-card scroll-mt-24 p-5 sm:p-6">
                  <h3 id={`${s.id}-title`} className="flex items-center gap-3 mk-text-h4">
                    <HelpSectionIcon id={s.id} />
                    {s.title}
                  </h3>
                  <p className="mt-1 mk-text-small text-muted">{s.blurb}</p>
                  <ul className="mt-4 grid gap-0.5">
                    {articles.map((a) => (
                      <li key={a.slug}>
                        {/* The link keeps the article's old anchor (/docs#sync), so old links still land on it without scripting. */}
                        <Link
                          id={a.legacyAnchor}
                          href={docPath(a.slug)}
                          className="-mx-2 flex min-h-11 items-center gap-2.5 rounded-chip px-2 mk-text-small text-(--color-heading) transition-colors duration-150 hover:bg-(--color-surface-sunken)"
                        >
                          <HelpArticleIcon slug={a.slug} className="text-muted" />
                          {a.nav}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
          <p className="mt-10 mk-text-small text-muted">
            Want an overview first?{" "}
            <Link href="/features" className="mk-link">
              All features
            </Link>
          </p>
        </Card>
        <SignUpPanel body="The Mac, iPhone and iPad apps are free and sync through your own cloud." secondary={{ label: "Contact support", href: "/support" }} />
      </PageFrame>
    </>
  );
}
