// Reads a raw email (RFC 5322 with MIME parts) into the shape of Resend's Received emails API, so Folevi
// Server's IMAP mail (convex/emailIn.ts) goes through the same email-to-note reader as Folevi Cloud's
// (@folevi/email readNoteEmail): from, to, cc, subject, text, html, message_id, created_at, the attachments'
// names and the SPF/DKIM/DMARC results the receiving mail server wrote in its Authentication-Results header.
//
// Only what a note needs: the first text/plain and text/html parts, attachment names (never their bytes).

/** Header names lowercased, values unfolded; repeated headers keep every value, top first. */
export type Headers = Map<string, string[]>;

const MAX_DEPTH = 8;
const MAX_PARTS = 200;

/** Bytes as a "binary" string: one character per byte (how headers and boundaries are read). */
export function binaryString(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return out;
}

function bytesOf(binary: string): Uint8Array {
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i) & 0xff;
  return out;
}

/** Text in a charset (UTF-8 when unknown or unsupported). */
function decodeCharset(bytes: Uint8Array, charset: string | undefined): string {
  const label = (charset ?? "utf-8").trim().toLowerCase() || "utf-8";
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function base64Binary(text: string): string {
  const clean = text.replace(/[^A-Za-z0-9+/]/g, "");
  try {
    return atob(clean + "===".slice((clean.length + 3) % 4));
  } catch {
    return "";
  }
}

function quotedPrintableBinary(text: string, underscoreIsSpace = false): string {
  const t = underscoreIsSpace ? text.replace(/_/g, " ") : text;
  return t.replace(/=\r?\n/g, "").replace(/=([0-9A-Fa-f]{2})/g, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/** A header value with RFC 2047 encoded words (=?charset?B|Q?text?=) decoded. */
export function decodeWords(value: string): string {
  return value
    .replace(/(=\?[^?\s]+\?[BbQq]\?[^?\s]*\?=)\s+(?==\?)/g, "$1")
    .replace(/=\?([^?\s]+)\?([BbQq])\?([^?\s]*)\?=/g, (_m, charset: string, enc: string, text: string) => {
      const binary = enc.toUpperCase() === "B" ? base64Binary(text) : quotedPrintableBinary(text, true);
      return decodeCharset(bytesOf(binary), charset.split("*")[0]);
    });
}

/** Splits a message (or part) into its headers and body. */
export function splitMessage(binary: string): { headers: Headers; body: string } {
  const m = /\r?\n\r?\n/.exec(binary);
  const head = m ? binary.slice(0, m.index) : binary;
  const body = m ? binary.slice(m.index + m[0].length) : "";
  const headers: Headers = new Map();
  const unfolded = head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/);
  for (const line of unfolded.slice(0, 1000)) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    const list = headers.get(name);
    if (list) list.push(value);
    else headers.set(name, [value]);
  }
  return { headers, body };
}

const first = (h: Headers, name: string) => h.get(name)?.[0];

/** A header like Content-Type: its value and its parameters (lowercased names; RFC 2231 continuations joined). */
export function headerParams(value: string | undefined): { value: string; params: Record<string, string> } {
  if (!value) return { value: "", params: {} };
  const parts = value.match(/(?:[^;"]|"(?:[^"\\]|\\.)*")+/g) ?? [];
  const params: Record<string, string> = {};
  const extended: Record<string, string[]> = {};
  for (const raw of parts.slice(1)) {
    const eq = raw.indexOf("=");
    if (eq < 0) continue;
    const key = raw.slice(0, eq).trim().toLowerCase();
    let val = raw.slice(eq + 1).trim();
    if (val.startsWith('"')) val = val.slice(1, -1).replace(/\\(.)/g, "$1");
    const cont = /^([^*]+)\*(\d+)?\*?$/.exec(key);
    if (cont) {
      const base = cont[1]!;
      (extended[base] ??= [])[Number(cont[2] ?? 0)] = val;
    } else params[key] = val;
  }
  for (const [key, pieces] of Object.entries(extended)) {
    const joined = pieces.join("");
    const m = /^([^']*)'[^']*'(.*)$/.exec(joined);
    if (m) {
      const bin = m[2]!.replace(/%([0-9A-Fa-f]{2})/g, (_x, hex: string) => String.fromCharCode(parseInt(hex, 16)));
      params[key] = decodeCharset(bytesOf(bin), m[1] || "utf-8");
    } else params[key] ??= joined;
  }
  return { value: parts[0]!.trim().toLowerCase(), params };
}

function decodeBody(body: string, encoding: string | undefined): string {
  const e = (encoding ?? "").trim().toLowerCase();
  if (e === "base64") return base64Binary(body);
  if (e === "quoted-printable") return quotedPrintableBinary(body);
  return body;
}

interface Collected {
  text: string | null;
  html: string | null;
  attachments: { filename: string; content_disposition: string; content_id?: string }[];
  parts: number;
}

function walk(binary: string, out: Collected, depth: number, defaultType = "text/plain"): void {
  if (depth > MAX_DEPTH || out.parts >= MAX_PARTS) return;
  out.parts++;
  const { headers, body } = splitMessage(binary);
  const type = headerParams(first(headers, "content-type") ?? defaultType);
  const disposition = headerParams(first(headers, "content-disposition"));
  const filename = decodeWords(disposition.params.filename ?? type.params.name ?? "");
  if (type.value.startsWith("multipart/")) {
    const boundary = type.params.boundary;
    if (!boundary) return;
    const childDefault = type.value === "multipart/digest" ? "message/rfc822" : "text/plain";
    const quoted = boundary.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // What comes after the closing boundary (--boundary--) is an epilogue; a message cut short has none.
    const close = new RegExp(`(?:^|\\r?\\n)--${quoted}--`).exec(body);
    const inner = close ? body.slice(0, close.index) : body;
    // The first piece is the preamble, before the first boundary.
    const pieces = inner.split(new RegExp(`(?:^|\\r?\\n)--${quoted}[ \\t]*(?:\\r?\\n|$)`)).slice(1);
    for (const piece of pieces) walk(piece, out, depth + 1, childDefault);
    return;
  }
  const isAttachment = disposition.value === "attachment" || (filename !== "" && !type.value.startsWith("text/"));
  if (isAttachment || type.value === "message/rfc822") {
    const cid = first(headers, "content-id");
    out.attachments.push({ filename: filename || (type.value === "message/rfc822" ? "message.eml" : ""), content_disposition: disposition.value || "attachment", ...(cid ? { content_id: cid } : {}) });
    return;
  }
  if (type.value === "text/plain" && out.text === null) out.text = decodeCharset(bytesOf(decodeBody(body, first(headers, "content-transfer-encoding"))), type.params.charset);
  else if (type.value === "text/html" && out.html === null) out.html = decodeCharset(bytesOf(decodeBody(body, first(headers, "content-transfer-encoding"))), type.params.charset);
}

type AuthCheck = "pass" | "fail" | "gray" | "processing_failed" | "unknown";

function check(results: string, method: string): AuthCheck {
  const m = new RegExp(`(?:^|[;\\s])${method}=([a-z]+)`, "i").exec(results);
  const r = m?.[1]?.toLowerCase();
  if (r === "pass") return "pass";
  if (r === "fail" || r === "hardfail" || r === "softfail" || r === "permerror") return "fail";
  if (r === "none" || r === "neutral" || r === "temperror" || r === "policy") return "gray";
  return "unknown";
}

/**
 * SPF, DKIM and DMARC from the top Authentication-Results header: the one the mailbox's own receiving
 * server added last (headers are prepended, and a sender's forged ones sit below it). Null without one.
 */
export function authenticationOf(headers: Headers): { spf: AuthCheck; dkim: AuthCheck; dmarc: AuthCheck } | null {
  const top = headers.get("authentication-results")?.[0];
  if (!top) return null;
  return { spf: check(top, "spf"), dkim: check(top, "dkim"), dmarc: check(top, "dmarc") };
}

/** Every address a header list names (the addresses only, lowercased). */
function addresses(values: string[] | undefined): string[] {
  const out: string[] = [];
  for (const v of values ?? []) for (const m of v.matchAll(/[^\s<>,;:"()]+@[^\s<>,;:"()]+/g)) out.push(m[0].toLowerCase());
  return out.slice(0, 100);
}

/** The recipients a message was delivered to: To, Cc, Delivered-To, X-Original-To and Envelope-To. */
export function recipientsOf(headers: Headers): string[] {
  return [...new Set(["to", "cc", "delivered-to", "x-original-to", "envelope-to"].flatMap((h) => addresses(headers.get(h))))];
}

/**
 * The raw message in the Received emails API's shape (what @folevi/email readNoteEmail reads), plus every
 * recipient address (for routing to the right person's address).
 */
export function parseRawEmail(raw: Uint8Array): { message: Record<string, unknown>; recipients: string[] } {
  const binary = binaryString(raw);
  const { headers } = splitMessage(binary);
  const collected: Collected = { text: null, html: null, attachments: [], parts: 0 };
  walk(binary, collected, 0);
  const date = Date.parse(first(headers, "date") ?? "");
  return {
    message: {
      from: decodeWords(first(headers, "from") ?? ""),
      to: decodeWords((headers.get("to") ?? []).join(", ")),
      cc: decodeWords((headers.get("cc") ?? []).join(", ")),
      subject: decodeWords(first(headers, "subject") ?? ""),
      ...(collected.text !== null ? { text: collected.text } : {}),
      ...(collected.html !== null ? { html: collected.html } : {}),
      message_id: first(headers, "message-id") ?? null,
      ...(Number.isFinite(date) ? { created_at: new Date(date).toISOString() } : {}),
      attachments: collected.attachments,
      authentication: authenticationOf(headers),
    },
    recipients: recipientsOf(headers),
  };
}
