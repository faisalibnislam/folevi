import Link from "next/link";
import { notFound } from "next/navigation";
import { FEATURES, featureBySlug, featurePath } from "@/components/marketing/content/features";
import { FeatureIcon } from "@/components/marketing/features/FeatureIcon";
import { FeatureVisual } from "@/components/marketing/features/FeatureVisual";
import { Icon } from "@/components/marketing/icons";
import { Card, HeaderCard, PageFrame } from "@/components/marketing/cards";
import { FaqSection, LinkCard, SignUpPanel } from "@/components/marketing/parts";
import { JsonLd, pageMetadata } from "@/components/marketing/seo";
import { SIGN_UP_URL, absoluteUrl } from "@/components/marketing/site";
import { TIER_NAMES, TRIAL_DAYS, TRIAL_TIER } from "@/lib/plans";
import { ButtonLink, Eyebrow, KeepHyphens, container, cx } from "@/components/marketing/ui";

export const dynamicParams = false;

export function generateStaticParams() {
  return FEATURES.map((f) => ({ slug: f.slug }));
}

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params) {
  const feature = featureBySlug((await params).slug);
  if (!feature) return {};
  return pageMetadata({ title: feature.title, description: feature.description, path: featurePath(feature.slug), ogImage: "segment" });
}

function webPageLd(feature: NonNullable<ReturnType<typeof featureBySlug>>): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: feature.h1,
    description: feature.description,
    url: absoluteUrl(featurePath(feature.slug)),
    dateModified: feature.updated,
    isPartOf: { "@type": "WebSite", name: "Folevi", url: absoluteUrl("/") },
    about: { "@type": "SoftwareApplication", name: "Folevi", applicationCategory: "ProductivityApplication", operatingSystem: "Web" },
  };
}

export default async function FeaturePage({ params }: Params) {
  const feature = featureBySlug((await params).slug);
  if (!feature) notFound();
  const path = featurePath(feature.slug);
  const related = feature.related.map(featureBySlug).filter((f) => f !== undefined);
  // Pages without their own Help Center article point at the Help Center itself.
  const docs = feature.docs ?? { label: "Browse the Help Center", href: "/help-center" };

  return (
    <>
      <JsonLd data={webPageLd(feature)} />
      <PageFrame art={feature.art}>
        <HeaderCard
          crumbs={[
            { name: "Home", path: "/" },
            { name: "Features", path: "/features" },
            { name: feature.name, path },
          ]}
        >
          <div className="flex items-center gap-3">
            <FeatureIcon slug={feature.slug} />
            <Eyebrow>{feature.name}</Eyebrow>
          </div>
          <h1 className="mk-text-h1 mt-5 max-w-[20ch]"><KeepHyphens text={feature.h1} /></h1>
          <p className="mk-lede mt-5 max-w-[60ch]">{feature.intro}</p>
          <div className="mt-8 flex flex-wrap items-center gap-2.5">
            <ButtonLink href={SIGN_UP_URL} icon="arrow-right" size="lg">
              Start writing
            </ButtonLink>
            {feature.slug === "templates" ? (
              <ButtonLink href="/template-gallery" variant="secondary" size="lg">
                Browse templates
              </ButtonLink>
            ) : (
              <ButtonLink href={docs.href} variant="secondary" size="lg">
                Help Center
              </ButtonLink>
            )}
          </div>
          <p className="mk-text-small mt-4 text-muted">{feature.plans}</p>
        </HeaderCard>

        <Card as="div" inner="p-4 sm:p-5">
          <FeatureVisual visual={feature.visual} art={feature.art} />
        </Card>

        <div className={cx(container, "grid gap-(--mk-stack-gap) xl:grid-cols-[minmax(0,1fr)_300px]")}>
          <div className="mk-box min-w-0 px-5 py-8 sm:px-10 sm:py-10 lg:px-14 lg:py-12">
            <div className="mk-prose max-w-[700px]">
              {feature.sections.map((section) => (
                <section key={section.id} aria-labelledby={section.id} className="mt-14 first:mt-0 [&>*+*]:mt-[1em] [&>h2+*]:mt-[0.6em]">
                  <h2 id={section.id}>{section.title}</h2>
                  {section.body}
                </section>
              ))}
            </div>
          </div>
          <div className="space-y-(--mk-stack-gap) self-start xl:sticky xl:top-8">
            <nav aria-label="On this page" className="mk-box hidden px-3 py-4 xl:block">
              <p className="mk-caps pb-2 pl-3.5">On this page</p>
              <ol className="border-l mk-hair">
                {feature.sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="mk-text-small -ml-px flex min-h-8 items-center border-l border-transparent py-1 pl-3.5 pr-2 text-muted transition-colors duration-150 hover:border-(--color-heading) hover:text-(--color-heading)"
                    >
                      {section.title}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
            <div className="mk-box p-5 sm:px-10 sm:py-8 lg:px-14 xl:p-6">
              <p className="mk-text-h4">Plans</p>
              <p className="mk-text-small mt-1 text-muted">{feature.plans}</p>
              <Link href="/pricing" className="mk-link mk-text-small mt-3 inline-flex min-h-11 items-center gap-1.5">
                Compare plans <Icon name="arrow-right" size={14} />
              </Link>
              <p className="mk-text-h4 mt-5 border-t mk-hair pt-4">In the Help Center</p>
              <Link href={docs.href} className="mk-link mk-text-small mt-1 inline-flex min-h-11 items-center gap-1.5">
                {docs.label} <Icon name="arrow-right" size={14} />
              </Link>
            </div>
          </div>
        </div>

        <FaqSection faqs={feature.faq} path={path} />

        <Card aria-labelledby="related-title">
          <h2 id="related-title" className="mk-text-h2">
            Related features
          </h2>
          <ul className="mt-8 grid gap-4 md:grid-cols-3">
            {related.map((r) => (
              <li key={r.slug}>
                <LinkCard href={featurePath(r.slug)} title={r.name} body={r.summary} icon={<FeatureIcon slug={r.slug} />} />
              </li>
            ))}
          </ul>
          <p className="mk-text-small mt-6 text-muted">
            <Link href="/features" className="mk-link inline-flex min-h-11 items-center">
              All features
            </Link>
          </p>
        </Card>

        <SignUpPanel
          body={`The Free plan has no time limit. New accounts get ${TIER_NAMES[TRIAL_TIER]} free for ${TRIAL_DAYS} days, with no card.`}
          secondary={{ label: "See pricing", href: "/pricing" }}
        />
      </PageFrame>
    </>
  );
}
