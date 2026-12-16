import Link from "next/link";
import { BLOG_POSTS, blogPath } from "@/components/marketing/content/blog";
import { Icon } from "@/components/marketing/icons";
import { HeaderCard, PageFrame } from "@/components/marketing/cards";
import { SignUpPanel } from "@/components/marketing/parts";
import { JsonLd, pageMetadata } from "@/components/marketing/seo";
import { absoluteUrl, formatDay } from "@/components/marketing/site";
import { Eyebrow, container } from "@/components/marketing/ui";
import { Float, Hand, Mark, Sticker } from "@/components/marketing/fun";
import { CursorPiece, TaskPiece } from "@/components/marketing/pieces";
import { TIER_NAMES, TRIAL_DAYS, TRIAL_TIER } from "@/lib/plans";
import { ThumbCover } from "@/components/marketing/blog/pictures";

const base = pageMetadata({
  title: "Folevi blog: free notes apps, sync and self-hosting",
  description: "The Folevi blog: free notes apps for Mac, iPhone and iPad, syncing through iCloud Drive, Dropbox or Google Drive, self-hosting, the Vault, Foli AI and releases.",
  path: "/blog",
  ogImage: "segment",
});

export const metadata = { ...base, alternates: { ...base.alternates, types: { "application/rss+xml": [{ url: absoluteUrl("/blog/rss.xml"), title: "The Folevi blog" }] } } };

function blogLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "Blog",
    name: "The Folevi blog",
    url: absoluteUrl("/blog"),
    publisher: { "@type": "Organization", name: "Folevi", url: absoluteUrl("/") },
    blogPost: BLOG_POSTS.map((post) => ({ "@type": "BlogPosting", headline: post.title, url: absoluteUrl(blogPath(post.slug)), datePublished: post.published, dateModified: post.updated })),
  };
}

export default function BlogIndexPage() {
  return (
    <>
      <JsonLd data={blogLd()} />
      <PageFrame>
        <HeaderCard
          crumbs={[
            { name: "Home", path: "/" },
            { name: "Blog", path: "/blog" },
          ]}
        >
          <Float depth={0.14} className="right-[13%] top-[10%] max-xl:hidden [--tilt:-3deg]">
            <TaskPiece text="Read the new post" due="Today" />
          </Float>
          <Float depth={0.08} delay={800} className="bottom-[14%] right-[34%] max-xl:hidden">
            <CursorPiece name="Maya" />
          </Float>
          <div aria-hidden="true" className="pointer-events-none absolute bottom-14 right-[8%] z-10 hidden lg:block">
            <Hand rotate={-5}>grab a tea first</Hand>
          </div>
          <Eyebrow>Blog</Eyebrow>
          <h1 className="mk-text-h1 mt-5 max-w-[14ch]">
            Notes from the Folevi <Mark>team.</Mark>
          </h1>
          <p className="mk-text-lead mt-6 max-w-[60ch]">How Folevi works and why, newest first.</p>
          <p className="mk-text-small mt-5 text-muted">
            <a href="/blog/rss.xml" className="mk-link inline-flex min-h-11 items-center gap-1.5">
              Follow with RSS <Icon name="arrow-right" size={14} />
            </a>
          </p>
        </HeaderCard>
        <div className={container}>
          <ol className="grid gap-(--mk-stack-gap) lg:grid-cols-2">
            {BLOG_POSTS.map((post, i) => (
              <li key={post.slug} className="relative">
                <article className="mk-box group relative flex h-full flex-col overflow-hidden hover:shadow-[var(--shadow-edge),var(--shadow-lifted)]">
                  {/* A still picture of what the post is about, on a theme's stage. */}
                  <div className="border-b mk-hair">
                    <ThumbCover thumbnail={post.thumbnail} />
                  </div>
                  <div className="flex flex-1 flex-col p-6 sm:p-8">
                  <p className="mk-text-caption text-muted">
                    <time dateTime={post.published}>{formatDay(post.published)}</time>
                    <span aria-hidden="true"> · </span>
                    {post.tags.join(", ")}
                  </p>
                  <h2 className="mk-text-h4 mt-3">
                    <Link
                      href={blogPath(post.slug)}
                      className="after:absolute after:inset-0 after:rounded-panel sm:after:rounded-container focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-(--color-focus)"
                    >
                      {post.title}
                    </Link>
                  </h2>
                  <p className="mk-text-body mt-2 flex-1 text-muted">{post.excerpt}</p>
                  <span aria-hidden="true" className="mk-text-small mt-5 inline-flex items-center gap-1.5 font-medium text-(--color-heading)">
                    Read the post <Icon name="arrow-right" size={14} className="transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" />
                  </span>
                  </div>
                </article>
                {/* The newest post wears a sticker, placed after the card so the tilting card never covers it. */}
                {i === 0 ? (
                  <span className="pointer-events-none absolute -top-3 right-5 z-10">
                    <Sticker tone="violet" rotate={5}>
                      Newest
                    </Sticker>
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
        <SignUpPanel
          body={`Free has no time limit. Try ${TIER_NAMES[TRIAL_TIER]} free for ${TRIAL_DAYS} days, with no card.`}
          secondary={{ label: "Visit the Help Center", href: "/help-center" }}
        />
      </PageFrame>
    </>
  );
}
