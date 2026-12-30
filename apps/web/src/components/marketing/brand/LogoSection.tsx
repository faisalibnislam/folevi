import type { ReactNode } from "react";
import { FoleviLogo, FoleviMark } from "@/components/brand/FoleviMark";
import { CopyValue } from "./copy";
import { Anatomy, FoliStage, IconLab, LogoStage } from "./LogoLab";
import { Part, Section } from "./pieces";
import { Rail } from "./Rail";

const GUIDE = "/brand/guide";

function Place({ name, size, children, className }: { name: string; size: string; children: ReactNode; className?: string }) {
  return (
    <figure className={className}>
      <div className="mk-panel grid h-[160px] place-items-center overflow-hidden rounded-panel p-4 sm:h-[150px] sm:p-4">{children}</div>
      <figcaption className="mt-2.5 flex justify-between gap-3 mk-text-small">
        <span className="font-semibold text-(--color-heading)">{name}</span>
        <span className="tabular-nums text-muted">{size}</span>
      </figcaption>
    </figure>
  );
}

const FILES: { use: string; file: string | null }[] = [
  { use: "Logo in the app and on the website", file: null },
  { use: "Mark on a light background", file: "/brand/folevi-mark.svg" },
  { use: "Mark on a dark background", file: "/brand/folevi-mark-dark.svg" },
  { use: "Email header", file: "/brand/email/folevi-logo@2x.png" },
  { use: "Email header in dark mode", file: "/brand/email/folevi-logo-dark@2x.png" },
  { use: "Installed web app", file: "/icons/icon-512.png" },
  { use: "Browser tab", file: "/favicon.ico" },
];

export function LogoSection() {
  return (
    <Section id="logo" title="Logo" lead="Black, or white when it’s reversed.">
      <Part title="The logo and the mark">
        <LogoStage />
      </Part>

      <Part title="How it’s built">
        <Anatomy />
      </Part>

      <Part title="Where it sits, at real size">
        <Rail label="Places the logo appears" item={280} className="grid gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-5">
          <Place name="Sidebar" size="26 px">
            <div className="flex h-[52px] w-[156px] items-center rounded-control bg-(--color-surface) px-4 text-(--color-heading) shadow-(--shadow-hairline)">
              <FoleviLogo height={26} title={null} />
            </div>
          </Place>
          <Place name="Phone bar" size="24 px">
            <div className="flex h-16 w-full max-w-[390px] items-center justify-between rounded-control bg-(--color-surface) px-4 text-(--color-heading) shadow-(--shadow-hairline)">
              <FoleviLogo height={24} title={null} />
            </div>
          </Place>
          <Place name="Sign in" size="28 px">
            <div className="w-full max-w-[320px] text-(--color-heading)">
              <FoleviLogo height={28} title={null} />
              <div className="mt-6 h-10 rounded-t-container bg-(--color-surface) shadow-(--shadow-hairline)" />
            </div>
          </Place>
          <Place name="Closing line" size="48 px">
            <FoleviMark size={48} />
          </Place>
          <Place name="Mac menu bar" size="16 px">
            <div className="flex h-9 items-center gap-5 rounded-chip bg-(--color-surface) px-4 mk-text-small text-ink shadow-(--shadow-hairline)">
              {/* eslint-disable-next-line @next/next/no-img-element -- a 12 px glyph */}
              <img src={`${GUIDE}/menu-bar.png`} alt="The F in the menu bar" width={12} height={16} />
              <span className="tabular-nums">9:41</span>
            </div>
          </Place>
        </Rail>
      </Part>

      <Part title="App icon">
        <IconLab />
      </Part>

      <Part title="Foli AI’s mark">
        <FoliStage />
      </Part>

      <details className="group">
        <summary className="mk-btn mk-btn-secondary h-10 w-fit cursor-pointer list-none px-4 mk-text-small pointer-coarse:h-11 [&::-webkit-details-marker]:hidden">Which file to use</summary>
        <div className="mt-4">
        <ul className="border-b mk-hair">
          {FILES.map((f) => (
            <li key={f.use} className="grid border-t mk-hair py-2 sm:py-3.5 sm:grid-cols-2 sm:items-center sm:gap-6">
              <span className="mk-text-small font-semibold text-(--color-heading)">{f.use}</span>
              {f.file ? <CopyValue value={f.file} label={f.use} /> : <span className="mk-text-caption text-muted">Built in</span>}
            </li>
          ))}
        </ul>
        </div>
      </details>
    </Section>
  );
}
