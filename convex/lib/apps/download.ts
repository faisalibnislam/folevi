// Downloading a file from a public link for a connected app (add_file). The same checks as reading a web page
// (lib/ai/web.ts): never a private, local or internal address, the host's DNS answers looked at too, every redirect
// checked again, a deadline, a size cap, no cookies or credentials. https only. The address and the bytes are never
// logged: only what happened.
import { checkHost, MAX_REDIRECTS, readCapped } from "../ai/web";
import { fail } from "../errors";

const TIMEOUT_MS = 25_000;

export interface Downloaded {
  bytes: Uint8Array;
  /** What the server called it (the real type is read from the bytes later). */
  mimeType: string;
  /** From the server's own header, or the end of the address. */
  filename: string;
  /** The site it came from, for the app's activity. */
  host: string;
}

function nameFrom(disposition: string | null, url: URL): string {
  const star = /filename\*=UTF-8''([^;]+)/i.exec(disposition ?? "")?.[1];
  const plain = /filename="?([^";]+)"?/i.exec(disposition ?? "")?.[1];
  const last = url.pathname.split("/").filter(Boolean).pop() ?? "";
  for (const raw of [star, plain, last]) {
    if (!raw) continue;
    try {
      return decodeURIComponent(raw).slice(0, 200);
    } catch {
      return raw.slice(0, 200);
    }
  }
  return "file";
}

export async function download(raw: string, max: number): Promise<Downloaded> {
  const tooBig = `That file is too large. Files can be up to ${Math.round(max / 1024 / 1024)} MB.`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let current = raw;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!/^https:\/\//i.test(current)) fail("invalid_argument", "The link must start with https://.");
      const checked = await checkHost(current);
      if (!checked.ok) fail("invalid_argument", checked.error.replace("Pages on", "Files on").replace("read", "downloaded"));
      let res: Response;
      try {
        res = await fetch(checked.url.href, { method: "GET", redirect: "manual", credentials: "omit", signal: controller.signal, headers: { accept: "*/*", "user-agent": "Mozilla/5.0 (compatible; FoleviBot/1.0; +https://folevi.com)" } });
      } catch {
        fail("invalid_argument", controller.signal.aborted ? "That link took too long to answer." : "That link couldn't be reached.");
      }
      const drop = () => void res.body?.cancel().catch(() => {});
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        drop();
        if (!location) fail("invalid_argument", "That link couldn't be downloaded.");
        current = new URL(location, checked.url).href;
        continue;
      }
      if (!res.ok) {
        drop();
        fail("invalid_argument", `That link answered with an error (${res.status}).`);
      }
      if (/^\s*(text\/html|application\/xhtml\+xml)\b/i.test(res.headers.get("content-type") ?? "")) {
        drop();
        fail("invalid_argument", "That link is a web page, not a picture or file. Use the address of the file itself.");
      }
      if (Number(res.headers.get("content-length") ?? "0") > max) {
        drop();
        fail("invalid_argument", tooBig);
      }
      let bytes: Uint8Array;
      try {
        bytes = await readCapped(res, max + 1);
      } catch {
        fail("invalid_argument", controller.signal.aborted ? "That link took too long to answer." : "That link couldn't be downloaded.");
      }
      if (bytes.length > max) fail("invalid_argument", tooBig);
      if (!bytes.length) fail("invalid_argument", "That link has nothing in it.");
      return { bytes, mimeType: (res.headers.get("content-type") ?? "application/octet-stream").split(";")[0]!.trim().slice(0, 100), filename: nameFrom(res.headers.get("content-disposition"), checked.url), host: checked.url.hostname };
    }
    fail("invalid_argument", "That link redirects too many times.");
  } finally {
    clearTimeout(timer);
  }
}
