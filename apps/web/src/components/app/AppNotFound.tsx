import { FoleviLogo } from "@/components/brand/FoleviMark";
import { NotFoundHead } from "@/components/marketing/NotFoundHead";
import { marketingUrl } from "@/lib/env";

/** The product host's 404, in the look of the app's own not-found views (RouteView, DocumentView). */
export function AppNotFound() {
  return (
    <div className="ui-neutral-chrome min-h-dvh bg-canvas">
      <NotFoundHead site="app" />
      <header className="px-3 sm:px-6">
        <div className="mx-auto flex max-w-5xl items-center py-4">
          <a href={marketingUrl()} className="inline-flex items-center gap-2 text-ink" aria-label="Folevi home">
            <FoleviLogo height={22} title={null} />
          </a>
        </div>
      </header>
      <main id="main" className="px-3 pb-16 sm:px-6">
        <div className="mx-auto mt-24 max-w-md text-center">
          <h1 className="ui-display text-large-title">This page isn’t here</h1>
          <p className="mt-3 text-muted">The link may be old, or the address has a typo.</p>
          <nav aria-label="Ways back" className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <a href="/documents" className="ui-btn ui-btn-primary h-control px-4 text-callout">
              Open Folevi
            </a>
            <a href={`${marketingUrl()}/help-center`} className="ui-btn ui-btn-secondary h-control px-4 text-callout">
              Help Center
            </a>
            <a href={marketingUrl()} className="ui-btn ui-btn-ghost h-control px-4 text-callout">
              Home
            </a>
          </nav>
        </div>
      </main>
    </div>
  );
}
