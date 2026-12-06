import type { CSSProperties } from "react";
import { AiSection } from "@/components/marketing/home/AiSection";
import { HERO_STYLES } from "@/components/marketing/home/heroStyles";
import { artVars } from "@/components/marketing/product/Replica";
import { paletteVars } from "@/lib/cover";
import { FinalCta, PricingSection } from "@/components/marketing/home/Closing";
import { Hero } from "@/components/marketing/home/Hero";
import { PageBackdrop } from "@/components/marketing/PageBackdrop";
import { Suite } from "@/components/marketing/home/Suite";
import { FoliDna, VaultSecurity } from "@/components/marketing/home/DnaAndVault";
import { HomeFaq } from "@/components/marketing/home/HomeFaq";
import { SlashSection } from "@/components/marketing/home/SlashSection";
import { Highlights } from "@/components/marketing/home/Highlights";
import { JsonLd, organizationLd, pageMetadata, softwareLd } from "@/components/marketing/seo";

export const metadata = pageMetadata({
  title: "Folevi: a free workspace for Mac, iPhone and iPad",
  absoluteTitle: true,
  description:
    "Folevi is a free digital workspace for notes, docs and tasks on Mac, iPhone and iPad. Sync through iCloud Drive, Dropbox or Google Drive, no account needed.",
  path: "/",
});

export default function HomePage() {
  return (
    <>
      <JsonLd data={[organizationLd(), softwareLd()]} />
      {/* The hero note, then every section in its own card, all over one blurred copy of the note's theme image. */}
      {/* The first theme's colours are in the HTML; the hero updates them when the visitor picks another. */}
      <div className="mk-home" style={{ ...artVars(HERO_STYLES[0]!), ...paletteVars(HERO_STYLES[0]!) } as CSSProperties}>
        <PageBackdrop />
        <Hero />
        <div className="mk-stack mk-home-stack">
          <PricingSection />
          <Highlights />
          <Suite />
          <SlashSection />
          <VaultSecurity />
          <AiSection />
          <FoliDna />
          <HomeFaq />
          <FinalCta />
        </div>
      </div>
    </>
  );
}
