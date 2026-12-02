import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { appHost, marketingUrl } from "@/lib/env";

// Product-only paths (kept in step with proxy.ts). Nothing behind sign-in, and no share links, is crawlable.
// Rules are prefixes: "/templates" is the app's templates view; the public gallery is /template-gallery,
// which it doesn't match. Marketing pages (/features, /template-gallery, /help-center and the rest) are allowed by "/".
const APP_PATHS = [
  "/api/",
  "/admin",
  "/s/",
  "/vault",
  "/vault-link/",
  "/d/",
  "/documents",
  "/tasks",
  "/calendar",
  "/review",
  "/changes",
  "/daily",
  "/shared",
  "/templates",
  "/starred",
  "/archive",
  "/trash",
  "/drafts",
  "/notes",
  "/unsorted",
  "/folders",
  "/tags",
  "/settings",
  // Exact: the public Help Center lives at /help-center, which a bare "/help" prefix would also block.
  "/help$",
  "/help/",
  "/onboarding",
  "/invite",
  "/signin",
  "/signup",
  "/verify-email",
  "/signout",
  "/auth/",
  "/dev/",
  "/two-factor",
  "/forgot-password",
  "/reset-password",
  "/offline",
];

export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = (await headers()).get("host") ?? "";
  // Only the production marketing host is indexable. Previews, local builds and the app host are not.
  if (process.env.VERCEL_ENV !== "production" || host === appHost()) {
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: APP_PATHS }],
    sitemap: `${marketingUrl()}/sitemap.xml`,
    host: marketingUrl(),
  };
}
