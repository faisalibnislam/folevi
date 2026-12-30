"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { AiIcon } from "@/components/ai/AiIcon";
import { FoleviMark, LETTER_PATHS, MARK_DARK_SRC, MARK_SRC } from "@/components/brand/FoleviMark";
import type { CoverArt } from "@/lib/cover";
import { Mark } from "../fun";
import { HERO_STYLES } from "../home/heroStyles";
import { useSiteTheme } from "../SiteShell";
import { cx } from "../ui";
import { themeArt } from "./art";
import { Choices, FOCUS } from "./choices";
import { Loop } from "./Loop";
import { flat, Scene, Surface } from "./Scene";

/*
 * Stationery and goods: photographs of blank things (Scene.tsx) with the real logo, line or artwork laid over them, so a
 * print is always the exact artwork. They are ideas for things to make, not things on sale.
 */

function Logo({ white = false, className }: { white?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 2021 512" className={cx("block h-auto", className)} aria-hidden>
      <image href={white ? MARK_DARK_SRC : MARK_SRC} width="512" height="512" />
      {LETTER_PATHS.map((d) => <path key={d.slice(0, 16)} d={d} fill={white ? "#fff" : "#0B0B0C"} />)}
    </svg>
  );
}

/* The goods ----------------------------------------------------------------------------------------- */

const PRINTS = ["Logo", "Mark", "Line", "Artwork"] as const;
type PrintKind = (typeof PRINTS)[number];

/** One print in the middle of its box, `width` wide (in the box's own pixels). Artwork fills the box. */
function Print({ kind, white, width, theme }: { kind: PrintKind; white?: boolean; width: Record<Exclude<PrintKind, "Artwork">, number>; theme: CoverArt }) {
  if (kind === "Artwork") return <div className="brand-art absolute inset-0" style={themeArt(theme)} />;
  const w = width[kind];
  return (
    <div className="absolute inset-0 grid place-items-center">
      {kind === "Logo" ? (
        <div style={{ width: w }}><Logo white={white} className="w-full" /></div>
      ) : kind === "Mark" ? (
        // eslint-disable-next-line @next/next/no-img-element -- the mark's own file
        <img src={white ? MARK_DARK_SRC : MARK_SRC} alt="" style={{ width: w }} className="block max-w-none" />
      ) : (
        <p className="whitespace-nowrap text-center font-display font-semibold leading-[1.02] tracking-[-0.022em]" style={{ color: white ? "#fff" : "#0B0B0C", fontSize: `${w * 0.215}px`, ["--mk-violet" as string]: (white ? theme.accentDark : theme.accent) ?? "currentColor" }}>
          Start with
          <br />
          one <Mark kind="circle">note</Mark>.
        </p>
      )}
    </div>
  );
}

type GoodProps = { kind: PrintKind; art: CoverArt };
/** Every print of one kind on cloth: same box, three widths, and a smaller box for artwork. */
function Cloth({ kind, art, white, x, y, turn, logo, mark, line, picture }: GoodProps & { white?: boolean; x: number; y: number; turn?: number; logo: number; mark: number | { w: number; x: number; y: number }; line: number; picture: readonly [number, number, number, number] }) {
  const spot = kind === "Mark" && typeof mark === "object" ? mark : null;
  const quad = kind === "Artwork" ? flat(picture[0], picture[1], picture[2], picture[3], turn) : flat(spot?.x ?? x, spot?.y ?? y, 60, 30, turn);
  const [w, h] = kind === "Artwork" ? [picture[2] * 10, picture[3] * 10] : [600, 300];
  return (
    <Surface quad={quad} width={w} height={h} ink={white ? "light" : "dark"}>
      <Print kind={kind} white={white} theme={art} width={{ Logo: logo, Mark: spot?.w ?? (mark as number), Line: line }} />
    </Surface>
  );
}

const Card = ({ kind, art }: GoodProps) => (
  <>
    <Surface quad={[[40.4, 18.3], [91, 18.3], [91, 51.5], [40.4, 51.5]]} width={850} height={558} ink="dark">
      <div className="absolute left-[72px] top-16 text-[#17171A]">
        <p className="font-display text-[60px] font-semibold leading-[1.1]">Maya Chen</p>
        <p className="mt-1 text-[32px] leading-[1.35]">Design<br />folevi.com</p>
      </div>
      <span className="absolute bottom-14 right-14"><FoleviMark size={92} /></span>
    </Surface>
    <Surface quad={[[9.2, 41.6], [59.6, 41.6], [59.6, 74.8], [9.2, 74.8]]} width={850} height={558} ink="light">
      <Print kind={kind} white theme={art} width={{ Logo: 440, Mark: 210, Line: 470 }} />
    </Surface>
  </>
);
const Notebook = ({ kind, art }: GoodProps) =>
  kind === "Artwork" ? (
    <Surface quad={[[28.6, 9.3], [73.7, 9.3], [73.7, 78.9], [28.6, 78.9]]} width={451} height={696} ink="dark" className="brand-print-notebook">
      <Print kind={kind} theme={art} width={{ Logo: 0, Mark: 0, Line: 0 }} />
    </Surface>
  ) : (
    <Surface quad={flat(47.4, 44, 37, 60)} width={370} height={600} ink="dark">
      <Print kind={kind} theme={art} width={{ Logo: 210, Mark: 110, Line: 240 }} />
    </Surface>
  );
const Badge = ({ art }: GoodProps) => (
  <Surface quad={[[43.45, 48.3], [64.75, 48.6], [64.9, 84.4], [43.65, 84.3]]} width={540} height={905} ink="dark">
    <div className="brand-art absolute inset-x-0 top-[148px] h-[360px]" style={themeArt(art)} />
    <div className="absolute inset-x-12 bottom-14 flex items-end justify-between text-[#17171A]">
      <p>
        <span className="block font-display text-[84px] font-semibold leading-[1.1]">Maya</span>
        <span className="block text-[38px]">Design</span>
      </p>
      <FoleviMark size={104} />
    </div>
  </Surface>
);
const Box = ({ kind, art }: GoodProps) => (
  <>
    <Surface quad={[[25.8, 26.7], [86, 29.4], [78.7, 50.4], [12, 47.3]]} width={1000} height={730} ink="light">
      <Print kind={kind} white theme={art} width={{ Logo: 520, Mark: 260, Line: 560 }} />
    </Surface>
    <Surface quad={[[11.7, 47.7], [78.6, 50.9], [78.8, 69.4], [12.3, 65.7]]} width={1000} height={290} ink="light">
      <p className="absolute inset-0 grid place-items-center font-display text-[46px] font-semibold text-white/85">{kind === "Line" ? "folevi.com" : "Start with one note."}</p>
    </Surface>
  </>
);
const Letter = ({ kind, art }: GoodProps) => (
  <>
    <Surface quad={[[11.67, 7.92], [65, 7.92], [65, 83.33], [11.67, 83.33]]} width={700} height={990} ink="dark">
      <div className="absolute left-16 top-16"><Logo className="w-[180px]" /></div>
      <div className="absolute left-16 top-[180px] w-[540px] text-[21px] leading-[1.6] text-[#27272B]">
        <p>Hello Sam,</p>
        <p className="mt-3">Your welcome box is on its way: a notebook, a mug and a few stickers.</p>
        <p className="mt-3 font-display text-[28px] font-semibold">Maya</p>
      </div>
    </Surface>
    <Surface quad={[[32.33, 50.83], [88.33, 50.83], [88.33, 78.83], [32.33, 78.83]]} width={950} height={475} ink="light">
      <Print kind={kind} white theme={art} width={{ Logo: 380, Mark: 170, Line: 400 }} />
    </Surface>
  </>
);
const Shirt = (p: GoodProps) => <Cloth {...p} white x={50} y={30} logo={230} mark={{ w: 58, x: 59, y: 26 }} line={260} picture={[50, 44, 24, 30]} />;
const Tote = (p: GoodProps) => <Cloth {...p} x={50.2} y={56} logo={280} mark={170} line={320} picture={[50.2, 57, 31, 31]} />;
const Cap = (p: GoodProps) => <Cloth {...p} white x={50.7} y={37} logo={260} mark={120} line={250} picture={[50.7, 37, 19, 15]} />;
const Shorts = (p: GoodProps) => <Cloth {...p} white x={26.5} y={61} turn={4} logo={150} mark={66} line={150} picture={[25.5, 59.5, 12, 12]} />;
const Mug = ({ kind, art }: GoodProps) => (
  <Surface quad={kind === "Artwork" ? flat(44.3, 47.8, 44, 53.6) : flat(44.3, 47.5, 40, 40)} width={kind === "Artwork" ? 440 : 400} height={kind === "Artwork" ? 536 : 400} ink="dark" className={kind === "Artwork" ? "brand-print-mug" : undefined}>
    <Print kind={kind} theme={art} width={{ Logo: 280, Mark: 170, Line: 290 }} />
  </Surface>
);

const GOODS: { name: string; photo: string; Draw: (p: GoodProps) => ReactNode; big?: boolean }[] = [
  { name: "Business cards", photo: "studio-card", Draw: Card, big: true },
  { name: "T-shirt", photo: "studio-shirt", Draw: Shirt },
  { name: "Tote bag", photo: "studio-tote", Draw: Tote },
  { name: "Mug", photo: "studio-mug", Draw: Mug },
  { name: "Cap", photo: "studio-cap", Draw: Cap },
  { name: "Notebook", photo: "studio-notebook", Draw: Notebook },
  { name: "Badge", photo: "studio-badge", Draw: Badge },
  { name: "Letter", photo: "studio-letter", Draw: Letter, big: true },
  { name: "Welcome box", photo: "studio-box", Draw: Box },
  { name: "Shorts", photo: "studio-shorts", Draw: Shorts },
];

/** Ten things wearing whichever print is chosen. They keep still: these are products (owner, 2026-12-30). */
export function GoodsWall() {
  const { art, pick } = useSiteTheme();
  const [i, setI] = useState(0);
  const kind = PRINTS[i]!;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Choices
          label="Print"
          value={i}
          onPick={setI}
          items={[...PRINTS]}
        />
        <Choices
          label="Artwork"
          value={Math.max(0, HERO_STYLES.findIndex((a) => a.id === art.id))}
          onPick={(n) => {
            pick(HERO_STYLES[n]!);
            setI(PRINTS.indexOf("Artwork"));
          }}
          className="flex gap-2"
          item="brand-dot rounded-small pointer-coarse:p-1"
          items={HERO_STYLES.map((a) => (
            // eslint-disable-next-line @next/next/no-img-element -- a small ready-made thumbnail
            <img key={a.id} src={`/covers/${a.id}-thumb.webp`} alt={a.name} width={36} height={36} loading="lazy" decoding="async" className="block size-9 rounded-small object-cover" />
          ))}
        />
      </div>
      <div className="brand-goods mt-4 grid grid-flow-dense grid-cols-2 gap-3 lg:grid-cols-4">
        {GOODS.map(({ name, photo, Draw, big }) => (
          <figure key={photo} className={cx("relative", big && "col-span-2 row-span-2")}>
            <Scene photo={photo} className="brand-good rounded-panel" label={`${name} with ${kind === "Artwork" ? "an artwork" : `the ${kind.toLowerCase()}`}`} sizes={big ? "(min-width: 1024px) 510px, 82vw" : "(min-width: 1024px) 250px, 40vw"}>
              <Draw kind={kind} art={art} />
            </Scene>
            <figcaption className="mt-1.5 mk-text-caption text-(--color-text) lg:absolute lg:bottom-3 lg:left-4 lg:mt-0 lg:text-[#3F3F46]">{name}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

/* Stickers ------------------------------------------------------------------------------------------ */

type Peel = { name: string; x: number; y: number; r: number; node: ReactNode };

/** Stickers to push around: drag them, or move a focused one with the arrow keys. */
export function StickerSheet() {
  const { art } = useSiteTheme();
  const board = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState<Record<number, [number, number]>>({});
  const [top, setTop] = useState(0);
  const drag = useRef<{ i: number; x: number; y: number; from: [number, number] } | null>(null);
  const peels: Peel[] = [
    { name: "Folevi mark", x: 16, y: 32, r: -8, node: <FoleviMark size={92} /> },
    { name: "Foli AI", x: 80, y: 26, r: 10, node: <span className="block rounded-container bg-white p-3"><AiIcon size={76} /></span> },
    { name: "Logo", x: 49, y: 24, r: 3, node: <span className="block rounded-panel bg-white px-5 py-4"><Logo className="w-[130px]" /></span> },
    { name: "Start with one note", x: 30, y: 74, r: -4, node: <span className="block rounded-panel bg-[#0B0B0C] px-5 py-3.5 font-display mk-text-h4 text-white" style={{ color: "#fff" }}>Start with one note.</span> },
    { name: "Artwork", x: 62, y: 68, r: 7, node: <span className="brand-art block size-[96px] rounded-container border-4 border-white" style={themeArt(art)} /> },
    { name: "Command K", x: 86, y: 76, r: -10, node: <span className="block rounded-panel bg-white px-5 py-3 mk-text-h4">⌘K</span> },
  ];
  const at = (i: number): [number, number] => moved[i] ?? [peels[i]!.x, peels[i]!.y];
  const put = (i: number, x: number, y: number) => setMoved((m) => ({ ...m, [i]: [Math.min(94, Math.max(6, x)), Math.min(88, Math.max(12, y))] }));
  const down = (e: PointerEvent<HTMLButtonElement>, i: number) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { i, x: e.clientX, y: e.clientY, from: at(i) };
    setTop(i);
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    const box = board.current?.getBoundingClientRect();
    if (!d || !box) return;
    put(d.i, d.from[0] + ((e.clientX - d.x) / box.width) * 100, d.from[1] + ((e.clientY - d.y) / box.height) * 100);
  };
  const end = () => {
    drag.current = null;
  };
  const key = (e: KeyboardEvent, i: number) => {
    const [dx = 0, dy = 0] = { ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key] ?? [0, 0];
    if (!dx && !dy) return;
    e.preventDefault();
    const [x, y] = at(i);
    setTop(i);
    put(i, x + dx, y + dy);
  };
  return (
    <Loop what="the stickers" button="right-3 top-3">
      <div ref={board} className="relative h-[300px] overflow-hidden rounded-panel transition-colors duration-300" style={{ background: `color-mix(in oklab, ${art.accent ?? art.ink} 42%, #F5F5F7)` }}>
        {peels.map((p, i) => {
          const [x, y] = at(i);
          return (
            <button key={p.name} type="button" aria-label={`${p.name} sticker. Drag it, or move it with the arrow keys.`} title="Drag me" onPointerDown={(e) => down(e, i)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={(e) => key(e, i)} className={cx("brand-peel absolute cursor-grab rounded-container active:cursor-grabbing hover:z-20", FOCUS)} style={{ left: `${x}%`, top: `${y}%`, zIndex: top === i ? 10 : 1, ["--r" as string]: `${p.r}deg`, ["--delay" as string]: `${i * -700}ms` }}>
              <span className="brand-peel-in block">{p.node}</span>
            </button>
          );
        })}
      </div>
    </Loop>
  );
}
