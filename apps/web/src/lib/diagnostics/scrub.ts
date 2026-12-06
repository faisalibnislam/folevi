// Crash reports (Sentry, owner 2026-12-01): what leaves the browser is the shape of a problem, never what the
// person wrote. Every event and breadcrumb passes through here before it's sent, so a note's text, a title, a
// file name or a search can't ride along in a request body, a query string, a console line or a clicked element.
// Kept free of the Sentry package so it's tested on its own (test/diagnostics-scrub.test.ts).

type Obj = Record<string, unknown>;

/** A URL without its query string or fragment (they can hold a search, a share token or a draft). */
export function stripQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

/** Breadcrumb kinds that can carry what the person typed or saw, dropped whole. */
const DROPPED_CATEGORIES = new Set(["console", "ui.input", "ui.keypress"]);

export interface CrumbLike {
  category?: string;
  message?: string;
  data?: Obj;
}

/** A breadcrumb as it may be sent, or null to drop it. */
export function scrubBreadcrumb<T extends CrumbLike>(crumb: T): T | null {
  const category = crumb.category ?? "";
  if (DROPPED_CATEGORIES.has(category)) return null;
  const next: T = { ...crumb };
  // A clicked element is named by its selector, which can include a title or label from a note.
  if (category.startsWith("ui.")) delete next.message;
  if (next.data) {
    const data: Obj = {};
    for (const [key, value] of Object.entries(next.data)) {
      if (key === "url" || key === "from" || key === "to") data[key] = typeof value === "string" ? stripQuery(value) : value;
      else if (key === "method" || key === "status_code" || key === "reason") data[key] = value;
    }
    next.data = data;
  }
  if (category === "navigation" || category === "fetch" || category === "xhr") {
    if (typeof next.message === "string") next.message = stripQuery(next.message);
  }
  return next;
}

export interface EventLike {
  request?: { url?: string; data?: unknown; cookies?: unknown; query_string?: unknown; headers?: Record<string, string> };
  extra?: Obj;
  user?: Obj;
  breadcrumbs?: CrumbLike[];
  transaction?: string;
  spans?: { description?: string; data?: Obj }[];
}

/** An event (an error or a performance trace) with everything that could hold content taken out. */
export function scrubEvent<T extends EventLike>(event: T): T {
  const next: T = { ...event };
  if (next.request) {
    const { url, headers } = next.request;
    const agent = headers?.["User-Agent"] ?? headers?.["user-agent"];
    next.request = { ...(url ? { url: stripQuery(url) } : {}), ...(agent ? { headers: { "User-Agent": agent } } : {}) };
  }
  delete next.extra;
  // No address, email or name: an anonymous report. (The SDK collects no user details either, dataCollection.ts.)
  if (next.user) next.user = typeof next.user.id === "string" ? { id: next.user.id } : undefined;
  if (next.breadcrumbs) next.breadcrumbs = next.breadcrumbs.map((c) => scrubBreadcrumb(c)).filter((c): c is CrumbLike => c !== null);
  if (next.transaction) next.transaction = stripQuery(next.transaction);
  if (next.spans) {
    next.spans = next.spans.map((s) => {
      const span = { ...s };
      if (span.description) span.description = stripQuery(span.description);
      if (span.data) {
        const data = { ...span.data };
        for (const key of Object.keys(data)) {
          if (key.includes("query") || key.includes("body") || key === "http.fragment") delete data[key];
          else if (typeof data[key] === "string" && (key === "url" || key.endsWith(".url"))) data[key] = stripQuery(data[key] as string);
        }
        span.data = data;
      }
      return span;
    });
  }
  return next;
}
