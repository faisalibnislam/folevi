import type { ReactNode } from "react";
import { artById, artThumb } from "../product/Replica";
import { cx } from "../ui";

/**
 * One task Foli AI does, as the Foli AI page shows it: the demo on a stage lit by a note theme, then a short
 * title and one line. `wide` spans both columns of the page's grid.
 */
export function Tile({
  art,
  title,
  line,
  picture,
  badge,
  wide = false,
}: {
  art: string;
  title: string;
  line: ReactNode;
  picture: ReactNode;
  /** A plan note, e.g. "Pro and Pro AI". */
  badge?: string;
  wide?: boolean;
}) {
  return (
    <li className={cx("flex min-w-0 flex-col", wide && "md:col-span-2")}>
      <div className="mk-stage flex flex-1 items-center px-4 py-9 sm:px-6 sm:py-10" style={{ ["--stage-art" as string]: artThumb(artById(art)) }}>
        <div className="w-full">{picture}</div>
      </div>
      <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="mk-text-h4">{title}</h3>
        {badge ? <span className="mk-text-label text-muted">{badge}</span> : null}
      </div>
      <p className="mt-1 max-w-[52ch] mk-text-body text-muted">{line}</p>
    </li>
  );
}
