import type { ReactNode } from "react";
import type { FaqItem } from "../seo";

/*
 * One Help Center article (/help-center/<slug>). `updated` is the day the article's content last changed
 * (YYYY-MM-DD): the sitemap and the article's structured data use it, so change it with the text.
 */

export type HelpSectionId =
  | "start"
  | "writing"
  | "organize"
  | "data"
  | "sync"
  | "cloud"
  | "server"
  | "sharing"
  | "security"
  | "ai"
  | "apps"
  | "connect"
  | "trouble";

export type DocArticle = {
  slug: string;
  /** The article's H1 and <title>, under 60 characters. */
  title: string;
  /** Short label for the side navigation. */
  nav: string;
  /** 140 to 160 characters, for search results. */
  description: string;
  section: HelpSectionId;
  /** Extra words the Help Center search matches (not shown). */
  keywords?: string[];
  /** The anchor this article had on the old single /docs page, if it had one. */
  legacyAnchor?: string;
  published: string;
  updated: string;
  /** Questions the article answers: shown at its end and sent as FAQPage data. Plain sentences. */
  faq?: FaqItem[];
  body: () => ReactNode;
};

/** The day the Help Center was rewritten. */
export const HELP_REWRITE = "2026-12-02";
