"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { AiMark } from "@/components/ai/AiMark";
import { LETTER_PATHS, MARK_DARK_SRC, MARK_SRC } from "@/components/brand/FoleviMark";
import type { CoverArt } from "@/lib/cover";
import { Mark } from "../fun";
import { useSiteTheme } from "../SiteShell";
import { cx } from "../ui";
import { themeArt } from "./art";
import { Loop, PauseButton, useRunning } from "./Loop";
import { Scene, Surface } from "./Scene";
import { TypingWord } from "./TypingWord";
import { useAutoplay } from "./useAutoplay";
import { useNear } from "./useNear";

/*
 * Social posts and ads, as live HTML at their real sizes: on a phone, a street poster and a billboard (photographs with
 * the layout on the screen), then flat. Every line of copy is one Folevi uses. They follow the site's theme.
 */

const Logo = ({ white, w }: { white?: boolean; w: number }) => (
  <svg viewBox="0 0 2021 512" width={w} height={(w * 512) / 2021} className="block flex-none">
    <image href={white ? MARK_DARK_SRC : MARK_SRC} width="512" height="512" />
    {LETTER_PATHS.map((d) => <path key={d.slice(0, 16)} d={d} fill={white ? "#fff" : "#0B0B0C"} />)}
  </svg>
);
const deep = (art: CoverArt, from = 20, to = 88) => {
  const tint = `color-mix(in oklab, ${art.accent ?? art.ink} 42%, black)`;
  return `linear-gradient(180deg, color-mix(in oklab, ${tint} ${from}%, transparent), color-mix(in oklab, ${tint} ${to}%, transparent))`;
};
const TITLE = "font-display font-semibold tracking-[-0.024em]";

/* On the street and in the hand --------------------------------------------------------------------- */

/** Three stories, one after another, with the bars every story has at its top. */
function Story({ art }: { art: CoverArt }) {
  const running = useRunning();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setI((n) => (n + 1) % 3), 3400);
    return () => clearInterval(timer);
  }, [running]);
  const dark = i !== 1;
  return (
    <div className="absolute inset-0" style={{ color: dark ? "#fff" : art.ink }}>
      <div key={i} className="brand-print-in absolute inset-0">
        {i === 0 ? (
          <div className="brand-art absolute inset-0 flex flex-col justify-end px-11 pb-[120px]" style={themeArt(art, deep(art))}>
            <p className={cx(TITLE, "text-[92px] leading-[0.98]")}>Start with one note.</p>
          </div>
        ) : i === 1 ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-14 px-11 text-center" style={{ background: art.paper }}>
            <AiMark size={220} thinking={running} />
            <p className={cx(TITLE, "text-[72px] leading-[1.02]")}>The AI that knows your notes.</p>
          </div>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-12 bg-[#0B0B0C] px-11 text-center">
            <p className={cx(TITLE, "text-[88px] leading-none")}>Every app is free.</p>
            <span className="rounded-container bg-white px-10 py-5 text-[32px] font-semibold text-[#0B0B0C]">Download for Mac</span>
          </div>
        )}
      </div>
      <div className="absolute inset-x-9 top-12 flex gap-2">
        {[0, 1, 2].map((n) => (
          <span key={n} className="h-1.5 flex-1 overflow-hidden rounded-tiny bg-current/30">
            <span key={i} className={cx("block h-full origin-left bg-current", n > i && "scale-x-0", n === i && "brand-story-bar")} />
          </span>
        ))}
      </div>
      <p className="absolute left-9 top-[72px] flex items-center gap-3.5 text-[26px] font-semibold">
        {/* eslint-disable-next-line @next/next/no-img-element -- the mark's own file */}
        <img src={dark ? MARK_DARK_SRC : MARK_SRC} alt="" width={52} height={52} /> folevi
      </p>
    </div>
  );
}

function Poster({ art }: { art: CoverArt }) {
  return (
    <div className="absolute inset-0 flex flex-col" style={{ background: art.paper, color: art.ink }}>
      <div className="brand-art brand-drift flex-1" style={themeArt(art)} />
      <div className="px-16 pb-16 pt-14">
        <p className={cx(TITLE, "text-[136px] leading-[0.98]")}>
          Start with one <Mark kind="circle">note</Mark>.
        </p>
        <div className="mt-16 flex items-end justify-between">
          <p className="text-[38px] leading-[1.3]">Free on your Mac,<br />iPhone and iPad</p>
          <Logo w={300} />
        </div>
      </div>
    </div>
  );
}

function Billboard({ art }: { art: CoverArt }) {
  return (
    <div className="brand-art absolute inset-0 text-white" style={themeArt(art, deep(art, 55, 80))}>
      <p className={cx(TITLE, "absolute left-14 top-[88px] text-[88px] leading-[1.06]")}>
        Folevi is a digital
        <br />
        workspace for <TypingWord />
      </p>
      <div className="absolute bottom-14 left-14 right-14 flex items-end justify-between">
        <Logo white w={250} />
        <span className="text-[30px] font-semibold">folevi.com</span>
      </div>
    </div>
  );
}

export function StreetAds() {
  const { art } = useSiteTheme();
  return (
    <Loop what="the ads in the street" className="grid grid-cols-[2fr_3fr] gap-3 lg:grid-cols-[4fr_6fr_9fr]" button="right-3 bottom-3">
      <Scene photo="phone" ratio={1.5} label="A phone in a hand, playing Folevi’s stories" sizes="(min-width: 1024px) 220px, 32vw" className="rounded-panel">
        <Surface ratio={1.5} quad={[[23.05, 10.8], [76.35, 10.8], [76.35, 86.45], [23.05, 86.45]]} width={544} height={1160} style={{ clipPath: "inset(0 round 62px)" }}>
          <Story art={art} />
        </Surface>
      </Scene>
      <Scene photo="shelter" label="A Folevi poster at a bus stop" sizes="(min-width: 1024px) 330px, 47vw" className="rounded-panel">
        <Surface quad={[[29.35, 14.9], [70.6, 14.9], [70.65, 81.9], [29.45, 81.9]]} width={1000} height={1626}>
          <Poster art={art} />
        </Surface>
      </Scene>
      <Scene photo="billboard" ratio={2 / 3} label="A Folevi billboard on a building at dusk" sizes="(min-width: 1024px) 490px, 82vw" className="rounded-panel max-lg:order-first max-lg:col-span-2">
        <Surface ratio={2 / 3} quad={[[22.6, 15.7], [81.45, 36.95], [81.4, 73.75], [22.5, 70.8]]} width={1100} height={500}>
          <Billboard art={art} />
        </Surface>
      </Scene>
    </Loop>
  );
}

/* Posts --------------------------------------------------------------------------------------------- */

/** A layout at its real size, drawn as wide as it's given. */
function Sheet({ width, height, label, children, className }: { width: number; height: number; label: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const near = useNear(ref);
  return (
    <div ref={ref} role="img" aria-label={label} className={cx("brand-screen rounded-panel bg-(--mk-well)", className)} style={{ aspectRatio: `${width} / ${height}`, ["--screen-w" as string]: `${width}px` }}>
      {near ? (
        <div aria-hidden className="brand-screen-canvas select-none" style={{ width, height }}>
          {children}
        </div>
      ) : null}
    </div>
  );
}

const CARDS: [string, string, string, string][] = [
  ["Spring launch", "#EAFAF4", "#0B362B", "art-03"],
  ["Content plan", "#EFF7FF", "#0C2C52", "art-16"],
  ["Onboarding", "#FFF3F0", "#4E1D17", "art-09"],
];

export function Posts() {
  const { art } = useSiteTheme();
  const root = useRef<HTMLDivElement>(null);
  const { playing, running, setPlaying } = useAutoplay(root);
  return (
    <div ref={root} data-run={running} className="brand-loop relative grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Sheet width={540} height={675} label="Post: The AI that knows your notes.">
        <div className="absolute inset-0 flex flex-col items-center justify-between px-10 pb-12 pt-[72px] text-center" style={{ background: art.paper, color: art.ink }}>
          <AiMark size={230} thinking={running} />
          <p className={cx(TITLE, "text-[58px] leading-[1.02]")}>The AI that knows your notes.</p>
        </div>
      </Sheet>
      <Sheet width={540} height={675} label="Post: Docs, tasks, databases and your team, in one place.">
        <div className="brand-art absolute inset-0" style={themeArt(art, deep(art, 30, 88))} />
        {CARDS.map(([title, paper, ink, id], n) => (
          <div key={id} className="brand-fan absolute left-1/2 top-[64px] flex h-[280px] w-[220px] overflow-hidden rounded-r-control rounded-l-tiny shadow-(--shadow-floating)" style={{ background: paper, color: ink, ["--n" as string]: n - 1 }}>
            <span className="w-5 bg-cover" style={{ backgroundImage: `url("/covers/${id}-thumb.webp")` }} />
            <span className="p-5 font-display text-[26px] font-semibold leading-tight">{title}</span>
          </div>
        ))}
        <p className={cx(TITLE, "absolute inset-x-10 bottom-12 text-[46px] leading-[1.06] text-white")}>Docs, tasks, databases and your team, in one place.</p>
      </Sheet>
      <Sheet width={540} height={675} label="Post: Every app is free. Cloud when you want it.">
        <div className="absolute inset-0 flex flex-col justify-between bg-[#0B0B0C] p-11 text-white">
          <Logo white w={190} />
          <p className={cx(TITLE, "text-[76px] leading-none")}>Every app is free.</p>
          <p className="text-[27px] text-white/75">Cloud when you want it.</p>
        </div>
      </Sheet>
      <Sheet width={540} height={675} label="Post: Your Vault. Only you can open it.">
        <div className="absolute inset-0 flex flex-col justify-between p-11 text-white" style={{ background: `color-mix(in oklab, ${art.accent ?? art.ink} 82%, black)` }}>
          <span className="brand-lock grid size-[150px] place-items-center rounded-container bg-white/12"><Lock size={76} /></span>
          <p className={cx(TITLE, "text-[70px] leading-none")}>Only you can open it.</p>
          <p className="flex items-center justify-between text-[27px] text-white/80">Vault <Logo white w={130} /></p>
        </div>
      </Sheet>
      <PauseButton playing={playing} onClick={() => setPlaying(!playing)} what="the posts" className="absolute -top-12 right-0" />
    </div>
  );
}

/* Ads ----------------------------------------------------------------------------------------------- */

/** Two lines taking turns in one place. */
const Swap = ({ children, className }: { children: [ReactNode, ReactNode]; className?: string }) => (
  <span className={cx("brand-swap grid", className)}>
    <span>{children[0]}</span>
    <span className="brand-swap-b">{children[1]}</span>
  </span>
);
const Cta = ({ children, className }: { children: ReactNode; className?: string }) => <span className={cx("inline-grid flex-none place-items-center whitespace-nowrap rounded-control bg-white font-semibold text-[#0B0B0C]", className)}>{children}</span>;

export function DisplayAds() {
  const { art } = useSiteTheme();
  const tone = `linear-gradient(90deg, color-mix(in oklab, ${art.accent ?? art.ink} 42%, black) 20%, transparent 130%)`;
  return (
    <Loop what="the banner ads" className="grid grid-cols-[1.2fr_1fr] gap-3 lg:grid-cols-[1fr_190px] lg:grid-rows-[auto_1fr]" button="right-0 -top-12">
      <Sheet width={970} height={250} label="Billboard ad, 970 by 250" className="max-lg:col-span-2">
        <div className="brand-art absolute inset-0 flex items-center justify-between px-12 text-white" style={themeArt(art, tone)}>
          <div>
            <Logo white w={130} />
            <Swap className={cx(TITLE, "mt-5 text-[62px] leading-none")}>{["Start with one note.", "Every app is free."]}</Swap>
          </div>
          <Cta className="h-14 px-7 text-[20px]">Open the web app</Cta>
        </div>
      </Sheet>
      <Sheet width={300} height={600} label="Half page ad, 300 by 600" className="max-lg:order-last lg:row-span-2">
        <div className="absolute inset-0 flex flex-col" style={{ background: art.paper, color: art.ink }}>
          <div className="brand-art brand-drift h-[270px]" style={themeArt(art)} />
          <div className="flex flex-1 flex-col justify-between p-6">
            <Swap className={cx(TITLE, "text-[42px] leading-none")}>{["Start with one note.", "Ask your notes."]}</Swap>
            <span className="grid h-12 place-items-center rounded-control bg-[#0B0B0C] text-[17px] font-semibold text-white">Download for Mac</span>
            <Logo w={104} />
          </div>
        </div>
      </Sheet>
      <div className="contents lg:grid lg:grid-cols-[190px_1fr] lg:items-end lg:gap-3">
        <div className="grid content-start gap-3">
          <Sheet width={300} height={250} label="Medium rectangle ad, 300 by 250">
            <div className="absolute inset-0 flex flex-col items-start justify-between bg-[#0B0B0C] p-6 text-white">
              <Logo white w={96} />
              <Swap className={cx(TITLE, "text-[38px] leading-none")}>{["Every app is free.", "Cloud when you want it."]}</Swap>
              <Cta className="h-10 px-4 text-[15px]">Free to start</Cta>
            </div>
          </Sheet>
          <Sheet width={300} height={250} label="Medium rectangle ad for Foli AI, 300 by 250" className="lg:hidden">
            <div className="absolute inset-0 flex flex-col items-start justify-between p-6" style={{ background: art.paper, color: art.ink }}>
              <AiMark size={52} />
              <p className={cx(TITLE, "text-[31px] leading-none")}>The AI that knows your notes.</p>
              <Logo w={96} />
            </div>
          </Sheet>
        </div>
        <div className="grid gap-3 max-lg:order-first max-lg:col-span-2">
          <Sheet width={728} height={90} label="Leaderboard ad, 728 by 90">
            <div className="brand-art absolute inset-0 flex items-center justify-between px-6 text-white" style={themeArt(art, tone)}>
              <Logo white w={124} />
              <Swap className={cx(TITLE, "text-center text-[30px] leading-none")}>{["Ask your notes.", "Every app is free."]}</Swap>
              <Cta className="h-11 px-5 text-[15px]">Open the web app</Cta>
            </div>
          </Sheet>
          <Sheet width={728} height={90} label="Leaderboard ad on paper, 728 by 90">
            <div className="absolute inset-0 flex items-center justify-between px-6" style={{ background: art.paper, color: art.ink }}>
              <Logo w={124} />
              <Swap className={cx(TITLE, "text-center text-[30px] leading-none")}>{["Start with one note.", "The AI that knows your notes."]}</Swap>
              <span className="grid h-11 place-items-center rounded-control bg-[#0B0B0C] px-5 text-[15px] font-semibold text-white">Free to start</span>
            </div>
          </Sheet>
        </div>
      </div>
    </Loop>
  );
}
