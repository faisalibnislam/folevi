import type { ReactNode } from "react";
import { Card } from "../cards";
import { cx } from "../ui";
import { CopyLink } from "./copy";
import type { SectionId } from "./data";

/** One section of the guide: a card whose title is the anchor people link to. */
export function Section({ id, title, lead, children }: { id: SectionId; title: string; lead: ReactNode; children: ReactNode }) {
  return (
    <Card aria-labelledby={id} className="brand-section">
      <div className="flex items-start justify-between gap-4">
        <h2 id={id} tabIndex={-1} className="brand-heading mk-h2 outline-none">
          {title}
        </h2>
        <CopyLink id={id} name={title} />
      </div>
      <p className="mk-lede mt-4 max-w-[62ch]">{lead}</p>
      <div className="mt-7 grid gap-8 sm:mt-8 sm:gap-10">{children}</div>
    </Card>
  );
}

export function Part({ title, note, children, className }: { title: string; note?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cx("min-w-0", className)}>
      <h3 className="mk-text-h3">{title}</h3>
      {note ? <p className="mt-2 max-w-[66ch] mk-text-body text-muted">{note}</p> : null}
      <div className="mt-3 sm:mt-4">{children}</div>
    </div>
  );
}

/** A stage with a caption under it. */
export function Figure({ children, title, caption, stage, className }: { children: ReactNode; title: ReactNode; caption?: ReactNode; stage?: string; className?: string }) {
  return (
    <figure className={cx("min-w-0", className)}>
      <div className={cx("mk-panel relative grid place-items-center overflow-hidden rounded-panel", stage)}>{children}</div>
      <figcaption className="mt-3">
        <span className="block mk-text-small font-semibold text-(--color-heading)">{title}</span>
        {caption ? <span className="mt-0.5 block mk-text-small text-muted">{caption}</span> : null}
      </figcaption>
    </figure>
  );
}
