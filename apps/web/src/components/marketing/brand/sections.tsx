import { Bookmark, CalendarDays, House, Inbox, LayoutGrid, Lock, Search, SquareCheck } from "lucide-react";
import { Mark, Sticker } from "../fun";
import { Eyebrow } from "../ui";
import { ChromePalette, ThemePalette } from "./Palette";
import { AI_GRADIENT, NOTE_ACCENTS, STATE_COLORS, contrast, tokens } from "./data";
import { LogoMotion } from "./LogoMotion";
import { Curve, Speeds } from "./SmallMotion";
import { GoodsWall, StickerSheet } from "./Goods";
import { DisplayAds, Posts, StreetAds } from "./Social";
import { LazyScreen } from "./LazyScreen";
import { Rail } from "./Rail";
import { Loop } from "./Loop";
import { NameTiles } from "./NameTiles";
import { HowItFits } from "./OverviewLab";
import { Figure, Part, Section } from "./pieces";
import { Shot, ThemedShot } from "./Shot";
import { Sizes, Typefaces } from "./TypeLab";
import { Value, ColorValues } from "./Values";
import { ArtLab, DepthLab, NestLab } from "./VisualLab";
import { VoiceEditor, VoiceLines } from "./VoiceLab";

export function OverviewSection() {
  return (
    <Section id="overview" title="Overview" lead="For people who write things down.">
      <Part title="How it fits together">
        <HowItFits />
      </Part>
      <Part title="Names">
        <NameTiles />
      </Part>
    </Section>
  );
}

export function VoiceSection() {
  return (
    <Section id="voice" title="Voice" lead="Folevi writes the way a person would.">
      <Part title="Watch a line get edited">
        <VoiceEditor />
      </Part>
      <Part title="Real lines, in place">
        <VoiceLines />
      </Part>
    </Section>
  );
}

function Chip({ name, token, ink, soft }: { name: string; token: string; ink: string; soft: string }) {
  return (
    <li className="brand-swatch rounded-panel max-sm:grid max-sm:grid-cols-[1fr_168px]">
      <span className="flex min-h-16 items-end justify-between gap-2 px-3 py-2.5 mk-text-small font-semibold sm:h-20" style={{ background: soft, color: ink }}>
        {name}
        <span className="tabular-nums">{contrast(ink, soft).toFixed(1)}:1</span>
      </span>
      <div className="px-3 py-2">
        <Value color={ink} token={token} name={`${name} text`} />
        <Value color={soft} token={`${token.replace(/Ink$/, "")}Soft`} name={`${name} background`} />
      </div>
    </li>
  );
}

export function ColorSection() {
  const c = tokens.color.light;
  return (
    <Section id="colors" title="Colors" lead="Black, white and gray. The notes bring the color.">
      <ColorValues>
      <Part title="Neutral palette">
        <ChromePalette />
      </Part>
      <Part title="Color from the notes" note="Pick one and the whole site changes with it.">
        <ThemePalette />
      </Part>
      <div className="grid gap-8 lg:grid-cols-[1fr_2fr] lg:gap-6">
        <Part title="Foli AI gradient">
          <div className="brand-swatch rounded-panel">
            <div className="h-20" style={{ background: `linear-gradient(135deg, ${AI_GRADIENT.from}, ${AI_GRADIENT.to})` }} aria-hidden />
            <div className="grid grid-cols-2 gap-x-3 px-3 py-2">
              <Value color={AI_GRADIENT.from} token={AI_GRADIENT.from} name="Violet" />
              <Value color={AI_GRADIENT.to} token={AI_GRADIENT.to} name="Coral" />
            </div>
          </div>
        </Part>
        <Part title="States" note="Always with a word or an icon.">
          <ul className="grid gap-3 sm:grid-cols-3">
            {STATE_COLORS.map((s) => (
              <Chip key={s.name} name={s.name} token={s.ink} ink={c[s.ink]} soft={c[s.soft]} />
            ))}
          </ul>
        </Part>
      </div>
      <Part title="Note accents" note="For people’s own pages and tags.">
        <ul className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {NOTE_ACCENTS.map((a) => (
            <Chip key={a.key} name={a.name} token={`${a.key}Ink`} ink={c[`${a.key}Ink`]} soft={c[`${a.key}Soft`]} />
          ))}
        </ul>
      </Part>
      </ColorValues>
    </Section>
  );
}

export function TypeSection() {
  return (
    <Section id="typography" title="Typography" lead="Spectral for titles, Instrument Sans for the rest.">
      <Typefaces />
      <p className="-mt-6 max-w-[70ch] mk-text-small text-muted">
        Both are free from Google Fonts. Code is set in JetBrains Mono.
      </p>

      <Part title="Every size">
        <Sizes />
      </Part>
    </Section>
  );
}

const ICON_ROW = [
  [House, "Home"],
  [LayoutGrid, "Features"],
  [Inbox, "Drafts"],
  [SquareCheck, "Tasks"],
  [CalendarDays, "Calendar"],
  [Bookmark, "Bookmarks"],
  [Lock, "Vault"],
  [Search, "Search"],
] as const;

export function VisualSection() {
  return (
    <Section id="visual-language" title="Visual language" lead="Real artwork, and a few marks drawn by hand.">
      <Part title="Artwork">
        <ArtLab />
      </Part>

      <Part title="Drawn by hand">
        <Loop what="the drawings" className="brand-drawn" button="right-0 -top-14">
        <Rail label="Drawn marks" item={250} className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <Figure stage="h-[140px]" title="Tape label" caption="Names a section">
            <Eyebrow>Highlights</Eyebrow>
          </Figure>
          <Figure stage="h-[140px]" title="Underline and circle" caption="Marks one word">
            <p className="mk-text-h3">
              Start with one <Mark kind="circle">note</Mark>.
            </p>
          </Figure>
          <Figure stage="h-[140px]" title="Sticker" caption="A short fact">
            <Sticker tone="violet">Free</Sticker>
          </Figure>
        </Rail>
        </Loop>
      </Part>

      <Part title="Icons" note="Lucide, with 1.25 px lines at every size (1.5 px on touch).">
        <ul className="grid grid-cols-4 gap-3 lg:grid-cols-8">
          {ICON_ROW.map(([I, name]) => (
            <li key={name} className="mk-panel flex flex-col items-center gap-2 rounded-panel px-2 py-4 text-(--color-heading)">
              <I size={28} aria-hidden />
              <span className="mk-text-caption text-muted">{name}</span>
            </li>
          ))}
        </ul>
      </Part>
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-6">
        <Part title="Corners" note="Inner corner = outer corner minus the gap.">
          <NestLab />
        </Part>
        <Part title="Depth" note="The higher it floats, the deeper the shadow.">
          <DepthLab />
        </Part>
      </div>

    </Section>
  );
}

export function MotionSection() {
  return (
    <Section id="motion" title="Motion" lead="Short, and only when something happens.">
      <Part title="The writing F" note="The app’s loading screen, at 104 × 136 px. Slow it down or show the pen’s path.">
        <LogoMotion />
      </Part>
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-6">
        <Part title="Everyday movement">
          <Speeds />
        </Part>
        <Part title="The curve">
          <Curve />
        </Part>
      </div>
    </Section>
  );
}

export function GoodsSection() {
  return (
    <Section id="goods" title="Goods" lead="Ideas for things to print, wear and carry.">
      <GoodsWall />
      <Part title="Stickers" note="Drag them around.">
        <StickerSheet />
      </Part>
    </Section>
  );
}

export function SocialSection() {
  return (
    <Section id="social" title="Social and ads" lead="One line, one picture, and the logo.">
      <StreetAds />
      <Part title="Posts">
        <Posts />
      </Part>
      <Part title="Banner ads">
        <DisplayAds />
      </Part>
    </Section>
  );
}

export function ApplicationsSection() {
  return (
    <Section id="applications" title="In use" lead="Point at a note to find it on the screen.">
      <div className="grid gap-x-6 gap-y-10 lg:grid-cols-2">
      <Shot
        title="Home page"
        notes={[
          { at: [12, 3.8], text: "Logo first, 26 px high" },
          { at: [88, 24], text: "White Spectral on one artwork" },
          { at: [16.3, 62], text: "The same painting, blurred" },
        ]}
      >
        <LazyScreen screen="SiteHome" label="The Folevi home page: a white serif headline over Van Gogh’s Irises, with the Mac and iPhone apps below." />
      </Shot>
      <ThemedShot
        title="The app"
        light={<LazyScreen screen="AppHome" label="Folevi’s Home in light mode: a greeting, a box to write in and a row of colorful note cards." />}
        dark={<LazyScreen screen="AppHome" dark label="The same Home in dark mode, near black, with each note card in its dark colors." />}
        notes={[
          { at: [53, 15.4], text: "Spectral titles, Instrument Sans controls" },
          { at: [35.3, 57], text: "Neutral frame, colorful notes" },
          { at: [88.6, 3.8], text: "One filled button" },
        ]}
      />
      <Shot
        title="A note"
        notes={[
          { at: [72, 37.4], text: "The theme colors the whole note" },
          { at: [55, 48.9], text: "Status: soft color, always a word" },
          { at: [28, 93.8], text: "Floating tools, one filled" },
        ]}
      >
        <LazyScreen screen="AppBoard" label="A note called Content plan, with a blue painting as its cover and a board of cards below." />
      </Shot>
      <Shot
        title="Share image"
        notes={[
          { at: [23.5, 13.2], text: "White letters on the dark side" },
          { at: [46, 30], text: "The home page’s sentence" },
          { at: [96.5, 60], text: "The product itself" },
        ]}
      >
        <LazyScreen screen="ShareImage" label="The share image: the Folevi logo and the line “Folevi is a digital workspace for notes, docs, tasks” over Irises, with the apps on the right." />
      </Shot>
      </div>
    </Section>
  );
}
