// Crash reports in the browser (lib/diagnostics): loaded after the page starts, and only in builds that report
// (Folevi Cloud with NEXT_PUBLIC_SENTRY_DSN set; never Folevi Server or the apps' built-in shell).
import { crashReportsAvailable } from "@/lib/diagnostics/consent";

type Client = typeof import("@/lib/diagnostics/client");
let client: Client | null = null;

if (crashReportsAvailable()) {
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
