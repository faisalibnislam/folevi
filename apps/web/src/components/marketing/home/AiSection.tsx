import Link from "next/link";
import type { ReactNode } from "react";
import { Cpu, KeyRound, Power } from "lucide-react";
import { AiIcon } from "@/components/ai/AiIcon";
import { MONTHLY_CREDITS, TIER_NAMES } from "@/lib/plans";
import { Icon } from "../icons";
import { AskDemo } from "../demos/AskDemo";
import { CatchUpDemo } from "../demos/CatchUpDemo";
import { EditDemo } from "../demos/EditDemo";
import { FlowchartDemo } from "../demos/FlowchartDemo";
import { artById, artThumb } from "../product/Replica";
import { Kbd, box, container, cx } from "../ui";
import { Mark } from "../fun";

/*
 * Foli AI on the home page (owner, 2026-12-02: "vastly improve this area"): the working demos in a grid (Ask, and Edit
 * beside it; then a wide flowchart and Catch me up), each on a stage lit by a note theme, and a strip of
 * the three controls people ask about first. Facts: own keys are OpenAI, Anthropic or Google and use no credits
 * (lib/local/ai/catalog.ts); Apple's on-device model runs in a library on the device (ShellAI.swift); Foli AI can be
 * turned off for yourself or a workspace (schema.ts); credits from MONTHLY_CREDITS. The full list is on /foli-ai.
 */

function Demo({ art, title, line, picture, className }: { art: string; title: string; line: ReactNode; picture: ReactNode; className?: string }) {
  return (
    // Each demo takes two rows of the grid (picture, then text) as a subgrid, so the pictures in a row end level
    // and their titles start level, however the lines wrap.
    <li className={cx("row-span-2 grid min-w-0 grid-rows-subgrid gap-y-4", className)}>
      <div className="mk-stage flex items-center px-4 py-9 sm:px-6 sm:py-10" style={{ ["--stage-art" as string]: artThumb(artById(art)) }}>
        <div className="w-full">{picture}</div>
      </div>
      <div>
        <h3 className="mk-text-h4">{title}</h3>
        <p className="mt-1 max-w-[48ch] mk-text-body text-muted">{line}</p>
      </div>
    </li>
  );
}

const CONTROLS: Array<{ icon: ReactNode; title: string; line: string }> = [
  { icon: <KeyRound size={18} strokeWidth={1.25} />, title: "Your own key", line: "OpenAI, Anthropic or Google. It uses no credits." },
  { icon: <Cpu size={18} strokeWidth={1.25} />, title: "On your device", line: "Apple’s on-device model in the free Mac, iPhone and iPad apps." },
  { icon: <Power size={18} strokeWidth={1.25} />, title: "Off when you like", line: "For yourself, or for a whole workspace." },
];

export function AiSection() {
  return (
    <section id="ai" aria-labelledby="ai-title" className={cx(container, "scroll-mt-20")}>
      <div className={cx(box, "mk-tint relative")}>
        <h2 id="ai-title" className="mk-text-h2">
          <span className="flex items-center gap-3">
            <AiIcon size={52} /> Foli AI
          </span>
          <span className="block">
            Ask, write and draw with <Mark>your notes.</Mark>
          </span>
        </h2>
        <p className="mk-text-lead mt-4 max-w-[54ch]">
          It reads only the notes you can open and asks before it changes anything. Press <Kbd>⌘J</Kbd> anywhere.
        </p>

        <ul className="mt-12 grid gap-x-6 gap-y-4 md:grid-cols-2 lg:grid-cols-3 [&>li:nth-child(n+2)]:max-md:mt-6 md:[&>li:nth-child(n+3)]:mt-6 lg:[&>li:nth-child(n+3)]:mt-6 lg:[&>li:nth-child(2)]:mt-0">
          <Demo
            art="art-49"
            title="Ask your notes"
            line="Answers with links to the notes it used."
            picture={<AskDemo compact />}
          />
          <Demo art="art-16" title="Edit a selection" line="Rewrite, shorten or translate, and see the change first." picture={<EditDemo compact />} className="lg:col-span-2" />
          <Demo art="art-03" title="Draw it" line="A flowchart from a sentence. Mind maps and charts too." picture={<FlowchartDemo />} className="lg:col-span-2" />
          <Demo art="art-12" title="Catch me up" line="A short brief of your week, on Home." picture={<CatchUpDemo />} />
        </ul>

        <ul className="mt-12 grid gap-3 sm:grid-cols-3">
          {CONTROLS.map((c) => (
            <li key={c.title} className="mk-card flex items-start gap-3 p-5">
              <span aria-hidden="true" className="mk-tile flex-none text-(--color-heading)">
                {c.icon}
              </span>
              <span className="min-w-0">
                <span className="block mk-text-h4">{c.title}</span>
                <span className="mt-0.5 block mk-text-small text-muted">{c.line}</span>
              </span>
            </li>
          ))}
        </ul>

        <p className="mk-text-small mt-8 flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link href="/foli-ai" className="mk-link inline-flex min-h-11 items-center gap-1.5">
            Everything Foli AI does <Icon name="arrow-right" size={15} />
          </Link>
          <span className="text-muted">
            {TIER_NAMES.free} includes {MONTHLY_CREDITS.free} AI credits a month.
          </span>
        </p>
      </div>
    </section>
  );
}
