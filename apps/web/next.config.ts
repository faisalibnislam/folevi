import type { NextConfig } from "next";
import path from "node:path";
import { withSentryConfig } from "@sentry/nextjs/config";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL ?? "";
// HTTP actions live on *.convex.site; derive it from the deployment URL when not set explicitly.
const convexSite = process.env.NEXT_PUBLIC_CONVEX_SITE_URL ?? convexUrl.replace(".convex.cloud", ".convex.site");
const isDev = process.env.NODE_ENV !== "production";
const appOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_APP_URL ?? "https://app.folevi.com").origin;
  } catch {
    return "";
  }
})();

function origin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}

const convexOrigin = origin(convexUrl);
const convexWs = convexOrigin.replace(/^http/, "ws");

// Content Security Policy: no third-party scripts; Convex (https + websocket) and signed file URLs only.
// This is the static policy (no per-request nonce exists for prerendered pages). It must stay identical
// to buildContentSecurityPolicy() without a nonce in src/lib/security/csp.ts, which the request proxy
// uses for the nonce-based policy; test/csp.test.ts enforces that. (next.config.ts is loaded outside the
// app bundler, so it can't import that module.)
export const staticCsp = [
  "default-src 'self'",
  // ('wasm-unsafe-eval': the spelling checker is WebAssembly, src/lib/spelling/hunspell.ts.)
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${origin(convexSite)} https:`,
  `media-src 'self' blob: ${origin(convexSite)}`,
  "font-src 'self'",
  `connect-src 'self' ${convexOrigin} ${convexWs} ${origin(convexSite)} ${appOrigin}${isDev ? " ws://localhost:* ws://127.0.0.1:* http://127.0.0.1:*" : ""}`,
  // Embed blocks (EMBED_FRAME_ORIGINS in packages/editor-schema/src/embeds.ts).
  `frame-src 'self' ${origin(convexSite)} https://www.youtube-nocookie.com https://player.vimeo.com https://www.loom.com https://www.figma.com https://maps.google.com`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  `form-action 'self' ${appOrigin}`,
  "object-src 'none'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
]
  .map((d) => d.replace(/\s+/g, " ").trim())
  .filter(Boolean)
  .join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: staticCsp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

// FOLEVI_EDITION=server: Folevi Server, the self-hosted build (docs/self-hosting/CONTRACT.md §1). A standalone
// output (`node server.js`, no workspace or node_modules beside it), no marketing site or billing, and every
// address read at run time (src/lib/runtime/config.ts). Its content policy and HSTS are made per request by
// src/proxy.ts from the server's public address, so the static ones below (fixed at build time, with
// upgrade-insecure-requests and HSTS that break plain http on a home network) are left out.
const isServerEdition = process.env.FOLEVI_EDITION === "server";
const serverHeaders = (entries: { key: string; value: string }[]) =>
  isServerEdition ? entries.filter((h) => h.key !== "Content-Security-Policy" && h.key !== "Strict-Transport-Security") : entries;

// FOLEVI_BUILD=shell: the app shell the Mac, iPhone and iPad apps carry built in (docs/LOCAL_MODE_PLAN.md §1):
// a static export of src/app/*.shell.tsx only, so every page.tsx, layout.tsx, route.ts and proxy.ts (admin,
// marketing, /api, share pages, auth pages) is left out. Static export has no headers or redirects.
const isShell = process.env.FOLEVI_BUILD === "shell";

// Crash reports (src/lib/diagnostics, owner 2026-12-01): Folevi Cloud built on Vercel only (production and
// previews), never a local build, Folevi Server or the apps' shell. The DSN is public (it only lets you send
// reports); SENTRY_DSN_WEB or NEXT_PUBLIC_SENTRY_DSN in the environment wins over the built-in one.
const SENTRY_WEB_DSN = "https://4dcc28d1eef4eed219b6982efeac291a@o4512269877641216.ingest.us.sentry.io/4512523444027392";
const sentryDsn = isShell || isServerEdition ? "" : (process.env.NEXT_PUBLIC_SENTRY_DSN ?? (process.env.VERCEL ? SENTRY_WEB_DSN : ""));
const shellConfig: NextConfig = {
  pageExtensions: ["shell.tsx", "shell.ts"],
  images: { unoptimized: true },
  ...(isDev
    ? {
        // `pnpm dev:shell` (local-mode e2e, trying the shell in a browser): the same pages under `next dev`, in
        // their own build folder, with the hosts' SPA fallback as a rewrite (every path but /api/* gets the one
        // page; Next's own files are matched before fallback rewrites).
        distDir: process.env.NEXT_DIST_DIR ?? ".next-shell",
        rewrites: async () => ({ beforeFiles: [], afterFiles: [], fallback: [{ source: "/:path((?!api/).*)", destination: "/" }] }),
      }
    : {
        output: "export",
        distDir: process.env.NEXT_DIST_DIR ?? "out-shell",
        // tsc --noEmit checks the same files; the shell build doesn't need to again.
        typescript: { ignoreBuildErrors: true },
      }),
};

const nextConfig: NextConfig = {
  // A second local dev server (another port) needs its own build folder.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  ...(isShell ? shellConfig : {}),
  env: {
    NEXT_PUBLIC_CONVEX_SITE_URL: convexSite,
    ...(isShell ? { NEXT_PUBLIC_FOLEVI_SHELL: "1" } : {}),
    ...(isServerEdition ? { NEXT_PUBLIC_FOLEVI_EDITION: "server" } : {}),
    ...(sentryDsn ? { NEXT_PUBLIC_SENTRY_DSN: sentryDsn, NEXT_PUBLIC_VERCEL_ENV: process.env.VERCEL_ENV ?? "" } : {}),
  },
  ...(isServerEdition && !isShell ? { output: "standalone" as const, outputFileTracingRoot: path.resolve(process.cwd(), "../..") } : {}),
  reactStrictMode: true,
  poweredByHeader: false,
  // FOLEVI_SOURCEMAPS=1: source maps in a production build, to see what the first screen's code is made of
  // (docs/IOS_PERFORMANCE.md, "Startup").
  ...(process.env.FOLEVI_SOURCEMAPS === "1" ? { productionBrowserSourceMaps: true } : {}),
  // Dev only: keep Next's badge out of the tab strip (top right) and the sidebar's account button (bottom left).
  devIndicators: { position: "bottom-right" },
  transpilePackages: ["@folevi/editor-schema", "@folevi/design-tokens", "@folevi/local-store"],
  typedRoutes: false,
  allowedDevOrigins: ["app.localhost", "localhost", "127.0.0.1"],
  experimental: {
    externalDir: true,
  },
  ...(isShell ? {} : { redirects, headers, rewrites }),
};

// Downloads (docs/MAC_RELEASE.md section 4): folevi.com/download/* is the update bucket (Cloudflare R2
// `folevi-updates`, at its public r2.dev address: folevi.com's DNS is at Namecheap, so the bucket has no custom
// domain). The Mac app's DMG and ZIP, Sparkle's deltas and appcast live under mac/.
export const DOWNLOAD_ORIGIN = "https://pub-e55d5e1b47314fcbbbe3664ed7aed1c2.r2.dev";

async function rewrites() {
  return [{ source: "/download/:path*", destination: `${DOWNLOAD_ORIGIN}/:path*` }];
}

async function redirects() {
  return [
    // Note styles were renamed note themes; old links keep working.
    { source: "/features/note-styles", destination: "/features/note-themes", permanent: true },
    // The Foli page became the Foli AI page.
    { source: "/foli", destination: "/foli-ai", permanent: true },
    // Docs became the Help Center (owner, 2026-12-02); every old link lands on the same article.
    // Folevi Server is paused (owner, 2026-12-15): its feature page and Help Center articles point to the Coming soon page.
    { source: "/features/self-hosting", destination: "/server", permanent: false },
    { source: "/blog/:slug(self-hosted-notes-app-on-synology-nas|self-host-notes-on-linux)", destination: "/server", permanent: false },
    { source: "/help-center/:slug(install-server-on-linux|install-server-on-synology|your-own-server)", destination: "/server", permanent: false },
    { source: "/docs", destination: "/help-center", permanent: true },
    { source: "/docs/:slug", destination: "/help-center/:slug", permanent: true },
    // The Bear, Evernote, Craft and Apple Notes comparisons are back (owner, 2026-12-02), so their old redirects to
    // the hub are gone.
  ];
}

// What is never cached by a shared cache: every product route (src/lib/app/routes.ts APP_ROUTE_HEADS), the pages
// rendered per request beside them (REQUEST_PAGE_HEADS and REQUEST_PAGE_PREFIXES there: admin, sign-in flows,
// share pages, invitations, Vault links), and the API. Written out here because next.config.ts is loaded outside
// the app bundler; test/routes.test.ts fails when a route in those lists is missing from this one.
export const PRIVATE_ROUTE_HEADS = [
  "documents", "notes", "d", "ai", "graph", "tasks", "inbox", "calendar", "review", "changes", "daily", "shared", "vault", "templates", "starred", "archive",
  "trash", "drafts", "unsorted", "folders", "tags", "settings", "help", "onboarding", "quick-add", "float", "place-sync", "oauth", "invite", "share-invite",
  "share", "native",
  "admin", "setup", "signin", "signup", "connect", "verify-email", "reset-password", "two-factor", "app-google",
  "s", "join", "vault-link",
  "api", "share-target",
] as const;

async function headers() {
  return [
    { source: "/:path*", headers: serverHeaders(securityHeaders) },
    // The hidden page that keeps another account of this browser in sync: framed by the app itself, nobody else
    // (docs/MULTI_ACCOUNT_PLAN.md §5.1).
    {
      source: "/place-sync",
      headers: serverHeaders([
        { key: "Content-Security-Policy", value: staticCsp.replace("frame-ancestors 'none'", "frame-ancestors 'self'") },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Cache-Control", value: "private, no-store" },
      ]),
    },
    // A floating note (lib/app/float.ts): on the website it's a frame inside Chrome's Picture-in-Picture window, which
    // the app itself opens. Nobody else may frame it (src/proxy.ts, mayFrameItself, sends the same policy).
    {
      source: "/float/:id",
      headers: serverHeaders([
        { key: "Content-Security-Policy", value: staticCsp.replace("frame-ancestors 'none'", "frame-ancestors 'self'") },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
      ]),
    },
    // The home page's showcase: the app on a demo library in memory (components/marketing/showcase), framed by the
    // site itself only.
    {
      source: "/showcase-app",
      headers: serverHeaders([
        { key: "Content-Security-Policy", value: staticCsp.replace("frame-ancestors 'none'", "frame-ancestors 'self'") },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
      ]),
    },
    {
      // Authenticated surfaces and share pages are never cached by shared caches.
      source: `/:path(${PRIVATE_ROUTE_HEADS.join("|")})/:rest*`,
      headers: [{ key: "Cache-Control", value: "private, no-store" }],
    },
    // Share pages set robots per link (noindex unless the owner allowed indexing) in their metadata.
    { source: "/s/:token*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
    // Artwork, brand marks and icons: cached for a week (they were revalidated on every visit). Not
    // immutable, as the files keep their names when they're replaced.
    {
      source: "/:dir(covers|marketing|brand|icons)/:file*",
      headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }],
    },
    { source: "/:file(icon.svg|apple-icon.png)", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }] },
    // Downloads (rewrites() below). A file whose name carries its version never changes; the appcast and the
    // stable Folevi.dmg change with every release, so they're checked each time. Later entries win.
    // Vercel's CDN never stores a download (CDN-Cache-Control: no-store; browsers still cache per Cache-Control):
    // it cached one range request's 206 (100 bytes) for a versioned AppImage and served it to every later
    // download, the Linux updater's too (2026-11-28). R2 serves each request.
    {
      source: "/download/:path*",
      headers: [
        { key: "Cache-Control", value: "public, max-age=300" },
        { key: "CDN-Cache-Control", value: "no-store" },
      ],
    },
    {
      source: "/download/mac/:file(Folevi-\\d[^/]*\\.(?:zip|dmg)|[^/]+\\.delta)",
      headers: [
        { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        { key: "CDN-Cache-Control", value: "no-store" },
      ],
    },
    {
      source: "/download/mac/:file(appcast\\.xml|Folevi\\.dmg)",
      headers: [
        { key: "Cache-Control", value: "no-cache" },
        { key: "CDN-Cache-Control", value: "no-store" },
      ],
    },
    // The page an embed's player sits in inside the apps (src/app/api/embed/route.ts): framed by the Mac app
    // (app://folevi) and the iPhone and iPad apps (capacitor://localhost), and it frames only the players.
    // Last, so it wins over the site-wide headers above. X-Frame-Options has no value that allows another
    // origin; browsers ignore it where frame-ancestors is set, and an unknown value is ignored too.
    {
      source: "/api/embed",
      headers: [
        {
          key: "Content-Security-Policy",
          value: `default-src 'none'; style-src 'unsafe-inline'; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://www.loom.com https://www.figma.com https://maps.google.com; frame-ancestors 'self' app://folevi capacitor://localhost; base-uri 'none'; form-action 'none'`,
        },
        { key: "X-Frame-Options", value: "ALLOWALL" },
        // Kept by the browser that asked only, and never a frame's answer for a page load (the route refuses one).
        { key: "Cache-Control", value: "private, max-age=3600" },
        { key: "Vary", value: "Sec-Fetch-Dest" },
      ],
    },
  ];
}

// Source maps go to Sentry (and are then deleted from the deployment) when SENTRY_AUTH_TOKEN is set in the build
// environment; without it the build is the same as before.
export default sentryDsn
  ? withSentryConfig(nextConfig, {
      org: "faisal-islam",
      project: "folevi-web",
      authToken: process.env.SENTRY_AUTH_TOKEN,
      silent: !process.env.CI,
      telemetry: false,
      sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN, deleteSourcemapsAfterUpload: true },
      widenClientFileUpload: true,
      // Folevi relays reports itself (src/app/api/monitoring/route.ts), with its own allow-list; no generated
      // route or catch-all rewrite from the plugin.
      tunnelRoute: false,
    })
  : nextConfig;
