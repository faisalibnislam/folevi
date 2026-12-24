import { marketingUrl } from "@/lib/env";
import { internalConvexUrl } from "@/lib/runtime/internal";
import type { Metadata } from "next";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createHash } from "node:crypto";
import { ConvexHttpClient } from "convex/browser";
import { isCoverAccent } from "@folevi/editor-schema";
import { ChevronDown } from "lucide-react";
import { api } from "@/lib/convex/api";
import { BlurredBackdrop } from "@/components/doc/BlurredBackdrop";
import { ReadOnlyBlocks } from "@/components/doc/ReadOnlyBlocks";
import { SheetPageBreaks } from "@/components/doc/SheetPageBreaks";
import { PresentButton } from "@/components/present/PresentButton";
import { FoleviLogo } from "@/components/brand/FoleviMark";
import { coverArtOf, coverBackground, pageBackdrop, sheetProps } from "@/lib/cover";
import { setThemeRows, themeFontVars, type ThemeRow } from "@/lib/themes";
import { publishLook, publishTheme, tableOfContents } from "@/lib/publishThemes";
import { formatDate, localeFromAcceptLanguage, tFor } from "@/i18n";
import { currentRequestId, logEvent } from "@/lib/server/log";
import { GRANT_COOKIE, GRANT_TTL_MS, openGrant, sealGrant } from "./grant";
import { EncryptedShare } from "./EncryptedShare";
import { PublishedDna } from "./PublishedDna";
import { loadCard } from "./card";
import { sharePayload } from "@/lib/e2ee/sharePayload";
import "@/components/editor/editor.css";
import "@/components/editor/insert-blocks.css";
import "@/components/editor/flowchart/flowchart.css";
import "@/components/editor/canvas/canvas.css";
import "@/components/editor/mindmap/mindmap.css";
import "@/components/editor/stickies/stickies.css";
import "@/components/editor/chart/chart.css";
import "@/components/editor/wireframe/wireframe.css";
import "./publish.css";

export const dynamic = "force-dynamic";

type Result = Awaited<ReturnType<typeof openLink>>;

const TOKEN_RE = /^[A-Za-z0-9_-]{20,100}$/;
const LEGACY_PASSWORD_COOKIE = "folevi_share_unlock";

async function clientKey(): Promise<string> {
  const h = await headers();
  // The address the platform reports: x-real-ip is set by Vercel's edge and by Folevi Server's own proxy
  // (never taken from the visitor), the same header the sign-in limits use (lib/auth/server.ts).
  const ip = h.get("x-real-ip")?.trim() || h.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  // Only a hash of the address leaves this server (Convex uses it for rate limiting).
  return createHash("sha256").update(ip).digest("hex");
}

async function openLink(token: string, password: string | undefined) {
  const url = internalConvexUrl();
  const secret = process.env.FOLEVI_SERVER_SECRET;
  const requestId = await currentRequestId();
  if (!url || !secret) {
    logEvent("error", "share.open", { requestId, outcome: "not_configured" });
    return { status: "unavailable" as const };
  }
  const client = new ConvexHttpClient(url);
  try {
    const result = await client.mutation(api.sharing.openPublicLink, { token, password, serverSecret: secret, clientKey: await clientKey() });
    logEvent("info", "share.open", { requestId, outcome: result.status });
    return result;
  } catch (e) {
    const code = (e as { data?: { code?: string } }).data?.code;
    logEvent(code === "rate_limited" ? "warn" : "error", "share.open", { requestId, outcome: "error", code: code ?? (e instanceof Error ? e.name : "unknown") });
    return { status: code === "rate_limited" ? ("rate_limited" as const) : ("unavailable" as const) };
  }
}

/**
 * One Convex round trip per request, shared by generateMetadata and the page (opening a link counts a
 * view and is rate limited, so it must not run twice).
 */
const load = cache(async (token: string): Promise<Result> => {
  if (!TOKEN_RE.test(token)) return { status: "not_found" as const };
  const secret = process.env.FOLEVI_SERVER_SECRET ?? "";
  const jar = await cookies();
  const password = secret ? openGrant(jar.get(GRANT_COOKIE)?.value, token, secret) : null;
  return await openLink(token, password ?? undefined);
});

/**
 * The note themes, with the admins' changes and added themes (public data, the same for everyone), so a
 * shared page draws its theme as the app does. Without them it falls back to the shipped themes.
 */
async function loadThemes() {
  const url = internalConvexUrl();
  if (!url) return;
  try {
    setThemeRows((await new ConvexHttpClient(url).query(api.themes.list, {})) as ThemeRow[]);
  } catch {
    // The shipped themes still draw the page.
  }
}

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const result = await load(token);
  // Search engines index a shared page only when its owner allowed it for this link.
  if (result.status === "ok" && result.allowIndexing) {
    const title = result.document.title || "Untitled";
    const description = result.description || undefined;
    return { title, description, openGraph: { title, description, type: "article" }, robots: { index: true, follow: false } };
  }
  // A link anyone can open (no password, not end-to-end encrypted) shows its note in link previews (the
  // title, first lines and its card, opengraph-image.tsx); others stay a plain "Shared page" (2026-11-03).
  const card = await loadCard(token);
  if (card) {
    const title = card.title || "Untitled";
    const description = card.excerpt || undefined;
    return { title, description, openGraph: { title, description, type: "article", siteName: "Folevi" }, robots: { index: false, follow: false, nocache: true } };
  }
  return { title: "Shared page", robots: { index: false, follow: false, nocache: true } };
}

async function unlock(token: string, formData: FormData) {
  "use server";
  if (!TOKEN_RE.test(token)) redirect("/");
  const password = String(formData.get("password") ?? "").slice(0, 200);
  const secret = process.env.FOLEVI_SERVER_SECRET;
  const store = await cookies();
  // Older builds kept the raw password in this cookie; never leave it behind.
  store.delete({ name: LEGACY_PASSWORD_COOKIE, path: `/s/${token}` });
  if (secret && password) {
    store.set(GRANT_COOKIE, sealGrant(token, password, secret), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: `/s/${token}`,
      maxAge: Math.floor(GRANT_TTL_MS / 1000),
    });
  } else {
    store.delete({ name: GRANT_COOKIE, path: `/s/${token}` });
  }
  logEvent("info", "share.unlock_submitted", { requestId: await currentRequestId() });
  redirect(`/s/${token}`);
}

export default async function SharedPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const result = await load(token);
  const locale = localeFromAcceptLanguage((await headers()).get("accept-language"));

  // ui-neutral-chrome: the app's neutral colours around the page, as in the app. The header row lines up
  // with the page below it (`frame`: the column's width, and the backdrop's inset when there is one).
  const shell = (children: React.ReactNode, frame: { width: string; inset?: boolean } = { width: "max-w-5xl" }) => (
    <div className="ui-neutral-chrome min-h-dvh bg-canvas">
      <header className="px-3 sm:px-6 print:hidden">
        <div className={frame.inset ? "px-3 sm:px-8" : undefined}>
          <div className={`mx-auto flex items-center justify-between py-4 ${frame.width}`}>
            <a href={marketingUrl()} className="inline-flex items-center gap-2 text-ink">
              <FoleviLogo height={22} />
            </a>
            <span className="text-footnote text-muted">Read-only shared page</span>
          </div>
        </div>
      </header>
      <main id="main" className="px-3 pb-16 sm:px-6">
        {children}
      </main>
    </div>
  );

  if (result.status === "password_required" || result.status === "password_incorrect") {
    return shell(
      <form className="mx-auto mt-16 max-w-sm ui-card rounded-control p-6" action={unlock.bind(null, token)}>
        <h1 className="ui-display text-large-title">This page is protected</h1>
        <p className="mt-2 text-subheadline text-muted">Enter the password the owner gave you.</p>
        {result.status === "password_incorrect" ? (
          <p role="alert" className="mt-3 text-subheadline text-danger">
            That password isn’t right.
          </p>
        ) : null}
        <label className="mt-4 block text-subheadline" htmlFor="pw">
          Password
        </label>
        <input id="pw" name="password" type="password" required autoComplete="off" className="mt-1 h-control w-full ui-input px-3" />
        <button type="submit" className="mt-4 h-control w-full ui-btn ui-btn-primary text-callout font-medium ">
          Open page
        </button>
      </form>,
    );
  }
  if (result.status !== "ok") {
    const copy =
      result.status === "expired"
        ? "This link has expired."
        : result.status === "rate_limited"
          ? "Too many requests. Please wait a minute and try again."
          : "This link doesn’t work any more. It may have been revoked.";
    return shell(
      <div className="mx-auto mt-24 max-w-md text-center">
        <h1 className="ui-display text-large-title">Page unavailable</h1>
        <p className="mt-3 text-muted">{copy}</p>
      </div>,
    );
  }
  // An encrypted link (docs/E2EE_DESIGN.md §9.1): only ciphertext here; the reader's browser opens it with
  // the key in the URL fragment, which never reaches a server.
  const sealedPayload = (result as { e2ee?: unknown }).e2ee;
  if (sealedPayload) {
    const updatedLabel = tFor(locale, "share.lastUpdated", { date: formatDate(new Date(result.document.updatedAt), { dateStyle: "medium", timeZone: "UTC" }, locale) });
    return shell(<EncryptedShare payload={sharePayload(sealedPayload)} updatedLabel={updatedLabel} />);
  }
  const { document, blocks, fileUrls, collections } = result;
  // The link's look (lib/publishThemes.ts): the note's own style, or Article, Docs or Minimal.
  const publish = publishTheme(result.theme);
  const look = publishLook(publish, document.style);
  if (look.colors && document.cover.kind === "art") await loadThemes();
  const art = look.colors ? coverArtOf(document.cover) : null;
  const coverUrl = (document as { coverUrl?: string | null }).coverUrl ?? null;
  const bg = look.cover ? coverBackground(document.cover, document.style, coverUrl) : undefined;
  const updated = new Date(document.updatedAt);
  const backdrop = look.backdrop ? pageBackdrop(document.style, document.cover, coverUrl) : undefined;
  const coverPalette = (document as { coverPalette?: { paper: string; ink: string; paperDark: string; inkDark: string } | null }).coverPalette ?? null;
  const shareSheet = look.colors ? sheetProps(document.style, document.cover, coverPalette) : {};
  const toc = look.toc ? tableOfContents(blocks) : [];
  const page = (
    <article
      className="fb-page fb-sheet relative mx-auto w-full max-w-[calc(var(--editor-width)+8rem)] min-w-0 rounded-control border border-line"
      data-font={look.font}
      data-width={look.width}
      data-background={look.colors ? document.style.background : "plain"}
      data-publish={publish}
      {...shareSheet}
      data-separator={document.style.separator}
      style={{ ...shareSheet.style, ...themeFontVars(art?.fonts), ["--doc-accent" as string]: document.style.accent === "accent" || !isCoverAccent(document.style.accent) ? "var(--color-accent)" : `var(--color-${document.style.accent})` }}
    >
      {backdrop ? <SheetPageBreaks /> : null}
      {bg ? <div className="h-36 rounded-t-chip" style={{ background: bg }} aria-hidden /> : <div className="h-8" />}
      <div className="px-5 pb-6 pt-4 sm:px-16">
        <h1 dir="auto" className={`mt-2 px-0.5 text-[40px] leading-tight ${look.font === "serif" ? "ui-display [font-family:var(--note-serif,var(--font-serif))]" : look.font === "rounded" ? "font-semibold [font-family:var(--note-soft,var(--font-rounded))]" : look.font === "mono" ? "font-semibold [font-family:var(--note-mono,var(--font-mono))]" : "font-semibold tracking-tight [font-family:var(--note-modern,var(--font-modern))]"}`}>{document.title || "Untitled"}</h1>
        <div className="mb-6 mt-1 flex flex-wrap items-center justify-between gap-2 px-0.5">
          <p className="text-footnote text-muted">{tFor(locale, "share.lastUpdated", { date: formatDate(updated, { dateStyle: "medium", timeZone: "UTC" }, locale) })}</p>
          <PresentButton title={document.title} blocks={blocks} style={document.style} cover={document.cover} coverPalette={coverPalette} fileUrls={fileUrls} collections={collections} />
        </div>
        {toc.length > 1 ? (
          // Docs on narrower screens: the same contents, folded away above the note (the side list needs room).
          <details className="fb-publish-toc-compact group mb-6 rounded-control border border-line xl:hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-subheadline font-medium text-heading [&::-webkit-details-marker]:hidden">
              Contents
              <ChevronDown size={15} aria-hidden className="text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none" />
            </summary>
            <nav aria-label="Contents" className="border-t border-line px-1 py-2">
              <TocList toc={toc} />
            </nav>
          </details>
        ) : null}
        <ReadOnlyBlocks blocks={blocks} fileUrls={fileUrls} collections={collections} anchors={toc.length > 0} />
        {(result as { showDna?: boolean }).showDna ? <PublishedDna title={document.title} blocks={blocks as never} /> : null}
      </div>
    </article>
  );
  return shell(
    // The page floats on its backdrop, as in the app.
    <div className={backdrop ? "fb-publish-backdrop relative rounded-chip px-3 py-8 sm:px-8" : ""} style={backdrop && !document.style.blur ? { background: backdrop } : undefined}>
    {backdrop && document.style.blur ? <BlurredBackdrop background={backdrop} /> : null}
    {toc.length > 1 ? (
      // Docs: the contents sit beside the page on wide screens, and stay in view while reading.
      <div className="mx-auto max-w-[calc(var(--layout-editor-width-wide)+8rem+15rem)] xl:grid xl:grid-cols-[13rem_minmax(0,1fr)] xl:gap-8">
        <nav aria-label="Contents" className="fb-publish-toc hidden xl:block">
          <div className="sticky top-6 max-h-[calc(100dvh-3rem)] overflow-y-auto pt-10">
            <p className="ui-caps mb-2 px-2">Contents</p>
            <TocList toc={toc} />
          </div>
        </nav>
        {page}
      </div>
    ) : (
      page
    )}
    </div>,
    {
      width: toc.length > 1 ? "max-w-[calc(var(--layout-editor-width-wide)+8rem)] xl:max-w-[calc(var(--layout-editor-width-wide)+8rem+15rem)]" : (PAGE_WIDTH[look.width] ?? PAGE_WIDTH.default!),
      inset: Boolean(backdrop),
    },
  );
}

/** The page's own width (the article's max-width), for the header row above it. */
const PAGE_WIDTH: Record<string, string> = {
  narrow: "max-w-[calc(var(--layout-editor-width-narrow)+8rem)]",
  default: "max-w-[calc(var(--layout-editor-width-default)+8rem)]",
  wide: "max-w-[calc(var(--layout-editor-width-wide)+8rem)]",
};

/** The Docs contents: each heading as a link to it, indented by level. */
function TocList({ toc }: { toc: ReturnType<typeof tableOfContents> }) {
  return (
    <ol className="space-y-0.5 text-subheadline">
      {toc.map((h) => (
        <li key={h.id} style={{ paddingLeft: `${(h.level - 1) * 0.75}rem` }}>
          <a href={`#block-${h.id}`} className="block truncate rounded-chip px-2 py-1 text-muted transition-colors hover:bg-[var(--glass-hover)] hover:text-heading">
            {h.text}
          </a>
        </li>
      ))}
    </ol>
  );
}

