"use node";
// A small IMAP4rev1 client over TLS (RFC 3501), just enough for Folevi Server's email to note
// (convex/emailIn.ts): LOGIN, SELECT, UID SEARCH UNSEEN, UID FETCH (RFC822.SIZE and BODY.PEEK[]),
// UID STORE +FLAGS (\Seen) and LOGOUT. Literals ({n} followed by n bytes) are read wherever the server sends
// them, and sent (synchronizing, waiting for "+") for a user name or password that can't be quoted.
//
// Node only (node:tls): imported from "use node" actions alone. Never logs a credential or a message.
import tls from "node:tls";

export interface ImapOptions {
  host: string;
  port: number;
  /** Extra TLS options (tests pass their own certificate authority). */
  tls?: Omit<tls.ConnectionOptions, "host" | "port">;
  /** No answer for this long: the connection is given up. */
  timeoutMs?: number;
}

/** One server response: the line (literals left as their `{n}` markers) and the literals in order. */
export interface ImapResponse {
  line: string;
  literals: Buffer[];
}

/** The server said NO or BAD, or the connection failed; `kind` says which, for a message in words. */
export class ImapError extends Error {
  constructor(
    readonly kind: "connect" | "tls" | "auth" | "folder" | "protocol" | "timeout" | "closed",
    message: string,
  ) {
    super(message);
  }
}

/** The largest message read in full (bigger ones are skipped by the caller using RFC822.SIZE). */
export const MAX_IMAP_LITERAL = 30 * 1024 * 1024;

/**
 * A string for an IMAP command: a quoted string when it can be one, else null (it then goes as a literal).
 * Quoted strings can't hold CR, LF, NUL or 8-bit characters.
 */
export function quoteImap(value: string): string | null {
  if (/[\r\n\0]/.test(value) || /[^\x01-\x7f]/.test(value)) return null;
  return `"${value.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
}

/** A mailbox name in IMAP's modified UTF-7 (RFC 3501 §5.1.3): "&" becomes "&-", other non-ASCII "&...-". */
export function encodeMailboxName(name: string): string {
  let out = "";
  let pending: number[] = [];
  const flush = () => {
    if (!pending.length) return;
    const bytes = new Uint8Array(pending.length * 2);
    pending.forEach((code, i) => {
      bytes[i * 2] = code >> 8;
      bytes[i * 2 + 1] = code & 0xff;
    });
    out += `&${Buffer.from(bytes).toString("base64").replace(/=+$/, "").replace(/\//g, ",")}-`;
    pending = [];
  };
  for (let i = 0; i < name.length; i++) {
    const code = name.charCodeAt(i);
    if (code >= 0x20 && code <= 0x7e) {
      flush();
      out += code === 0x26 ? "&-" : name[i];
    } else pending.push(code);
  }
  flush();
  return out;
}

/** Reads IMAP responses from a byte stream: lines, and the literals inside them. */
export class ImapReader {
  private buffer: Buffer = Buffer.alloc(0);
  private current: ImapResponse | null = null;
  /** Bytes still owed to the literal being read. */
  private literalLeft = 0;
  private literalParts: Buffer[] = [];
  private readonly ready: ImapResponse[] = [];

  /** Feeds bytes in; returns the responses they completed. */
  push(chunk: Buffer): ImapResponse[] {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    for (;;) {
      if (this.literalLeft > 0) {
        if (!this.buffer.length) break;
        const take = Math.min(this.literalLeft, this.buffer.length);
        this.literalParts.push(this.buffer.subarray(0, take));
        this.buffer = this.buffer.subarray(take);
        this.literalLeft -= take;
        if (this.literalLeft === 0) {
          this.current!.literals.push(Buffer.concat(this.literalParts));
          this.literalParts = [];
        }
        continue;
      }
      const cut = this.buffer.indexOf("\r\n");
      if (cut < 0) {
        if (this.buffer.length > 1024 * 1024) throw new ImapError("protocol", "The mail server sent a line that is too long.");
        break;
      }
      const text = this.buffer.subarray(0, cut).toString("latin1");
      this.buffer = this.buffer.subarray(cut + 2);
      const response = this.current ?? { line: "", literals: [] };
      response.line += text;
      const literal = /\{(\d+)\+?\}$/.exec(text);
      if (literal) {
        const size = Number(literal[1]);
        if (size > MAX_IMAP_LITERAL) throw new ImapError("protocol", "The mail server sent a message that is too large.");
        this.current = response;
        this.literalLeft = size;
        if (size === 0) response.literals.push(Buffer.alloc(0));
        continue;
      }
      this.current = null;
      this.ready.push(response);
    }
    return this.ready.splice(0);
  }
}

type Part = string | { literal: Buffer };

/** An argument for a command: quoted when possible, else a literal. */
function arg(value: string): Part {
  return quoteImap(value) ?? { literal: Buffer.from(value, "utf8") };
}

export class ImapClient {
  private reader = new ImapReader();
  private queue: ImapResponse[] = [];
  private waiters: { resolve: (r: ImapResponse) => void; reject: (e: Error) => void }[] = [];
  private failure: Error | null = null;
  private tagCounter = 0;

  private constructor(
    private readonly socket: tls.TLSSocket,
    private readonly timeoutMs: number,
  ) {
    socket.on("data", (chunk: Buffer) => {
      try {
        for (const r of this.reader.push(chunk)) this.deliver(r);
      } catch (e) {
        this.fail(e instanceof Error ? e : new ImapError("protocol", "The mail server's answer couldn't be read."));
        socket.destroy();
      }
    });
    socket.on("error", (e: Error) => this.fail(new ImapError("closed", `The connection to the mail server failed (${e.message.slice(0, 120)}).`)));
    socket.on("close", () => this.fail(new ImapError("closed", "The mail server closed the connection.")));
    socket.setTimeout(timeoutMs, () => {
      this.fail(new ImapError("timeout", "The mail server stopped answering."));
      socket.destroy();
    });
  }

  /** Opens a TLS connection and reads the greeting. */
  static async connect(opts: ImapOptions): Promise<ImapClient> {
    const timeoutMs = opts.timeoutMs ?? 20_000;
    const socket = await new Promise<tls.TLSSocket>((resolve, reject) => {
      const s = tls.connect({ host: opts.host, port: opts.port, servername: /^[\d.:]+$/.test(opts.host) ? undefined : opts.host, ...opts.tls });
      const timer = setTimeout(() => {
        s.destroy();
        reject(new ImapError("timeout", "The mail server didn't answer."));
      }, timeoutMs);
      s.once("secureConnect", () => {
        clearTimeout(timer);
        resolve(s);
      });
      s.once("error", (e: Error & { code?: string }) => {
        clearTimeout(timer);
        const tlsProblem = /CERT|SSL|TLS|self.signed|unable to verify|wrong version/i.test(`${e.code ?? ""} ${e.message}`);
        reject(
          tlsProblem
            ? new ImapError("tls", "A secure connection to the mail server couldn't be made. Use its TLS port (usually 993).")
            : new ImapError("connect", "Folevi couldn't reach the mail server. Check its host name and port."),
        );
      });
    });
    const client = new ImapClient(socket, timeoutMs);
    const greeting = await client.next();
    if (/^\* BYE/i.test(greeting.line)) throw new ImapError("connect", "The mail server refused the connection.");
    if (!/^\* (OK|PREAUTH)/i.test(greeting.line)) throw new ImapError("protocol", "That doesn't look like an IMAP server.");
    return client;
  }

  private deliver(r: ImapResponse) {
    const w = this.waiters.shift();
    if (w) w.resolve(r);
    else this.queue.push(r);
  }

  private fail(e: Error) {
    if (this.failure) return;
    this.failure = e;
    for (const w of this.waiters.splice(0)) w.reject(e);
  }

  private next(): Promise<ImapResponse> {
    const queued = this.queue.shift();
    if (queued) return Promise.resolve(queued);
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => this.waiters.push({ resolve, reject }));
  }

  /**
   * Sends one command and collects its untagged responses until the tagged answer. A literal argument is
   * sent after the server's "+" continuation. Throws ImapError when the answer is NO or BAD.
   */
  async command(parts: Part[], failKind: ImapError["kind"] = "protocol", failMessage = "The mail server refused a request."): Promise<ImapResponse[]> {
    const tag = `F${++this.tagCounter}`;
    let pending = `${tag} `;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]!;
      if (i > 0) pending += " ";
      if (typeof p === "string") {
        pending += p;
        continue;
      }
      this.socket.write(`${pending}{${p.literal.length}}\r\n`);
      pending = "";
      for (;;) {
        const r = await this.next();
        if (r.line.startsWith("+")) break;
        if (r.line.startsWith(`${tag} `)) throw new ImapError(failKind, failMessage);
      }
      this.socket.write(p.literal);
    }
    this.socket.write(`${pending}\r\n`);
    const untagged: ImapResponse[] = [];
    for (;;) {
      const r = await this.next();
      if (!r.line.startsWith(`${tag} `)) {
        untagged.push(r);
        continue;
      }
      const status = r.line.slice(tag.length + 1, tag.length + 4).toUpperCase();
      if (status !== "OK ") throw new ImapError(failKind, failMessage);
      return untagged;
    }
  }

  async login(username: string, password: string): Promise<void> {
    await this.command(["LOGIN", arg(username), arg(password)], "auth", "The mail server didn't accept the user name and password.");
  }

  /** Opens a folder; returns how many messages it has and its UIDVALIDITY (UIDs are only stable within one). */
  async select(folder: string): Promise<{ exists: number; uidValidity: string }> {
    const untagged = await this.command(["SELECT", arg(encodeMailboxName(folder))], "folder", `The mail server has no folder named "${folder.slice(0, 80)}".`);
    let exists = 0;
    let uidValidity = "0";
    for (const r of untagged) {
      const e = /^\* (\d+) EXISTS/i.exec(r.line);
      if (e) exists = Number(e[1]);
      const u = /\[UIDVALIDITY (\d+)\]/i.exec(r.line);
      if (u) uidValidity = u[1]!;
    }
    return { exists, uidValidity };
  }

  /** The UIDs of the messages not read yet, oldest first. */
  async unseen(): Promise<number[]> {
    const untagged = await this.command(["UID SEARCH UNSEEN"]);
    const uids: number[] = [];
    for (const r of untagged) {
      const m = /^\* SEARCH\b(.*)$/i.exec(r.line);
      if (m) for (const n of m[1]!.trim().split(/\s+/)) if (/^\d+$/.test(n)) uids.push(Number(n));
    }
    return uids.sort((a, b) => a - b);
  }

  /** Each message's size in bytes, by UID. */
  async sizes(uids: number[]): Promise<Map<number, number>> {
    const out = new Map<number, number>();
    if (!uids.length) return out;
    const untagged = await this.command([`UID FETCH ${uids.join(",")} (UID RFC822.SIZE)`]);
    for (const r of untagged) {
      const uid = /\bUID (\d+)/i.exec(r.line);
      const size = /\bRFC822\.SIZE (\d+)/i.exec(r.line);
      if (uid && size) out.set(Number(uid[1]), Number(size[1]));
    }
    return out;
  }

  /** The whole message (RFC 5322 bytes), without marking it read. Null when the server has no such message. */
  async fetchRaw(uid: number): Promise<Buffer | null> {
    const untagged = await this.command([`UID FETCH ${uid} (UID BODY.PEEK[])`]);
    for (const r of untagged) {
      if (!/^\* \d+ FETCH/i.test(r.line)) continue;
      const got = /\bUID (\d+)/i.exec(r.line);
      if (got && Number(got[1]) !== uid) continue;
      if (r.literals.length) return r.literals[r.literals.length - 1]!;
      const quoted = /BODY\[\] "((?:[^"\\]|\\.)*)"/i.exec(r.line);
      if (quoted) return Buffer.from(quoted[1]!.replace(/\\(.)/g, "$1"), "latin1");
    }
    return null;
  }

  /** Marks messages read. */
  async markSeen(uids: number[]): Promise<void> {
    if (!uids.length) return;
    await this.command([`UID STORE ${uids.join(",")} +FLAGS.SILENT (\\Seen)`]);
  }

  /** Says goodbye and closes the connection (never throws). */
  async logout(): Promise<void> {
    try {
      if (!this.failure) await this.command(["LOGOUT"]);
    } catch {
      // Closing anyway.
    } finally {
      this.socket.end();
      this.socket.destroy();
    }
  }
}
