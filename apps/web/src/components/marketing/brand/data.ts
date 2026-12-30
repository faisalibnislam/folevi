import { tokens } from "@folevi/design-tokens";

/*
 * What the brand page shows, read from the design tokens where a token exists so the page can't drift from the
 * product. Everything else here was measured on the running site and app (30 December 2026).
 */

export const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "voice", label: "Voice" },
  { id: "logo", label: "Logo" },
  { id: "motion", label: "Motion" },
  { id: "colors", label: "Colors" },
  { id: "typography", label: "Typography" },
  { id: "visual-language", label: "Visuals" },
  { id: "goods", label: "Goods" },
  { id: "social", label: "Social" },
  { id: "applications", label: "In use" },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];

/* Colour ------------------------------------------------------------------------------------------ */

type Rgba = { r: number; g: number; b: number; a: number };

function parse(value: string): Rgba {
  const hex = /^#([0-9a-f]{6})$/i.exec(value)?.[1];
  if (hex) {
    const n = Number.parseInt(hex, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  const [r = 0, g = 0, b = 0, a = 1] = (value.match(/[\d.]+/g) ?? []).map(Number);
  return { r, g, b, a };
}

const hex = ({ r, g, b }: Rgba) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase()}`;

export type ColorValue = { hex: string; rgb: string; opacity: number };
export function colorValue(value: string): ColorValue {
  const c = parse(value);
  return { hex: hex(c), rgb: c.a < 1 ? `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a})` : `rgb(${c.r}, ${c.g}, ${c.b})`, opacity: Math.round(c.a * 100) };
}

const over = (top: Rgba, under: Rgba): Rgba => ({
  r: top.r * top.a + under.r * (1 - top.a),
  g: top.g * top.a + under.g * (1 - top.a),
  b: top.b * top.a + under.b * (1 - top.a),
  a: 1,
});

function luminance({ r, g, b }: Rgba): number {
  const [x, y, z] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * x + 0.7152 * y + 0.0722 * z;
}

/** WCAG contrast of text on a background, laying see-through backgrounds over `base` first. */
export function contrast(text: string, background: string, base = "#FFFFFF"): number {
  const bg = over(parse(background), parse(base));
  const [hi, lo] = [luminance(over(parse(text), bg)), luminance(bg)].sort((a, b) => b - a) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

export type Theme = "light" | "dark";
type ChromeToken = Exclude<keyof typeof tokens.chrome.light, "$description">;

/** The product's and the website's neutral palette, by the job each colour does. */
export const CHROME_GROUPS: { title: string; colors: { token: ChromeToken; name: string; role: string }[] }[] = [
  {
    title: "Text",
    colors: [
      { token: "heading", name: "Heading", role: "Titles" },
      { token: "ink", name: "Ink", role: "Body text" },
      { token: "inkMuted", name: "Muted ink", role: "Secondary text" },
      { token: "inkFaint", name: "Faint ink", role: "Placeholders" },
    ],
  },
  {
    title: "Actions",
    colors: [
      { token: "accent", name: "Action", role: "Filled button" },
      { token: "accentInk", name: "On action", role: "Text on it" },
      { token: "accentSoft", name: "Hover", role: "Hovered rows" },
      { token: "selection", name: "Selection", role: "Selected text" },
    ],
  },
  {
    title: "Surfaces and lines",
    colors: [
      { token: "canvas", name: "Canvas", role: "The page" },
      { token: "surface", name: "Surface", role: "Cards and panels" },
      { token: "line", name: "Line", role: "Hairlines" },
      { token: "lineStrong", name: "Strong line", role: "High contrast" },
    ],
  },
];

/** Colours that report a state. They come with a word or an icon, never alone. */
export const STATE_COLORS = [
  { name: "Success", role: "Saved, done", ink: "success", soft: "successSoft" },
  { name: "Warning", role: "Offline, needs a look", ink: "warning", soft: "warningSoft" },
  { name: "Destructive", role: "Delete, failed", ink: "destructive", soft: "destructiveSoft" },
] as const;

/** The accents a person can give a page, a tag or an option. */
export const NOTE_ACCENTS = [
  { name: "Ember", key: "ember" },
  { name: "Moss", key: "moss" },
  { name: "Marigold", key: "marigold" },
  { name: "Plum", key: "plum" },
  { name: "Coral", key: "coral" },
] as const;

export const AI_GRADIENT = { from: "#7C6FEF", to: "#FF555E" } as const;

export { tokens };
