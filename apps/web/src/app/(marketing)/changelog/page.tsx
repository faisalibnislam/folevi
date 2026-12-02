import { RELEASES } from "@/components/marketing/content/changelog";
import { JsonLd, articleLd, pageMetadata } from "@/components/marketing/seo";
import { PageFrame } from "@/components/marketing/cards";
import { PageHeader, container, cx } from "@/components/marketing/ui";

export const metadata = pageMetadata({
  title: "Folevi changelog: what’s new in each release",
  description: "What’s new in Folevi for Mac, iPhone, iPad and the web, release by release: crash reports, the menu bar note, the new Home, Apple Notes import and more.",
  path: "/changelog",
});

export default function ChangelogPage() {
  return (
    <PageFrame>
      <JsonLd
        data={RELEASES.map((release) =>
          articleLd({
            type: "Article",
            headline: `Folevi ${release.version}: ${release.name}`,
            description: release.intro,
            path: `/changelog#v${release.version}`,
            published: release.date,
          }),
        )}
      />
      <PageHeader eyebrow="Changelog" title="What’s new in Folevi." lede="A running record of every release, newest first." />
      {RELEASES.map((release) => (
        <article key={release.version} aria-labelledby={`v${release.version}`} className={cx(container, "grid gap-(--mk-stack-gap) lg:grid-cols-[220px_minmax(0,1fr)]")}>
          <div className="mk-box flex flex-wrap items-center gap-3 self-start px-5 py-4 lg:sticky lg:top-8 lg:block lg:p-5">
            <p className="mk-chip">
              Version {release.version}
            </p>
            <p className="mk-text-caption text-muted lg:mt-3 lg:pl-1">
              <time dateTime={release.date}>{release.label}</time>
            </p>
          </div>
          <div className="mk-box min-w-0 px-5 py-8 sm:px-10 sm:py-10 lg:px-14 lg:py-12 [&>*]:max-w-[760px]">
            <h2 id={`v${release.version}`} className="mk-text-h2">
              {release.version} · {release.name}
            </h2>
            <p className="mk-text-lead mt-4">{release.intro}</p>
            <div className="mk-prose mt-8">
              {release.groups.map((group) => (
                <section key={group.title} aria-label={group.title}>
                  <h3>{group.title}</h3>
                  <ul>
                    {group.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </article>
      ))}
    </PageFrame>
  );
}
