import type { Metadata } from "next";
import { headers } from "next/headers";
import "@/components/marketing/marketing.css";
import { HERO_STYLES, heroGlow } from "@/components/marketing/home/heroStyles";
import { MarketingNotFound } from "@/components/marketing/MarketingNotFound";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { SiteShell } from "@/components/marketing/SiteShell";
import { SIGN_IN_URL, SIGN_UP_URL } from "@/components/marketing/site";
import { AppNotFound } from "@/components/app/AppNotFound";
import { appHost } from "@/lib/env";

// An address that matches no other route lands on the catch-all, which calls notFound() for it. The same app
// serves both hosts, so the page follows the host: on the marketing site it sits in the site's shell, and on the
// product host it uses the app's own plain frame (the one shared pages and the sign-in screens use). It reads the
// request's headers, so it lives here, under the catch-all that renders per request anyway: in app/not-found.tsx
// it made every marketing page dynamic (no CDN caching), since the root 404 is part of every page's tree.
// Next adds <meta name="robots" content="noindex"> to every 404 itself.
export const metadata: Metadata = { title: "Page not found" };

export default async function NotFound() {
  const h = await headers();
  const host = h.get("x-forwarded-host")?.split(",")[0]?.trim() || h.get("host") || "";
  if (host === appHost()) return <AppNotFound />;
  return (
    <SiteShell signInUrl={SIGN_IN_URL} signUpUrl={SIGN_UP_URL} homeAmbient={heroGlow(HERO_STYLES[0]!)} footer={<SiteFooter />}>
      <MarketingNotFound />
    </SiteShell>
  );
}
