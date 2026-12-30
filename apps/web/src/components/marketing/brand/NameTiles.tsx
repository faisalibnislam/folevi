import type { ReactNode } from "react";
import { Cloud, Fingerprint, Server } from "lucide-react";
import { AiIcon } from "@/components/ai/AiIcon";
import { FoleviMark } from "@/components/brand/FoleviMark";
import { cx } from "../ui";

/** A small map of linked notes, for Foli DNA. */
const Dna = () => (
  <svg viewBox="0 0 120 80" className="h-14 w-[84px]">
    {[[20, 58, 52, 24], [52, 24, 84, 50], [84, 50, 104, 18], [52, 24, 104, 18], [20, 58, 84, 50]].map((l) => (
      <line key={l.join()} x1={l[0]} y1={l[1]} x2={l[2]} y2={l[3]} stroke="var(--color-line-strong)" strokeWidth="1.5" />
    ))}
    {[[20, 58, 7, "#006E58"], [52, 24, 10, "#7C6FEF"], [84, 50, 8, "#D9603F"], [104, 18, 6, "#3B7DD8"]].map(([x, y, r, c]) => (
      <circle key={String(x)} cx={x} cy={y} r={r} fill={String(c)} className="brand-dna" style={{ animationDelay: `${Number(x) * 12}ms` }} />
    ))}
  </svg>
);

const TILES: { name: string; text: string; picture: ReactNode; wide?: boolean }[] = [
  { name: "Folevi", text: "The product and the free apps", picture: <FoleviMark size={48} /> },
  { name: "Folevi Cloud", text: "The web app, sharing, teams", picture: <Cloud size={44} /> },
  { name: "Foli AI", text: "Always both words", picture: <AiIcon size={48} /> },
  { name: "Vault", text: "Encrypted, only yours", picture: <Fingerprint size={44} /> },
  { name: "Foli DNA", text: "The map of your notes", picture: <Dna /> },
  { name: "Folevi Server", text: "Coming soon", picture: <Server size={42} className="opacity-40" /> },
];

export function NameTiles() {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {TILES.map((t) => (
        <li key={t.name} className={cx("mk-panel brand-tile grid min-h-[150px] grid-rows-[1fr_auto] gap-3 rounded-panel p-4  text-(--color-heading)")}>
          <span className="grid place-items-center" aria-hidden>{t.picture}</span>
          <span>
            <span className="block font-display mk-text-h4">{t.name}</span>
            <span className="block mk-text-small text-muted">{t.text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
