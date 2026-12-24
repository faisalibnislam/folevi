// The browser half of crash reports (lib/diagnostics/consent.ts says when it runs). Loaded on its own after the
// page starts, so the Sentry SDK never weighs on the first screen and never reaches builds that don't report.
import * as Sentry from "@sentry/nextjs";
import { FOLEVI_VERSION } from "@/lib/version";
import { CRASH_REPORTS_EVENT, crashReportsEnabled } from "./consent";
import { scrubBreadcrumb, scrubEvent } from "./scrub";
import { DATA_COLLECTION } from "./dataCollection";

export const TUNNEL = "/api/monitoring";

export function startCrashReports(options: Partial<Sentry.BrowserOptions> = {}): void {
  Sentry.init({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    // Sent to Folevi's own address and passed on from there (app/api/monitoring/route.ts): the page's content
    // policy stays "self only", and blockers that drop third-party requests don't drop bug reports.
    tunnel: TUNNEL,
    release: `folevi-web@${FOLEVI_VERSION}`,
    environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
    dataCollection: { ...DATA_COLLECTION, httpBodies: [], httpHeaders: { allow: ["user-agent"] } },
    // Light tracing: one session in ten (owner, 2026-12-01). No replays, no profiles.
    tracesSampleRate: 0.1,
    // Each trace sent whole, through beforeSendTransaction. Streamed (the SDK's default), its spans skip the scrubber
    // and the switch.
    traceLifecycle: "static",
    integrations: [Sentry.browserTracingIntegration()],
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
    beforeSend: (event) => (crashReportsEnabled() ? scrubEvent(event) : null),
    beforeSendTransaction: (event) => (crashReportsEnabled() ? scrubEvent(event) : null),
    ...options,
  });
  // Turned off in Settings: nothing more goes out, the "a session began" pings included.
  window.addEventListener(CRASH_REPORTS_EVENT, () => {
    const sentry = Sentry.getClient();
    if (sentry) sentry.getOptions().enabled = crashReportsEnabled();
  });
}

export const captureRouterTransitionStart = Sentry.captureRouterTransitionStart;
export const captureException = Sentry.captureException;
