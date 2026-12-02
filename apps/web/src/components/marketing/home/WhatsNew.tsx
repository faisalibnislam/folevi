import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, Columns3, LockKeyhole, Server } from "lucide-react";
import { AiIcon } from "@/components/ai/AiIcon";
import { BetaBadge } from "../Beta";
import { SectionHeading, box, container, cx } from "../ui";

/*
 * The newest parts of Folevi, one line each, linking to where they're explained. Facts: split view is up to
 * MAX_PANES (3) notes in resizable panes (lib/app/tabs.tsx, app/NotePanes.tsx); the Vault is always end-to-end
 * encrypted (docs/VAULT_PLAN.md); Folevi Server is in Early Beta (lib/beta.ts); Foli AI answers with sources.
 */

const ITEMS: Array<{ icon: ReactNode; title: string; body: string; href: string; beta?: boolean }> = [
  {
    icon: <Columns3 size={20} strokeWidth={1.25} />,
    title: "Split view",
    body: "Up to three notes side by side, in panes you resize.",
    href: "/features/split-view-and-tabs",
  },
  {
    icon: <LockKeyhole size={20} strokeWidth={1.25} />,
    title: "Vault",
    body: "Passwords, 2FA codes and private files, end-to-end encrypted.",
    href: "/features/vault",
  },
  {
    icon: <Server size={20} strokeWidth={1.25} />,
    title: "Folevi Server",
    body: "Run Folevi on your own NAS or Linux server.",
    href: "/server",
    beta: true,
  },
  {
    icon: <AiIcon size={20} />,
    title: "Foli AI",
    body: "Ask your notes and get answers with sources.",
    href: "/foli-ai",
  },
];

export function WhatsNew() {
  return (
    <section id="new" aria-labelledby="new-title" className={cx(container, "scroll-mt-20")}>
      <div className={box}>
        <SectionHeading id="new-title" eyebrow="New in Folevi" title="What’s new." />
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {ITEMS.map((item) => (
            <li key={item.title} className="min-w-0">
              <Link href={item.href} className="mk-card group flex h-full flex-col gap-3 p-5 transition-transform hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0">
                <span className="mk-tile flex-none self-start text-(--color-heading)">{item.icon}</span>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="mk-text-h4">{item.title}</span>
                  {item.beta ? <BetaBadge /> : null}
                  <ArrowRight size={15} aria-hidden="true" className="text-muted transition-transform group-hover:translate-x-0.5" />
                </span>
                <span className="mk-text-body text-muted">{item.body}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mk-text-small mt-6">
          <Link href="/changelog" className="mk-link inline-flex min-h-11 items-center gap-1.5">
            Everything in the changelog <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </p>
      </div>
    </section>
  );
}
