import { appsArticles } from "../help/articles/apps";
import { basicsArticles } from "../help/articles/basics";
import { connectArticles } from "../help/articles/connect";
import { peopleArticles } from "../help/articles/people";
import { serverArticles } from "../help/articles/server";
import { syncArticles } from "../help/articles/sync";
import { HELP_SECTIONS } from "../help/sections";
import type { DocArticle, HelpSectionId } from "../help/types";

/*
 * The Help Center, one article per page (/help-center/<slug>), grouped into sections (help/sections.ts). The articles
 * live in components/marketing/help/articles; this file puts them in section order, which the index, the navigation,
 * previous/next and the sitemap all follow. The index keeps the old /docs page's in-page anchors (`legacyAnchor`,
 * e.g. /docs#sync) and forwards them to the article.
 */

export type { DocArticle, HelpSectionId };

const all: DocArticle[] = [...basicsArticles, ...syncArticles, ...serverArticles, ...peopleArticles, ...appsArticles, ...connectArticles];

export const DOC_ARTICLES: DocArticle[] = HELP_SECTIONS.flatMap((s) => all.filter((a) => a.section === s.id));

export const docPath = (slug: string) => `/help-center/${slug}`;

export function docBySlug(slug: string): DocArticle | undefined {
  return DOC_ARTICLES.find((a) => a.slug === slug);
}

export function docsInSection(id: HelpSectionId): DocArticle[] {
  return DOC_ARTICLES.filter((a) => a.section === id);
}

/** Old /docs#anchor → the article that now holds that section. */
export const LEGACY_DOC_ANCHORS: Record<string, string> = Object.fromEntries(DOC_ARTICLES.filter((a) => a.legacyAnchor).map((a) => [a.legacyAnchor!, docPath(a.slug)]));
