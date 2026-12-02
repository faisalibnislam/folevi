import Link from "next/link";
import { artById, artThumb } from "../product/Replica";
import { SlashDemo } from "./SlashDemo";
import { Icon } from "../icons";
import { SectionHeading, box, container, cx } from "../ui";
import { Hand, Mark } from "../fun";

/*
 * What the "/" menu inserts, in three short lines. Labels are the slash menu's own
 * (components/editor/EditorMenus.tsx, slashItems). The picture is an animated replica (SlashDemo).
 */

export function SlashSection() {
  return (
    <section id="slash" aria-labelledby="slash-title" className={cx(container, "scroll-mt-20")}>
      <div className={cx(box, "relative")}>
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
          <div>
            <SectionHeading id="slash-title" eyebrow="The / menu" title={
                <>
                  Type / and <Mark>pick</Mark> what comes next.
                </>
              }
            />
            <p className="mk-text-lead mt-5 max-w-[46ch]">
              A few letters find the block: a table, a to-do list, a flowchart, a whiteboard or an audio recording.
            </p>
            <Link href="/features/blocks" className="mk-link mt-5 mk-text-small inline-flex min-h-11 items-center gap-1.5">
              Blocks and the / menu <Icon name="arrow-right" size={15} />
            </Link>
          </div>
          <div className="relative">
            <div aria-hidden="true" className="pointer-events-none absolute -top-9 right-6 z-10 max-lg:hidden">
              <Hand rotate={5} arrow="down-right">
                it plays by itself
              </Hand>
            </div>
            <div className="mk-stage px-3 py-8 sm:px-10 sm:py-10" style={{ ["--stage-art" as string]: artThumb(artById("art-30")) }}>
              <SlashDemo />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
