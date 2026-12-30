"use client";

import { useRef, type CSSProperties, type ReactNode } from "react";
import { cx } from "../ui";
import { useNear } from "./useNear";

/*
 * A photograph with something laid on it in perspective. The photographs show blank things (made with ChatGPT and
 * Gemini for this page; the goods are on one studio gray); the logo, artwork and layouts on them are the real ones, drawn in HTML. Everything is placed in the photo's
 * own units, then scaled to the width it gets, as Screens.tsx does.
 */

export type Point = readonly [number, number];
/** Corners of a surface in % of the photo: top left, top right, bottom right, bottom left. */
export type Quad = readonly [Point, Point, Point, Point];

/** The matrix that carries a w x h box onto four corners (a projective map). */
function onto(w: number, h: number, [p0, p1, p2, p3]: Quad): string {
  const [dx1, dy1, dx2, dy2] = [p1[0] - p2[0], p1[1] - p2[1], p3[0] - p2[0], p3[1] - p2[1]];
  const [sx, sy] = [p0[0] - p1[0] + p2[0] - p3[0], p0[1] - p1[1] + p2[1] - p3[1]];
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den;
  const k = (dx1 * sy - sx * dy1) / den;
  const m = [
    (p1[0] - p0[0] + g * p1[0]) / w, (p1[1] - p0[1] + g * p1[1]) / w, 0, g / w,
    (p3[0] - p0[0] + k * p3[0]) / h, (p3[1] - p0[1] + k * p3[1]) / h, 0, k / h,
    0, 0, 1, 0,
    p0[0], p0[1], 0, 1,
  ];
  return `matrix3d(${m.map((v) => +v.toFixed(9)).join(",")})`;
}

/** The photo's width in the units everything on it is measured in. */
const WIDE = 1000;

export function Scene({ photo, ratio = 1, label, sizes, children, className }: { photo: string; /** Height over width. */ ratio?: number; label: string; sizes: string; children: ReactNode; className?: string }) {
  const small = photo === "billboard" ? 760 : 560;
  const large = photo === "billboard" ? 1400 : photo === "phone" ? 900 : 1200;
  const ref = useRef<HTMLDivElement>(null);
  const near = useNear(ref);
  return (
    <div ref={ref} role="img" aria-label={label} className={cx("brand-screen brand-scene bg-(--mk-well)", className)} style={{ aspectRatio: `1 / ${ratio}`, ["--screen-w" as string]: `${WIDE}px`, ["--ratio" as string]: ratio }}>
      {near ? <div aria-hidden className="brand-screen-canvas select-none" style={{ width: WIDE, height: WIDE * ratio }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- made for this page, in two sizes */}
        <img src={`/brand/guide/${photo}-l.webp`} srcSet={`/brand/guide/${photo}-s.webp ${small}w, /brand/guide/${photo}-l.webp ${large}w`} sizes={sizes} alt="" width={large} height={Math.round(large * ratio)} loading="lazy" decoding="async" className="absolute inset-0 size-full max-w-none" />
        {children}
      </div> : null}
    </div>
  );
}

/** A flat box laid onto a surface of the photo. `ink` lets the paper or cloth show through a print. */
export function Surface({ quad, width, height, ratio = 1, ink, children, className, style }: { quad: Quad; width: number; height: number; ratio?: number; /** "dark" print on something pale, "light" print on something black. */ ink?: "dark" | "light"; children: ReactNode; className?: string; style?: CSSProperties }) {
  const px = quad.map(([x, y]) => [(x / 100) * WIDE, (y / 100) * WIDE * ratio]) as unknown as Quad;
  // Browsers draw a tilted layer at its own size and then shrink it, which leaves small type jagged. So the layer is made
  // the size it ends up on screen (--k: the photo's scale; near: how much of the box the surface is), and its contents
  // are scaled down inside it, where they are drawn sharp.
  const edge = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const near = +(Math.max(edge(px[0], px[1]), edge(px[3], px[2])) / width).toFixed(4);
  const size = `calc(var(--k) * ${near})`;
  return (
    <div className={cx("absolute left-0 top-0 origin-top-left overflow-hidden", ink === "dark" && "mix-blend-multiply", ink === "light" && "mix-blend-screen")} style={{ width: `calc(${width}px * ${size})`, height: `calc(${height}px * ${size})`, transform: `${onto(width, height, px)} scale(calc(1 / (${size})))` }}>
      <div className={cx("relative origin-top-left overflow-hidden", className)} style={{ ...style, width, height, transform: `scale(${size})` }}>
        {children}
      </div>
    </div>
  );
}

/** A box square to the camera, by its centre and size in % of the photo. */
export const flat = (x: number, y: number, w: number, h: number, turn = 0): Quad => {
  const a = (turn * Math.PI) / 180;
  const at = (dx: number, dy: number): Point => [x + dx * Math.cos(a) - dy * Math.sin(a), y + dx * Math.sin(a) + dy * Math.cos(a)];
  return [at(-w / 2, -h / 2), at(w / 2, -h / 2), at(w / 2, h / 2), at(-w / 2, h / 2)];
};
