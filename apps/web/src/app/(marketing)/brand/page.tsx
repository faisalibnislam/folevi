import "@/components/marketing/brand/brand.css";
import { ArrowUp } from "lucide-react";
import { HeaderCard, PageFrame } from "@/components/marketing/cards";
import { LogoSection } from "@/components/marketing/brand/LogoSection";
import { WritingLogo } from "@/components/marketing/brand/OpeningLogo";
import { SectionNav } from "@/components/marketing/brand/SectionNav";
import { ApplicationsSection, ColorSection, GoodsSection, MotionSection, OverviewSection, SocialSection, TypeSection, VisualSection, VoiceSection } from "@/components/marketing/brand/sections";
import { pageMetadata } from "@/components/marketing/seo";
import { container } from "@/components/marketing/ui";

export const metadata = pageMetadata({
  title: "Folevi brand guidelines",
  description: "How Folevi looks, sounds and moves: the logo and its sizes, colors, type, artwork and motion, with real examples from the website and the apps.",
  path: "/brand",
});

export default function BrandPage() {
  return (
    <PageFrame>
      <HeaderCard
        crumbs={[
          { name: "Home", path: "/" },
          { name: "Brand guidelines", path: "/brand" },
        ]}
      >
        <WritingLogo what="the logo animation" button="right-4 top-4 sm:right-6 sm:top-6" className="my-6 w-full max-w-[880px] sm:my-12" />
        <div className="grid gap-4 pt-4 lg:grid-cols-[1fr_1.2fr] lg:items-end lg:gap-12">
          <h1 id="top" className="mk-text-h2">
            Folevi brand guidelines
          </h1>
          <p className="mk-lede max-w-[54ch]">A digital workspace for notes, docs, tasks and databases, free on the web, Mac, iPhone and iPad.</p>
        </div>
      </HeaderCard>
      <SectionNav />
      <OverviewSection />
      <VoiceSection />
      <LogoSection />
      <MotionSection />
      <ColorSection />
      <TypeSection />
      <VisualSection />
      <GoodsSection />
      <SocialSection />
      <ApplicationsSection />
      <div className={container}>
        <a href="#main" className="mk-btn mk-btn-secondary h-11 w-fit px-5 mk-text-small">
          <ArrowUp size={16} aria-hidden />
          Back to top
        </a>
      </div>
    </PageFrame>
  );
}
