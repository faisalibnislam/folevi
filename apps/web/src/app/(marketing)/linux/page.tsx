import { ComingSoonPlatform } from "@/components/marketing/ComingSoonPlatform";
import { pageMetadata } from "@/components/marketing/seo";

// Folevi for Linux is paused (owner, 2026-11-28): the page stays, says Coming soon and offers no download, and the
// app's Beta tag is gone. The app (apps/desktop, packaging/linux) and its release scripts are kept. Folevi Server,
// which runs on Linux servers, is paused too (owner, 2026-12-15). Out of the sitemap and search results until the
// app is back.

export const metadata = pageMetadata({
  title: "Folevi for Linux: coming soon",
  description: "Folevi for Linux is coming soon. Until then, use the Folevi web app in any browser on your Linux PC.",
  path: "/linux",
  noindex: true,
});

export default function LinuxPage() {
  return <ComingSoonPlatform name="Linux" device="Linux PC" />;
}
