import Link from "next/link";
import { notFound } from "next/navigation";
import { DOC_ARTICLES, docBySlug, docPath } from "@/components/marketing/content/docs";
import { Icon } from "@/components/marketing/icons";
import { PageFrame } from "@/components/marketing/cards";
import { Breadcrumbs } from "@/components/marketing/parts";
import { JsonLd, articleLd, pageMetadata } from "@/components/marketing/seo";
import { SUPPORT_EMAIL, formatDay } from "@/components/marketing/site";
import { Eyebrow, KeepHyphens, container, cx } from "@/components/marketing/ui";

export const dynamicParams = false;

export function generateStaticParams() {
  return DOC_ARTICLES.map((a) => ({ slug: a.slug }));
}

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params) {
  const article = docBySlug((await params).slug);
  if (!article) return {};
  return pageMetadata({ title: article.title, description: article.description, path: docPath(article.slug), ogImage: "segment", article: { modified: article.updated } });
}

export default async function DocArticlePage({ params }: Params) {
  const article = docBySlug((await params).slug);
  if (!article) notFound();
  const index = DOC_ARTICLES.indexOf(article);
  const prev = DOC_ARTICLES[index - 1];
  const next = DOC_ARTICLES[index + 1];
  const path = docPath(article.slug);

  return (
    <>
      <JsonLd
        data={articleLd({
          headline: article.title,
          description: article.description,
          path,
          published: article.published,
          modified: article.updated,
        })}
      />
      <PageFrame>
        <div className={cx(container, "grid gap-(--mk-stack-gap) xl:grid-cols-[260px_minmax(0,1fr)]")}>
          {/* The article reads as one note: its breadcrumbs, header, text and the next steps, in a single card. */}
          <article className="mk-box min-w-0 px-5 pb-10 pt-5 sm:px-10 sm:pb-12 sm:pt-7 xl:col-start-2 xl:row-start-1 lg:px-14">
            <Breadcrumbs
              className="-ml-1.5"
              items={[
                { name: "Home", path: "/" },
                { name: "Documentation", path: "/help-center" },
                { name: article.nav, path },
              ]}
            />
            <div className="max-w-[700px]">
            <header className="mt-6 sm:mt-8">
              <Eyebrow>Documentation</Eyebrow>
              <h1 className="mk-display mt-4 text-[36px] sm:text-[48px] lg:text-[52px]"><KeepHyphens text={article.title} /></h1>
              <p className="mk-lede mt-4">{article.description}</p>
              <p className="mt-4 text-[14px] text-muted">
                Updated <time dateTime={article.updated}>{formatDay(article.updated)}</time>
              </p>
            </header>
            <div className="mk-prose mt-10">{article.body()}</div>

            <nav aria-label="Previous and next articles" className="mt-14 grid gap-3 border-t mk-hair pt-8 sm:grid-cols-2">
              {prev ? (
                <Link href={docPath(prev.slug)} className="mk-card flex min-h-[72px] flex-col justify-center gap-0.5 px-5 py-4 transition-shadow duration-150 hover:shadow-[var(--shadow-edge),var(--shadow-lifted)]" rel="prev">
                  <span className="flex items-center gap-1.5 text-[13px] text-muted">
                    <Icon name="chevron-left" size={13} /> Previous
                  </span>
                  <span className="text-[15px] font-semibold text-(--color-heading)">{prev.nav}</span>
                </Link>
              ) : (
                <span className="hidden sm:block" />
              )}
              {next ? (
                <Link href={docPath(next.slug)} className="mk-card flex min-h-[72px] flex-col items-end justify-center gap-0.5 px-5 py-4 text-right transition-shadow duration-150 hover:shadow-[var(--shadow-edge),var(--shadow-lifted)]" rel="next">
                  <span className="flex items-center gap-1.5 text-[13px] text-muted">
                    Next <Icon name="chevron-right" size={13} />
                  </span>
                  <span className="text-[15px] font-semibold text-(--color-heading)">{next.nav}</span>
                </Link>
              ) : null}
            </nav>
            <p className="mt-8 text-[15px] text-muted">
              Still stuck? <Link href="/support" className="mk-link">Contact support</Link> or write to{" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="mk-link">
                {SUPPORT_EMAIL}
              </a>
              .
            </p>
            </div>
          </article>

          <nav aria-label="Documentation" className="mk-box self-start px-3 py-4 xl:sticky xl:top-8 xl:col-start-1 xl:row-start-1">
            <p className="mk-caps px-2.5 pb-2 xl:pl-3.5">
              <Link href="/help-center" className="hover:text-(--color-heading)">
                Documentation
              </Link>
            </p>
            <ol className="grid gap-0.5 sm:grid-cols-2 xl:block xl:space-y-0.5 xl:border-l mk-hair">
              {DOC_ARTICLES.map((a) => {
                const current = a.slug === article.slug;
                return (
                  <li key={a.slug}>
                    <Link
                      href={docPath(a.slug)}
                      aria-current={current ? "page" : undefined}
                      className={cx(
                        "flex min-h-11 items-center rounded-chip px-2.5 py-1 text-[14px] leading-snug transition-colors duration-150 hover:bg-(--color-surface-sunken) hover:text-(--color-heading) xl:-ml-px xl:min-h-8 xl:rounded-l-none xl:border-l xl:pl-3.5",
                        current ? "bg-(--color-surface-sunken) font-semibold text-(--color-heading) xl:border-(--color-heading) xl:bg-transparent" : "text-muted xl:border-transparent xl:hover:border-(--color-heading)",
                      )}
                    >
                      {a.nav}
                    </Link>
                  </li>
                );
              })}
            </ol>
          </nav>
        </div>
      </PageFrame>
    </>
  );
}
