import type { CSSProperties } from "react";
import type { CoverArt } from "@/lib/cover";
import { heroBand, heroPhone } from "../home/heroStyles";

/*
 * Artwork behind the demos, in the size the screen needs (brand.css .brand-art): the phone's crop below 640 px, a
 * wider one above. Only the one in use is downloaded.
 */

// The tone is always set: a variable is inherited, and artwork can sit on artwork.
const art = (small: string, large: string, tone?: string): CSSProperties =>
  ({ "--art-s": `url("${small}")`, "--art-l": `url("${large}")`, "--tone": tone ?? "linear-gradient(transparent, transparent)" }) as CSSProperties;

export const themeArt = (theme: CoverArt, tone?: string) => art(heroPhone(theme), heroBand(theme), tone);

/** The two artworks inside the coded screens. */
export const screenArt = (id: "art-03" | "art-16", tone?: string) =>
  id === "art-03" ? art("/marketing/hero/art-03-phone.webp", "/marketing/hero/art-03-band-lg.webp", tone) : art("/covers/art-16-thumb.webp", "/brand/guide/harbor-blue.webp", tone);
