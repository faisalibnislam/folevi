import Link from "next/link";
import type { ReactNode } from "react";

/** A two-column table inside an article (.mk-prose styles it as a card). */
export function Table({ label, head, rows }: { label: string; head: [string, string]; rows: Array<[string, ReactNode]> }) {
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
          {rows.map(([name, body]) => (
            <tr key={name}>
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

/** A link to another Help Center article. */
export function HelpLink({ slug, hash, children }: { slug: string; hash?: string; children: ReactNode }) {
  return <Link href={`/help-center/${slug}${hash ? `#${hash}` : ""}`}>{children}</Link>;
}
