import type { ReactNode } from "react";
import { formatPrice, sizeLabel } from "@/lib/plans";
import type { BlogThumbnail } from "./pictures";

/*
 * What every blog post module shares: the post type, the byline and the small table the posts use. The posts live
 * in content/blog.tsx (the first six) and in the topic files next to this one; content/blog.tsx joins them.
 */

export type BlogPost = {
  slug: string;
  /** The post's H1 and <title>. */
  title: string;
  /** The meta description: 140 to 160 characters, aimed at the search phrase in `keyword`. */
  description: string;
  /** One or two sentences for the blog index and the line under the title. */
  excerpt: string;
  /** The search phrase the post is written for (not shown; it keeps the post on one topic). */
  keyword?: string;
  published: string;
  updated: string;
  author: string;
  tags: string[];
  /** Slugs of posts to suggest after this one. */
  related: string[];
  /** A drawn piece of the app the post is about, for its card on the blog index and the top of the post (pictures.tsx). */
  thumbnail: BlogThumbnail;
  body: () => ReactNode;
};

export const BLOG_AUTHOR = "The Folevi team";

export const p = (cents: number) => formatPrice(cents);
export const gb = sizeLabel;
export const n = (value: number) => value.toLocaleString("en-US");

export function Table({ label, head, rows }: { label: string; head: [string, string]; rows: Array<[ReactNode, ReactNode]> }) {
  return (
    <div className="mk-table-card overflow-x-auto" role="region" aria-label={label} tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">{head[0]}</th>
            <th scope="col">{head[1]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, body], i) => (
            <tr key={i}>
              <th scope="row" className="font-medium text-ink sm:whitespace-nowrap">
                {name}
              </th>
              <td>{body}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
