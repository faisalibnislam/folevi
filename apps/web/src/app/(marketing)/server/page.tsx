import { ComingSoonBadge } from "@/components/marketing/Beta";
import { HeaderCard, PageFrame } from "@/components/marketing/cards";
import { Mark } from "@/components/marketing/fun";
import { pageMetadata } from "@/components/marketing/seo";
import { WEB_APP_URL } from "@/components/marketing/site";
import { ButtonLink, Eyebrow } from "@/components/marketing/ui";

// Folevi Server (self-hosted) is paused (owner, 2026-12-15): the page stays, says Coming soon and offers no download.
// The server's code, its packages and release scripts (services/, packaging/) and the release manifest reader
// (components/marketing/server) are kept for when it comes back. Out of the sitemap and search results until then.

export const metadata = pageMetadata({
  title: "Folevi Server: coming soon",
  description:
    "Folevi Server, for running Folevi on your own NAS or Linux server, is coming soon. Until then, use the free Folevi apps for Mac, iPhone and iPad, or the web app.",
  path: "/server",
  noindex: true,
});

export default function ServerPage() {
  return (
    <PageFrame>
      <HeaderCard crumbs={[{ name: "Home", path: "/" }, { name: "Folevi Server", path: "/server" }]}>
        <div className="flex flex-wrap items-center gap-3">
          <Eyebrow>Folevi Server</Eyebrow>
          <ComingSoonBadge />
        </div>
        <h1 className="mk-text-h1 mt-5 max-w-[16ch]">
          Folevi Server is <Mark>coming soon</Mark>.
        </h1>
        <p className="mk-text-lead mt-5 max-w-[54ch]">
          There’s no way to host Folevi yourself right now. Until there is, the free Mac, iPhone and iPad apps keep your
          notes in your own iCloud Drive, Dropbox, Google Drive or any folder, and a Folevi Cloud account syncs every app.
        </p>
        <div className="mt-8 flex flex-wrap gap-2.5">
          <ButtonLink href="/apps" size="lg">
            Get the apps
          </ButtonLink>
          <ButtonLink href={WEB_APP_URL} variant="secondary" size="lg">
            Open the web app
          </ButtonLink>
        </div>
      </HeaderCard>
    </PageFrame>
  );
}
