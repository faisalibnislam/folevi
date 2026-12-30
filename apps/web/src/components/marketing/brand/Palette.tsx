"use client";

import { useRef, useState } from "react";
import { cx } from "../ui";
import { themeArt } from "./art";
import { useSiteTheme } from "../SiteShell";
import { HERO_STYLES } from "../home/heroStyles";
import { FOCUS, onArrows } from "./choices";
import { Value } from "./Values";
import { CHROME_GROUPS, tokens, type Theme } from "./data";

/** The neutral palette in light or dark, with each colour's values, and the pairs text is set in. */
export function ChromePalette() {
  const [theme, setTheme] = useState<Theme>("light");
  const c = tokens.chrome[theme];
  const themes: Theme[] = ["light", "dark"];
  return (
    <div>
      <div role="radiogroup" aria-label="Appearance" onKeyDown={(e) => onArrows(e, 2, themes.indexOf(theme), (i) => setTheme(themes[i]!))} className="mk-seg w-fit">
        {themes.map((t) => (
          <button key={t} type="button" role="radio" aria-checked={t === theme} tabIndex={t === theme ? 0 : -1} onClick={() => setTheme(t)} className={cx("mk-seg-item h-9 px-5 mk-text-small font-semibold pointer-coarse:h-11", FOCUS)}>
            {t === "light" ? "Light" : "Dark"}
          </button>
        ))}
      </div>

      <div className="mt-4">
        <ul className="grid gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-6">
          {CHROME_GROUPS.flatMap((group) => group.colors).map(({ token, name, role }) => (
            <li key={token} className="brand-swatch rounded-panel max-sm:grid max-sm:grid-cols-[64px_1fr]">
                    <span className="brand-swatch-fill block min-h-14 sm:h-20" style={{ background: `linear-gradient(${c[token]}, ${c[token]}), ${c.canvas}` }} aria-hidden />
                    <div className="px-3 py-2 max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:items-center max-sm:gap-x-2 sm:pb-3 sm:pt-2.5">
                      <div className="min-w-0">
                      <p className="mk-text-small font-semibold text-(--color-heading)">{name}</p>
                      <p className="mk-text-caption text-muted">{role}</p>
                      </div>
                      <div className="sm:mt-1"><Value color={c[token]} token={token} name={name} /></div>
                    </div>
                  </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** The five note themes the home page offers. Picking one recolours the site, exactly as it does there. */
export function ThemePalette() {
  const { art, pick } = useSiteTheme();
  const root = useRef<HTMLDivElement>(null);
  const index = Math.max(0, HERO_STYLES.findIndex((a) => a.id === art.id));
  const shown = HERO_STYLES[index]!;
  const values = [
    { name: "Paper", role: "The page", value: shown.paper },
    { name: "Ink", role: "The text", value: shown.ink },
    { name: "Accent", role: "Checks, links, drawn lines", value: shown.accent ?? shown.ink },
  ];
  return (
    <div className="grid gap-5">
      <div
        ref={root}
        role="radiogroup"
        aria-label="Note theme for this site"
        onKeyDown={(e) => onArrows(e, HERO_STYLES.length, index, (i) => pick(HERO_STYLES[i]!))}
        className="brand-rail grid gap-3 sm:grid-cols-5" style={{ ["--item" as string]: "112px" }}
      >
        {HERO_STYLES.map((a, i) => (
          <button
            key={a.id}
            type="button"
            role="radio"
            aria-checked={i === index}
            tabIndex={i === index ? 0 : -1}
            onClick={() => pick(a)}
            className={cx("brand-theme rounded-panel p-1 text-left hover:bg-(--color-surface-sunken)", FOCUS)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a small ready-made thumbnail */}
            <img src={`/covers/${a.id}-thumb.webp`} alt="" width={320} height={320} loading="lazy" decoding="async" className="block aspect-square w-full rounded-control object-cover" />
            <span className="block truncate px-1.5 py-1.5 mk-text-small font-semibold text-(--color-heading)">{a.name}</span>
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-panel md:grid md:grid-cols-[1.1fr_1fr]" style={{ background: shown.paper, color: shown.ink }}>
        <div className="brand-art flex h-32 items-end p-5 sm:h-40 md:h-auto" style={themeArt(shown, `linear-gradient(180deg, transparent, color-mix(in oklab, ${shown.accent ?? shown.ink} 42%, black))`)}>
          <p className="mk-text-h3 text-white" style={{ color: "#fff" }}>
            {shown.name}
          </p>
        </div>
        <dl className="p-5">
          {values.map((v) => {
            return (
              <div key={v.name} className="brand-theme-row grid grid-cols-[28px_1fr_156px] items-center gap-3 py-2.5">
                <span className="size-7 rounded-chip" style={{ background: v.value, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${shown.ink} 20%, transparent)` }} aria-hidden />
                <dt className="min-w-0 mk-text-small">
                  <span className="block font-semibold">{v.name}</span>
                  <span className="block mk-text-caption">{v.role}</span>
                </dt>
                <dd>
                  <Value color={v.value} token={`${shown.name} ${v.name.toLowerCase()}`} name={`${shown.name} ${v.name}`} />
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
    </div>
  );
}
