// The crash-report relay (lib/diagnostics/client.ts `tunnel`): the browser sends Sentry envelopes here, on
// Folevi's own address, and they're passed on to Sentry's ingest. Only envelopes for Folevi's own web project are
// accepted, so this can't be used to send anything anywhere else. The visitor's address isn't passed on.
import { isSameOrigin } from "@/lib/auth/origin";

export const dynamic = "force-dynamic";

const MAX_BYTES = 1024 * 1024;

/** Where the configured project's envelopes go, or null when reports are off. */
function target(): { host: string; projectId: string } | null {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn || process.env.NEXT_PUBLIC_FOLEVI_EDITION === "server") return null;
  try {
    const url = new URL(dsn);
    const projectId = url.pathname.replace(/^\/+/, "");
    return projectId ? { host: url.host, projectId } : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const to = target();
  if (!to) return new Response(null, { status: 404 });
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) return new Response(null, { status: 413 });
  const body = await request.arrayBuffer();
  if (body.byteLength > MAX_BYTES) return new Response(null, { status: 413 });
  // An envelope's first line is its JSON header, which names the DSN it was made for.
  const text = new TextDecoder().decode(body.slice(0, Math.min(body.byteLength, 4096)));
  const firstLine = text.split("\n", 1)[0] ?? "";
  let dsn: URL;
  try {
    dsn = new URL((JSON.parse(firstLine) as { dsn?: string }).dsn ?? "");
  } catch {
    return new Response(null, { status: 400 });
  }
  if (dsn.host !== to.host || dsn.pathname.replace(/^\/+/, "") !== to.projectId) return new Response(null, { status: 400 });
  try {
    const res = await fetch(`https://${to.host}/api/${to.projectId}/envelope/`, {
      method: "POST",
      headers: { "content-type": "application/x-sentry-envelope" },
      body,
    });
    return new Response(null, { status: res.ok ? 200 : res.status });
  } catch {
    return new Response(null, { status: 502 });
  }
}
