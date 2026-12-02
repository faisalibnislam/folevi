import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { BetaBadge } from "../Beta";
import { artById, artThumb } from "../product/Replica";
import { DatabasePicture, PublishPicture, SplitPicture, SyncPlacesPicture, VaultPicture } from "../features/NewPictures";
import { OwnServerPicture } from "../features/WritingPictures";
import { SectionHeading, box, container, cx } from "../ui";

/*
 * Feature highlights on the home page (owner, 2026-12-02): the strongest parts of Folevi, each a drawn picture of
 * the app on a stage lit by a note theme, a title and one line, linking to its feature page. Pictures are the
 * feature pages' own (features/NewPictures.tsx, WritingPictures.tsx), so a change to the app is drawn once.
 * Facts: split view is up to MAX_PANES (3) notes (lib/app/tabs.tsx); the free apps keep a library in iCloud Drive,
 * Dropbox, Google Drive, a folder or the device (app/LibrarySetup.tsx); the Vault is end-to-end encrypted
 * (docs/VAULT_PLAN.md); Folevi Server is in Early Beta (lib/beta.ts).
 */

type Highlight = {
  title: string;
  line: string;
  href: string;
  art: string;
  picture: ReactNode;
  /** Spans the whole row on wide screens. */
  wide?: boolean;
  beta?: boolean;
};

const HIGHLIGHTS: Highlight[] = [
  {
    title: "Split view",
    line: "Up to three notes side by side, in panes you resize.",
    href: "/features/split-view-and-tabs",
    art: "art-16",
    picture: <SplitPicture />,
    wide: true,
  },
  {
    title: "Free apps, your own cloud",
    line: "The Mac, iPhone and iPad apps sync through iCloud Drive, Dropbox or Google Drive.",
    href: "/features/notes-on-your-devices",
    art: "art-49",
    picture: <SyncPlacesPicture />,
  },
  {
    title: "Vault",
    line: "Passwords, 2FA codes and private files, end-to-end encrypted.",
    href: "/features/vault",
    art: "art-03",
    picture: <VaultPicture />,
  },
  {
    title: "Folevi Server",
    line: "Run Folevi on your own NAS or Linux server.",
    href: "/server",
    art: "art-12",
    picture: <OwnServerPicture />,
    beta: true,
  },
  {
    title: "Publish to the web",
    line: "Turn any page into a site, with a theme, a password or an end date.",
    href: "/features/publish-to-the-web",
    art: "art-22",
    picture: <PublishPicture />,
  },
  {
    title: "Databases",
    line: "Tables, boards, galleries and calendars, with formulas.",
    href: "/features/databases",
    art: "art-31",
    picture: <DatabasePicture />,
    wide: true,
  },
];

export function Highlights() {
  return (
    <section id="highlights" aria-labelledby="highlights-title" className={cx(container, "scroll-mt-20")}>
      <div className={box}>
        <SectionHeading id="highlights-title" eyebrow="Highlights" title="What Folevi does best." />
        <ul className="mt-10 grid gap-x-5 gap-y-10 md:grid-cols-2">
          {HIGHLIGHTS.map((h) => (
            <li key={h.title} className={cx("min-w-0", h.wide && "md:col-span-2")}>
              <Link href={h.href} className="group flex h-full flex-col rounded-panel outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-4">
                <div
                  className={cx("mk-stage flex flex-1 items-center justify-center px-5 py-10 sm:px-10 sm:py-12", h.wide ? "min-h-[320px] pb-14 sm:pb-16" : "min-h-[300px]")}
                  style={{ ["--stage-art" as string]: artThumb(artById(h.art)) }}
                >
                  <div className="w-full transition-transform duration-300 ease-out group-hover:-translate-y-1 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0">
                    {h.picture}
                  </div>
                </div>
                <span className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="mk-text-h4">{h.title}</span>
                  {h.beta ? <BetaBadge /> : null}
                  <ArrowRight size={16} aria-hidden="true" className="text-muted transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
                </span>
                <span className="mt-1 max-w-[56ch] mk-text-body text-muted">{h.line}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mk-text-small mt-8 flex flex-wrap gap-x-6">
          <Link href="/features" className="mk-link inline-flex min-h-11 items-center gap-1.5">
            All features <ArrowRight size={15} aria-hidden="true" />
          </Link>
          <Link href="/changelog" className="mk-link inline-flex min-h-11 items-center gap-1.5">
            What changed lately <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </p>
      </div>
    </section>
  );
}
