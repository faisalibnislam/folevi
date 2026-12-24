// Crash reports (Sentry, owner 2026-12-01): what leaves the browser is the shape of a problem, never what the
// person wrote. Every event and breadcrumb passes through here before it's sent, so a note's text, a title, a
// file name or a search can't ride along in a request body, a query string, a console line or a clicked element.
// Kept free of the Sentry package so it's tested on its own (test/diagnostics-scrub.test.ts).

type Obj = Record<string, unknown>;

/** Pages whose address is itself the key: shared notes, invitations, Vault links and calendar feeds. */
const SECRET_PATH = /\/(s|invite|share-invite|join|vault-link|api\/calendar)\/[^/?#\s"'”]+/g;

/** Whether this page's address is a key. Reports never start on one. */
export const isSecretPath = (path: string): boolean => path.search(SECRET_PATH) !== -1;

/** A URL without its query string or fragment (they can hold a search, a key or a draft), nor a link's token. */
export function stripQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return (cut === -1 ? url : url.slice(0, cut)).replace(SECRET_PATH, "/$1/*");
}

/** An error's own words, without what they quote (a title, a bad value) or an address's private parts. */
export function scrubMessage(text: string): string {
  return text
    .replace(/https?:\/\/[^\s"'”)]+/g, (url) => stripQuery(url))
    .replace(SECRET_PATH, "/$1/*")
    .replace(/“[^”]*”/g, "“…”")
    .replace(/"[^"]*"/g, '"…"');
}

/** A span's details: no queries, bodies or fragments under any name, and every address without its private parts. */
function scrubData(data: Obj): Obj {
  const out: Obj = {};
  for (const [key, value] of Object.entries(data)) {
    if (/query|body|fragment|cookie|header/i.test(key)) continue;
    out[key] = typeof value === "string" ? stripQuery(value) : Array.isArray(value) ? value.map((v) => (typeof v === "string" ? stripQuery(v) : v)) : value;
  }
  return out;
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
  message?: string;
  exception?: { values?: { value?: string; stacktrace?: { frames?: { filename?: string; abs_path?: string }[] } }[] };
  contexts?: Record<string, unknown>;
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
      if (span.data) span.data = scrubData(span.data);
      return span;
    });
  }
  // The page load or navigation itself: its details sit here, not among the spans.
  const trace = next.contexts?.trace as { data?: Obj } | undefined;
  if (trace?.data) next.contexts = { ...next.contexts, trace: { ...trace, data: scrubData(trace.data) } };
  if (next.message) next.message = scrubMessage(next.message);
  if (next.exception?.values) {
    next.exception = {
      ...next.exception,
      values: next.exception.values.map((v) => ({
        ...v,
        ...(v.value ? { value: scrubMessage(v.value) } : {}),
        ...(v.stacktrace?.frames
          ? { stacktrace: { ...v.stacktrace, frames: v.stacktrace.frames.map((f) => ({ ...f, ...(f.filename ? { filename: stripQuery(f.filename) } : {}), ...(f.abs_path ? { abs_path: stripQuery(f.abs_path) } : {}) })) } }
          : {}),
      })),
    };
  }
  return next;
}
