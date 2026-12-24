// Crash reports on the server (lib/diagnostics): Folevi Cloud only, with SENTRY_DSN (or the public one) set.
// Same rules as the browser: no request bodies, cookies or query strings, nothing a person wrote.
import type { Instrumentation } from "next";

const dsn = process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN;
const reports = Boolean(dsn) && process.env.FOLEVI_EDITION !== "server" && process.env.NEXT_PUBLIC_FOLEVI_EDITION !== "server";

export async function register() {
  if (!reports) return;
  const [Sentry, { scrubBreadcrumb, scrubEvent }, { DATA_COLLECTION }, { FOLEVI_VERSION }] = await Promise.all([
    import("@sentry/nextjs"),
    import("@/lib/diagnostics/scrub"),
    import("@/lib/diagnostics/dataCollection"),
    import("@/lib/version"),
  ]);
  Sentry.init({
    dsn,
    release: `folevi-web@${FOLEVI_VERSION}`,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    dataCollection: { ...DATA_COLLECTION, httpBodies: [], httpHeaders: { allow: ["user-agent"] } },
    tracesSampleRate: 0.1,
    // Whole traces, so beforeSendTransaction sees them (lib/diagnostics/client.ts).
    traceLifecycle: "static",
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
    beforeSend: (event) => scrubEvent(event),
    beforeSendTransaction: (event) => scrubEvent(event),
  });
}

export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (!reports) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.captureRequestError(...args);
};
