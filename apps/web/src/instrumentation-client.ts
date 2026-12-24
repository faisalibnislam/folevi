// Crash reports in the browser (lib/diagnostics): loaded after the page starts, and only in builds that report
// (Folevi Cloud with NEXT_PUBLIC_SENTRY_DSN set; never Folevi Server or the apps' built-in shell). Not when they're
// turned off, nor on a page whose address is a key (a shared note, an invitation).
import { crashReportsAvailable, crashReportsEnabled } from "@/lib/diagnostics/consent";
import { isSecretPath } from "@/lib/diagnostics/scrub";

type Client = typeof import("@/lib/diagnostics/client");
let client: Client | null = null;

if (crashReportsAvailable() && crashReportsEnabled() && !isSecretPath(window.location.pathname)) {
  import("@/lib/diagnostics/client")
    .then((c) => {
      c.startCrashReports();
      client = c;
    })
    .catch(() => {
      // Reports are a nicety: a failed load never touches the app.
    });
}

export function onRouterTransitionStart(url: string, navigationType: "push" | "replace" | "traverse") {
  client?.captureRouterTransitionStart(url, navigationType);
}
