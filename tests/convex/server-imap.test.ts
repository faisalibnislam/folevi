// @vitest-environment node
// Folevi Server's email to note from the owner's mailbox (convex/lib/imap.ts, convex/lib/mime.ts,
// convex/emailInPoll.ts): the IMAP client against a stand-in IMAP server over real TLS (a throwaway
// self-signed certificate made with openssl), literals both ways, and raw MIME messages read into the shape the
// email-to-note pipeline takes.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import tls from "node:tls";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { readNoteEmail } from "@folevi/email";
import { encodeMailboxName, ImapReader, quoteImap } from "../../convex/lib/imap";
import { authenticationOf, parseRawEmail, splitMessage } from "../../convex/lib/mime";
import { noteTokenInAddress, plusNoteAddress } from "../../convex/lib/emailNotes";
import { pollMailbox, testMailbox } from "../../convex/emailInPoll";

const PASSWORD = 'pa ss"word\\ü'; // gitleaks:allow (a fake password; the ü makes the client send a literal)
const USER = "notes@example.com";

let haveOpenssl = true;
try {
  execFileSync("openssl", ["version"], { stdio: "ignore" });
} catch {
  haveOpenssl = false;
}

const MESSAGE_1 = [
  "Authentication-Results: mx.example.com; spf=pass smtp.mailfrom=jane@example.com; dkim=pass header.d=example.com; dmarc=pass header.from=example.com",
  "Authentication-Results: forged.example; dmarc=fail",
  "From: =?UTF-8?B?SsOkbmU=?= <Jane@Example.com>",
  "To: notes+n-abcdefghijkmnpqrstuvwxyz@example.com",
  "Subject: =?utf-8?Q?Caf=C3=A9_notes?=",
  "Message-ID: <m1@example.com>",
  "Date: Tue, 01 Dec 2026 09:12:00 +0000",
  "MIME-Version: 1.0",
  'Content-Type: multipart/mixed; boundary="outer"',
  "",
  "preamble",
  "--outer",
  'Content-Type: multipart/alternative; boundary="inner"',
  "",
  "--inner",
  "Content-Type: text/plain; charset=utf-8",
  "Content-Transfer-Encoding: quoted-printable",
  "",
  "Hello =E2=9C=93 from the caf=C3=A9.",
  "--inner",
  "Content-Type: text/html; charset=utf-8",
  "",
  "<p>Hello</p>",
  "--inner--",
  "--outer",
  'Content-Type: application/pdf; name="plan.pdf"',
  'Content-Disposition: attachment; filename="plan.pdf"',
  "Content-Transfer-Encoding: base64",
  "",
  "JVBERi0=",
  "--outer--",
  "epilogue",
  "",
].join("\r\n");

const MESSAGE_2 = ["From: Someone <someone@else.example>", "To: notes@example.com", "Subject: Not for anyone", "", "Hi"].join("\r\n");

/** A stand-in IMAP server: one folder, messages by UID, flags kept, and a log of the commands it got. */
function fakeImap(cert: { key: string; cert: string }) {
  const messages = new Map<number, { raw: Buffer; seen: boolean }>([
    [7, { raw: Buffer.from(MESSAGE_1, "utf8"), seen: false }],
    [9, { raw: Buffer.from(MESSAGE_2, "utf8"), seen: false }],
    [4, { raw: Buffer.from("Subject: old\r\n\r\nread", "utf8"), seen: true }],
  ]);
  const log: string[] = [];
  const server = tls.createServer({ key: cert.key, cert: cert.cert }, (socket) => {
    socket.write("* OK Fake IMAP ready\r\n");
    let buffer = Buffer.alloc(0);
    let literal: { tag: string; rest: string; size: number; user?: string } | null = null;
    let loginUser: string | null = null;
    const reply = (s: string) => socket.write(s);
    const handle = (tag: string, cmd: string, args: string, literals: string[]) => {
      log.push(`${cmd} ${cmd === "LOGIN" ? "***" : args}`.trim());
      if (cmd === "LOGIN") {
        // Quoted strings first, then literals: how this client sends a user name and an unquotable password.
        const quoted = [...args.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((q) => q[1]!.replace(/\\(.)/g, "$1"));
        const [user, pass] = [...quoted, ...literals];
        loginUser = user;
        return reply(user === USER && pass === PASSWORD ? `${tag} OK LOGIN done\r\n` : `${tag} NO [AUTHENTICATIONFAILED] nope\r\n`);
      }
      if (!loginUser) return reply(`${tag} BAD not logged in\r\n`);
      if (cmd === "SELECT") {
        if (!/^"?INBOX"?$|^"Entw&APw-rfe"$/.test(args)) return reply(`${tag} NO no such folder\r\n`);
        return reply(`* ${messages.size} EXISTS\r\n* OK [UIDVALIDITY 3857529045] UIDs valid\r\n${tag} OK [READ-WRITE] SELECT done\r\n`);
      }
      if (cmd === "UID" && /^SEARCH UNSEEN$/i.test(args)) {
        const uids = [...messages].filter(([, m]) => !m.seen).map(([u]) => u);
        return reply(`* SEARCH ${uids.join(" ")}\r\n${tag} OK SEARCH done\r\n`);
      }
      const fetch = /^FETCH ([\d,]+) \((.+)\)$/i.exec(args);
      if (cmd === "UID" && fetch) {
        let out = "";
        for (const uid of fetch[1]!.split(",").map(Number)) {
          const m = messages.get(uid);
          if (!m) continue;
          if (/RFC822\.SIZE/i.test(fetch[2]!)) out += `* ${uid} FETCH (UID ${uid} RFC822.SIZE ${m.raw.length})\r\n`;
          else {
            socket.write(`* ${uid} FETCH (UID ${uid} BODY[] {${m.raw.length}}\r\n`);
            socket.write(m.raw);
            socket.write(")\r\n");
          }
        }
        return reply(`${out}${tag} OK FETCH done\r\n`);
      }
      const store = /^STORE ([\d,]+) \+FLAGS\.SILENT \(\\Seen\)$/i.exec(args);
      if (cmd === "UID" && store) {
        for (const uid of store[1]!.split(",").map(Number)) {
          const m = messages.get(uid);
          if (m) m.seen = true;
        }
        return reply(`${tag} OK STORE done\r\n`);
      }
      if (cmd === "LOGOUT") {
        reply(`* BYE bye\r\n${tag} OK LOGOUT done\r\n`);
        return socket.end();
      }
      reply(`${tag} BAD unknown\r\n`);
    };
    let pendingLiterals: string[] = [];
    socket.on("data", (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        if (literal) {
          if (buffer.length < literal.size) return;
          pendingLiterals.push(buffer.subarray(0, literal.size).toString("utf8"));
          buffer = buffer.subarray(literal.size);
          literal = null;
          continue;
        }
        const cut = buffer.indexOf("\r\n");
        if (cut < 0) return;
        const line = buffer.subarray(0, cut).toString("utf8");
        buffer = buffer.subarray(cut + 2);
        const lit = /\{(\d+)\}$/.exec(line);
        if (lit) {
          // A synchronizing literal: ask for it, then keep reading the same command.
          literal = { tag: "", rest: line, size: Number(lit[1]) };
          (socket as unknown as { _partial?: string })._partial = ((socket as unknown as { _partial?: string })._partial ?? "") + line.slice(0, lit.index);
          socket.write("+ go ahead\r\n");
          continue;
        }
        const full = ((socket as unknown as { _partial?: string })._partial ?? "") + line;
        (socket as unknown as { _partial?: string })._partial = undefined;
        const m = /^(\S+) (UID|\S+) ?(.*)$/.exec(full)!;
        const literals = pendingLiterals;
        pendingLiterals = [];
        handle(m[1]!, m[2]!.toUpperCase(), m[3]!.trim(), literals);
      }
    });
  });
  return { server, messages, log };
}

describe.skipIf(!haveOpenssl)("the IMAP client against a stand-in server over TLS", () => {
  let dir = "";
  let cert = { key: "", cert: "" };
  let fake: ReturnType<typeof fakeImap>;
  let port = 0;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "folevi-imap-"));
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem")], { stdio: "ignore" });
    cert = { key: readFileSync(join(dir, "key.pem"), "utf8"), cert: readFileSync(join(dir, "cert.pem"), "utf8") };
    fake = fakeImap(cert);
    await new Promise<void>((resolve) => fake.server.listen(0, "127.0.0.1", resolve));
    port = (fake.server.address() as { port: number }).port;
  });

  afterAll(() => {
    fake?.server.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const settings = () => ({ host: "localhost", port, username: USER, password: PASSWORD, folder: "INBOX" });
  const trust = () => ({ tls: { ca: cert.cert } });

  test("a certificate the machine doesn't trust is refused", async () => {
    const r = await testMailbox(settings(), { timeoutMs: 5000 });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/secure connection/);
  });

  test("test connection signs in (the password as a literal) and counts unread mail", async () => {
    expect(await testMailbox(settings(), trust())).toEqual({ ok: true, unread: 2 });
    expect(await testMailbox({ ...settings(), password: "wrong" }, trust())).toEqual({ ok: false, error: "The mail server didn't accept the user name and password." });
    expect((await testMailbox({ ...settings(), folder: "Nope" }, trust())).error).toMatch(/no folder named "Nope"/);
    expect(fake.log).toContain("SELECT \"INBOX\"");
  });

  test("a poll reads unread mail after the last UID, hands over the raw bytes and marks only delivered mail read", async () => {
    const got: { uid: number; text: string }[] = [];
    const result = await pollMailbox(
      settings(),
      async (uidValidity) => {
        expect(uidValidity).toBe("3857529045");
        return 0;
      },
      async (uid, _v, raw) => {
        got.push({ uid, text: raw.toString("utf8") });
        return uid === 7;
      },
      trust(),
    );
    expect(result).toEqual({ uidValidity: "3857529045", lastUid: 9, delivered: 1 });
    expect(got.map((g) => g.uid)).toEqual([7, 9]);
    expect(got[0]!.text).toBe(MESSAGE_1);
    expect(fake.messages.get(7)!.seen).toBe(true);
    // Not for anyone: left unread in the owner's mailbox, and the next poll starts after it.
    expect(fake.messages.get(9)!.seen).toBe(false);
    expect(fake.log.some((l) => /^UID FETCH 7 \(UID BODY\.PEEK\[\]\)$/.test(l))).toBe(true);
    const again: number[] = [];
    await pollMailbox(settings(), async () => 9, async (uid) => (again.push(uid), true), trust());
    expect(again).toEqual([]);
  });
});

describe("IMAP pieces", () => {
  test("responses with literals split across reads", () => {
    const r = new ImapReader();
    expect(r.push(Buffer.from("* 1 FETCH (UID 3 BODY[] {5}\r\nhel"))).toEqual([]);
    const done = r.push(Buffer.from("lo)\r\nF1 OK done\r\n"));
    expect(done.map((d) => d.line)).toEqual(["* 1 FETCH (UID 3 BODY[] {5})", "F1 OK done"]);
    expect(done[0]!.literals[0]!.toString()).toBe("hello");
  });

  test("quoting and mailbox names", () => {
    expect(quoteImap('a "b" \\c')).toBe('"a \\"b\\" \\\\c"');
    expect(quoteImap("line\nbreak")).toBeNull();
    expect(quoteImap("ünï")).toBeNull();
    expect(encodeMailboxName("Entwürfe")).toBe("Entw&APw-rfe");
    expect(encodeMailboxName("A&B")).toBe("A&-B");
  });
});

describe("raw messages for email to note", () => {
  test("a multipart message reads as the pipeline's message, with the top Authentication-Results", () => {
    const { message, recipients } = parseRawEmail(Buffer.from(MESSAGE_1, "utf8"));
    expect(recipients).toEqual(["notes+n-abcdefghijkmnpqrstuvwxyz@example.com"]);
    const note = readNoteEmail(message)!;
    expect(note).toMatchObject({
      fromAddress: "jane@example.com",
      fromName: "Jäne",
      subject: "Café notes",
      text: "Hello ✓ from the café.",
      rfcMessageId: "m1@example.com",
      receivedAt: Date.parse("2026-12-01T09:12:00Z"),
      attachments: ["plan.pdf"],
      authentication: { spf: "pass", dkim: "pass", dmarc: "pass" },
    });
  });

  test("no Authentication-Results means unverified; an HTML-only message is read as text", () => {
    expect(authenticationOf(splitMessage("Subject: x\r\n\r\n").headers)).toBeNull();
    const html = ["From: a@b.example", "Content-Type: text/html; charset=iso-8859-1", "Content-Transfer-Encoding: base64", "", Buffer.from("<p>caf\xe9</p>", "latin1").toString("base64")].join("\r\n");
    const note = readNoteEmail(parseRawEmail(Buffer.from(html, "latin1")).message)!;
    expect(note.text).toBe("café");
    expect(note.authentication).toBeNull();
  });

  test("addresses: the token after a plus, and the address people send to", () => {
    expect(noteTokenInAddress("notes+n-abcdefghijkmnpqrstuvwxyz@example.com")).toBe("abcdefghijkmnpqrstuvwxyz");
    expect(noteTokenInAddress("N-ABCDEFGHIJKMNPQRSTUVWXYZ@folevi.com")).toBe("abcdefghijkmnpqrstuvwxyz");
    expect(noteTokenInAddress("notes@example.com")).toBeNull();
    expect(noteTokenInAddress("notesn-abcdefghijkmnpqrstuvwxyz@example.com")).toBeNull();
    expect(plusNoteAddress("tok", "Notes@Example.COM")).toBe("Notes+n-tok@example.com");
    expect(plusNoteAddress("tok", "notes+old@example.com")).toBe("notes+n-tok@example.com");
    expect(plusNoteAddress("tok", "notes")).toBeNull();
  });
});
