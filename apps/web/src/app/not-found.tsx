import type { Metadata } from "next";
import { AppNotFound } from "@/components/app/AppNotFound";

// notFound() outside the marketing pages and the catch-all: admin, join, sign-in flows, share pages, all on the
// product host. Unknown addresses on either host get the host-aware 404 next to the catch-all
// ((app)/[...path]/not-found.tsx), and the marketing pages their own ((marketing)/not-found.tsx). This one reads
// no request data: it is part of every page's tree, so a headers() call here made the whole site dynamic.
// Next adds <meta name="robots" content="noindex"> to every 404 itself.
export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return <AppNotFound />;
}
