import Link from "next/link";
import { notFound } from "next/navigation";
import { DOC_ARTICLES, docBySlug, docPath, docsInSection } from "@/components/marketing/content/docs";
import { HELP_SECTIONS, helpSection, helpSectionPath } from "@/components/marketing/help/sections";
import { Icon } from "@/components/marketing/icons";
import { PageFrame } from "@/components/marketing/cards";
import { Breadcrumbs } from "@/components/marketing/parts";
import { JsonLd, articleLd, faqLd, pageMetadata } from "@/components/marketing/seo";
import { SUPPORT_EMAIL, formatDay } from "@/components/marketing/site";
import { Eyebrow, KeepHyphens, container, cx } from "@/components/marketing/ui";
import { HelpArticleIcon, HelpSectionIcon } from "@/components/marketing/help/icons";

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

export default async function HelpArticlePage({ params }: Params) {
  const article = docBySlug((await params).slug);
  if (!article) notFound();
  const index = DOC_ARTICLES.indexOf(article);
  const prev = DOC_ARTICLES[index - 1];
  const next = DOC_ARTICLES[index + 1];
  const path = docPath(article.slug);
  const section = helpSection(article.section);

  return (
    <>
      <JsonLd
        data={articleLd({
          headline: article.title,
          description: article.description,
          path,
          published: article.published,
          modified: article.updated,
          keywords: article.keywords,
        })}
      />
      {article.faq?.length ? <JsonLd data={faqLd(path, article.faq)} /> : null}
      <PageFrame>
        <div className={cx(container, "grid gap-(--mk-stack-gap) xl:grid-cols-[272px_minmax(0,1fr)]")}>
          <article className="mk-box min-w-0 px-5 pb-10 pt-5 sm:px-10 sm:pb-12 sm:pt-7 xl:col-start-2 xl:row-start-1 lg:px-14">
            <Breadcrumbs
              className="-ml-1.5"
              items={[
                { name: "Home", path: "/" },
                { name: "Help Center", path: "/help-center" },
                { name: section.title, path: helpSectionPath(section.id) },
                { name: article.nav, path },
              ]}
            />
            <div className="max-w-[700px]">
              <header className="mt-6 sm:mt-8">
                <Eyebrow>{section.title}</Eyebrow>
                <h1 className="mk-text-h1 mt-4">
                  <KeepHyphens text={article.title} />
                </h1>
                <p className="mk-text-lead mt-4">{article.description}</p>
                <p className="mt-4 mk-text-caption text-muted">
                  Updated <time dateTime={article.updated}>{formatDay(article.updated)}</time>
                </p>
              </header>
              <div className="mk-prose mt-10">
                {article.body()}
                {article.faq?.length ? (
                  <>
                    <h2 id="questions">Questions</h2>
                    {article.faq.map((f) => (
                      <div key={f.q}>
                        <h3>{f.q}</h3>
                        <p>{f.a}</p>
                      </div>
                    ))}
                  </>
                ) : null}
              </div>

              <nav aria-label="Previous and next articles" className="mt-14 grid gap-3 border-t mk-hair pt-8 sm:grid-cols-2">
                {prev ? (
                  <Link href={docPath(prev.slug)} className="mk-card flex min-h-[72px] flex-col justify-center gap-0.5 px-5 py-4 transition-shadow duration-150 hover:shadow-[var(--shadow-edge),var(--shadow-lifted)]" rel="prev">
                    <span className="flex items-center gap-1.5 mk-text-caption text-muted">
                      <Icon name="chevron-left" size={13} /> Previous
                    </span>
                    <span className="flex items-center gap-2 mk-text-small font-semibold text-(--color-heading)"><HelpArticleIcon slug={prev.slug} size={15} />{prev.nav}</span>
                  </Link>
                ) : (
                  <span className="hidden sm:block" />
                )}
                {next ? (
                  <Link href={docPath(next.slug)} className="mk-card flex min-h-[72px] flex-col items-end justify-center gap-0.5 px-5 py-4 text-right transition-shadow duration-150 hover:shadow-[var(--shadow-edge),var(--shadow-lifted)]" rel="next">
                    <span className="flex items-center gap-1.5 mk-text-caption text-muted">
                      Next <Icon name="chevron-right" size={13} />
                    </span>
                    <span className="flex items-center gap-2 mk-text-small font-semibold text-(--color-heading)"><HelpArticleIcon slug={next.slug} size={15} />{next.nav}</span>
                  </Link>
                ) : null}
              </nav>
              <p className="mt-8 mk-text-small text-muted">
                Still stuck?{" "}
                <Link href="/support" className="mk-link">
                  Contact support
                </Link>{" "}
                or write to{" "}
                <a href={`mailto:${SUPPORT_EMAIL}`} className="mk-link">
                  {SUPPORT_EMAIL}
                </a>
                .
              </p>
            </div>
          </article>

          <nav aria-label="Help Center" className="mk-box self-start px-3 py-4 xl:sticky xl:top-8 xl:col-start-1 xl:row-start-1 xl:max-h-[calc(100dvh-4rem)] xl:overflow-y-auto">
            <p className="px-2.5 pb-2 xl:pl-3.5">
              <Link href="/help-center" className="mk-text-label text-muted hover:text-(--color-heading)">
                Help Center
              </Link>
            </p>
            <ul className="grid gap-1">
              {HELP_SECTIONS.map((s) => {
                const open = s.id === section.id;
                return (
                  <li key={s.id}>
                    <details open={open} className="group">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-chip px-2.5 mk-text-small font-semibold text-(--color-heading) hover:bg-(--color-surface-sunken) xl:min-h-9 xl:pl-3.5 [&::-webkit-details-marker]:hidden">
                        <span className="flex min-w-0 items-center gap-2.5">
                          <HelpSectionIcon id={s.id} size={16} tile={false} />
                          {s.title}
                        </span>
                        <Icon name="chevron-right" size={13} className="flex-none text-muted transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
                      </summary>
                      <ol className="mb-2 mt-0.5 space-y-0.5 border-l mk-hair xl:ml-3.5">
                        {docsInSection(s.id).map((a) => {
                          const current = a.slug === article.slug;
                          return (
                            <li key={a.slug}>
                              <Link
                                href={docPath(a.slug)}
                                aria-current={current ? "page" : undefined}
                                className={cx(
                                  "-ml-px flex min-h-11 items-center gap-2 border-l px-3 py-1 mk-text-small leading-snug transition-colors duration-150 hover:text-(--color-heading) xl:min-h-8",
                                  current ? "border-(--color-heading) font-semibold text-(--color-heading)" : "border-transparent text-muted hover:border-(--color-heading)",
                                )}
                              >
                                <HelpArticleIcon slug={a.slug} size={14} />
                                {a.nav}
                              </Link>
                            </li>
                          );
                        })}
                      </ol>
                    </details>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </PageFrame>
    </>
  );
}
