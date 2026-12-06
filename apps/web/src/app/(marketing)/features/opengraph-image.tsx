import { FEATURES } from "@/components/marketing/content/features";
import { OG_CONTENT_TYPE, OG_SIZE, renderOgImage } from "@/components/marketing/og";

export const alt = "Folevi features: docs, databases, tasks, publishing, Vault, Foli AI and the free apps.";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return renderOgImage({
    eyebrow: "Features",
    title: "Everything Folevi does, on one page.",
    sheetTitle: "Features",
    lines: FEATURES.slice(0, 5).map((f) => f.name),
  });
}
