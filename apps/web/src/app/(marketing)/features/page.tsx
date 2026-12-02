import Link from "next/link";
import type { ReactNode } from "react";
import { FEATURES, featurePath } from "@/components/marketing/content/features";
import { GALLERY_TEMPLATES } from "@/components/marketing/content/templates";
import { FeatureCover } from "@/components/marketing/features/FeatureCover";
import { FeatureIcon } from "@/components/marketing/features/FeatureIcon";
import { AppWindow, READING_NOTE, artById, artThumb } from "@/components/marketing/product/Replica";
import { HeaderCard, PageFrame } from "@/components/marketing/cards";
import { SignUpPanel } from "@/components/marketing/parts";
import { JsonLd, pageMetadata } from "@/components/marketing/seo";
import { absoluteUrl } from "@/components/marketing/site";
import { SyncPlacesRow } from "@/components/marketing/SyncMarks";
import { Icon } from "@/components/marketing/icons";
import { Eyebrow, container, cx } from "@/components/marketing/ui";
import "@/components/marketing/features/features-index.css";

export const metadata = pageMetadata({
  title: "Folevi features: docs, tasks, Vault and Foli AI",
  description:
    "Docs, databases, tasks, publishing, Vault and Foli AI in one workspace. The Mac, iPhone and iPad apps are free and sync through your own iCloud or Dropbox.",
  path: "/features",
  ogImage: "segment",
});

function collectionLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Folevi features",
    url: absoluteUrl("/features"),
    hasPart: FEATURES.map((f) => ({ "@type": "WebPage", name: f.h1, url: absoluteUrl(featurePath(f.slug)) })),
  };
}

/** The Mac app's cover: the app window with its Mac chrome, as on the Mac page. */
function MacCover() {
  return (
    <div className="mk-stage p-7" style={{ ["--stage-art" as string]: artThumb(artById("art-39")) }}>
      <AppWindow art={artById("art-39")} artSize="thumb" chrome="mac" sidebar="main" note={READING_NOTE} className="h-[600px]" label="The Folevi Mac app" />
    </div>
  );
}

/** The Mac app isn't a feature page; it has its own page at /mac. */
const MAC = { slug: "mac", href: "/mac", name: "Mac app", summary: "Free, with a menu bar quick note, Spotlight and Shortcuts." };

/**
 * The index's groups, in the order a visitor scans them. Each group shows a picture from its first page (or the
 * Mac app) and a short list of its pages: an icon, the page's name and its one-line summary.
 */
type Group = { id: string; name: string; lede: string; slugs: string[] };
const GROUPS: Group[] = [
  {
    id: "writing",
    name: "Writing",
    lede: "Every line is a block, from to-dos to charts.",
    slugs: ["blocks", "rich-blocks", "flowcharts", "whiteboard", "audio-recordings", "spell-check", "note-themes", "templates", "version-history"],
  },
  { id: "organizing", name: "Organizing", lede: "Folders, links and a map of how notes connect.", slugs: ["folders", "search", "linked-notes", "foli-dna"] },
  { id: "split-view", name: "Split view and tabs", lede: "Several notes at once, or one note as slides.", slugs: ["split-view-and-tabs", "presentations"] },
  { id: "databases", name: "Databases", lede: "Rows that are pages, shown four ways.", slugs: ["databases"] },
  { id: "tasks", name: "Tasks and calendar", lede: "To-dos from any note, on one list and one calendar.", slugs: ["tasks", "recurring-tasks", "calendar"] },
  {
    id: "sharing",
    name: "Sharing and publishing",
    lede: "Work with people, or put a page on the web.",
    slugs: ["sharing", "publish-to-the-web", "live-collaboration", "comments", "team-workspaces"],
  },
  { id: "sync", name: "Sync and the free apps", lede: "Free apps, synced by the cloud you already use.", slugs: ["notes-on-your-devices", "offline-notes", "self-hosting", "import-and-export"] },
  { id: "privacy", name: "Privacy and Vault", lede: "Encrypted secrets and notes only you can open.", slugs: ["vault", "security-and-privacy", "app-lock"] },
  { id: "foli-ai", name: "Foli AI", lede: "Answers from your notes, and edits you approve.", slugs: ["ai-notes", "study-mode", "audio-transcription"] },
  { id: "connected", name: "Connected apps", lede: "Get notes in, and let other apps work with them.", slugs: ["connected-apps", "email-and-web-clipper"] },
  { id: "devices", name: "Mac, iPhone and iPad", lede: "Native apps, free with every feature.", slugs: ["mac", "iphone-and-ipad"] },
];

type Entry = { slug: string; href: string; name: string; summary: string };

function GroupCard({ group, entries }: { group: Group; entries: Entry[] }) {
  const lead = entries[0];
  const leadFeature = FEATURES.find((f) => f.slug === lead?.slug);
  let cover: ReactNode = null;
  if (lead?.slug === "mac") cover = <FeatureCover picture={{ width: 1000, node: <MacCover /> }} className="aspect-[16/9]" />;
  else if (leadFeature) cover = <FeatureCover feature={leadFeature} className="aspect-[16/9]" />;
  return (
    <section id={group.id} aria-labelledby={`${group.id}-title`} className="mk-box fi-group flex scroll-mt-8 flex-col overflow-hidden">
      {cover ? <div className="border-b mk-hair">{cover}</div> : null}
      <div className="flex flex-1 flex-col px-5 pb-4 pt-6 sm:px-7">
        <h2 id={`${group.id}-title`} className="mk-text-h3">
          {group.name}
        </h2>
        <p className="mk-text-body mt-1.5 text-muted">{group.lede}</p>
        <ul className="mt-4 -mx-2 flex-1">
          {entries.map((entry) => (
            <li key={entry.slug}>
              <Link href={entry.href} className="fi-row group flex min-h-11 items-start gap-3.5 rounded-control px-2 py-2.5">
                <FeatureIcon slug={entry.slug} />
                <span className="min-w-0 flex-1">
                  <span className="mk-text-h4 block">{entry.name}</span>
                  <span className="mk-text-small mt-0.5 block text-muted">{entry.summary}</span>
                </span>
                <Icon name="arrow-right" size={14} className="mt-2 flex-none text-faint transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export default function FeaturesPage() {
  const bySlug = new Map<string, Entry>(FEATURES.map((f) => [f.slug, { slug: f.slug, href: featurePath(f.slug), name: f.name, summary: f.summary }]));
  bySlug.set(MAC.slug, MAC);
  // A feature missing from GROUPS still gets listed, in a last group.
  const listed = new Set(GROUPS.flatMap((g) => g.slugs));
  const rest = FEATURES.filter((f) => !listed.has(f.slug)).map((f) => f.slug);
  const groups = rest.length ? [...GROUPS, { id: "more", name: "More", lede: "Everything else Folevi does.", slugs: rest }] : GROUPS;
  return (
    <>
      <JsonLd data={collectionLd()} />
      <PageFrame>
        <HeaderCard
          crumbs={[
            { name: "Home", path: "/" },
            { name: "Features", path: "/features" },
          ]}
        >
          <Eyebrow>Features</Eyebrow>
          <h1 className="mk-text-h1 mt-5 max-w-[18ch]">Everything Folevi does, on one page.</h1>
          <p className="mk-text-lead mt-5 max-w-[56ch]">A digital workspace for docs, tasks and your team. The Mac, iPhone and iPad apps are free and sync through your own cloud.</p>
          <SyncPlacesRow className="mt-5" />
          <nav aria-label="Feature groups" className="mt-8">
            <ul className="flex flex-wrap gap-2">
              {groups.map((g) => (
                <li key={g.id}>
                  <a href={`#${g.id}`} className="mk-chip mk-text-small min-h-11 hover:bg-(--color-surface-sunken) hover:text-(--color-heading)">
                    {g.name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </HeaderCard>

        <div className={cx(container, "grid gap-(--mk-stack-gap) md:grid-cols-2")}>
          {groups.map((group) => (
            <GroupCard key={group.id} group={group} entries={group.slugs.map((s) => bySlug.get(s)).filter((e) => e !== undefined)} />
          ))}
        </div>

        <div className={cx(container, "grid gap-(--mk-stack-gap) md:grid-cols-2")}>
          <div className="mk-box p-6 sm:p-8">
            <h2 className="mk-text-h4">Template gallery</h2>
            <p className="mk-text-body mt-2 text-muted">{GALLERY_TEMPLATES.length} free templates, each with a preview.</p>
            <Link href="/template-gallery" className="mk-link mk-text-small mt-3 inline-flex min-h-11 items-center">
              Browse the templates
            </Link>
          </div>
          <div className="mk-box p-6 sm:p-8">
            <h2 className="mk-text-h4">Help Center</h2>
            <p className="mk-text-body mt-2 text-muted">Step-by-step guides to every part of Folevi.</p>
            <Link href="/help-center" className="mk-link mk-text-small mt-3 inline-flex min-h-11 items-center">
              Open the Help Center
            </Link>
          </div>
        </div>
        <SignUpPanel body="Free has no time limit, and the Mac, iPhone and iPad apps are free with no account." secondary={{ label: "See pricing", href: "/pricing" }} />
      </PageFrame>
    </>
  );
}
