"use node";
// Folevi Server: reads the owner's mailbox over IMAP (settings emailIn.mode "imap") and turns new mail into
// notes through the email-to-note pipeline (convex/emailIn.ts says how a message finds its person). Also the
// admin panel's "Test connection" (serverAdmin.testEmailIn). The password is read inside the backend
// (emailIn.imapSettings), never passed in arguments. Logs carry outcomes only: never an address, subject,
// message or credential.
import { internalAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { ImapClient, ImapError, type ImapOptions } from "./lib/imap";
import { parseRawEmail } from "./lib/mime";
import { receiveNoteMail } from "./emailNotes";

/** At most this many messages per run (the next run takes the rest, two minutes later). */
export const EMAIL_IN_BATCH = 20;
/** Messages bigger than this aren't read (left unread, and skipped from then on). */
export const EMAIL_IN_MAX_BYTES = 10 * 1024 * 1024;

export type ImapSettings = { host: string; port: number; username: string; password: string; folder: string };

/** An IMAP failure in words for the owner. */
export function describeImapError(e: unknown): string {
  if (e instanceof ImapError) return e.message;
  return "Folevi couldn't read the mailbox. Check the server, port, user name and password.";
}

/**
 * One pass over the mailbox: new unread messages (UIDs above `after`), each handed to `deliver`, which says
 * whether it was for someone (then it's marked read). Returns the folder's UIDVALIDITY and the last UID looked at.
 */
export async function pollMailbox(
  settings: ImapSettings,
  after: (uidValidity: string) => Promise<number>,
  deliver: (uid: number, uidValidity: string, raw: Buffer) => Promise<boolean>,
  options: Pick<ImapOptions, "tls" | "timeoutMs"> = {},
): Promise<{ uidValidity: string; lastUid: number; delivered: number }> {
  const client = await ImapClient.connect({ host: settings.host, port: settings.port, ...options });
  try {
    await client.login(settings.username, settings.password);
    const { uidValidity } = await client.select(settings.folder);
    const from = await after(uidValidity);
    const uids = (await client.unseen()).filter((u) => u > from).slice(0, EMAIL_IN_BATCH);
    const sizes = await client.sizes(uids);
    let lastUid = from;
    let delivered = 0;
    const seen: number[] = [];
    for (const uid of uids) {
      lastUid = Math.max(lastUid, uid);
      if ((sizes.get(uid) ?? 0) > EMAIL_IN_MAX_BYTES) continue;
      const raw = await client.fetchRaw(uid);
      if (!raw) continue;
      if (await deliver(uid, uidValidity, raw)) {
        seen.push(uid);
        delivered++;
      }
    }
    await client.markSeen(seen);
    return { uidValidity, lastUid, delivered };
  } finally {
    await client.logout();
  }
}

/** Files one raw message for whoever it's for. True when it was for someone (so it's marked read). */
async function deliverRaw(ctx: ActionCtx, uid: number, uidValidity: string, raw: Buffer): Promise<boolean> {
  const { message, recipients } = parseRawEmail(raw);
  const from = typeof message.from === "string" ? (/<([^<>\s]+)>\s*$/.exec(message.from)?.[1] ?? message.from) : "";
  const tokens: string[] = await ctx.runQuery(internal.emailIn.route, { recipients, fromAddress: from.trim() });
  if (!tokens.length) {
    console.log(JSON.stringify({ event: "email_note.inbound", provider: "imap", outcome: "no_recipient" }));
    return false;
  }
  try {
    await receiveNoteMail(ctx, `imap:${uidValidity}:${uid}`, tokens, async () => ({ ok: true, message }), "imap");
  } catch (e) {
    // One message that can't be filed (its person can't add notes, say) never stops the others.
    console.warn(JSON.stringify({ event: "email_note.inbound", provider: "imap", outcome: "failed", error: e instanceof Error ? e.name : "unknown" }));
  }
  return true;
}

/** The cron's run (started by emailIn.tick, which holds the lease until `finish`). */
export const poll = internalAction({
  args: {},
  handler: async (ctx) => {
    const settings = await ctx.runQuery(internal.emailIn.imapSettings, {});
    if (!settings) {
      await ctx.runMutation(internal.emailIn.finish, { error: null });
      return null;
    }
    const mailbox = `${settings.username}@${settings.host}/${settings.folder}`;
    try {
      const result = await pollMailbox(
        settings,
        async (uidValidity) => await ctx.runQuery(internal.emailIn.position, { mailbox, uidValidity }),
        async (uid, uidValidity, raw) => await deliverRaw(ctx, uid, uidValidity, raw),
      );
      await ctx.runMutation(internal.emailIn.finish, { mailbox, uidValidity: result.uidValidity, lastUid: result.lastUid, error: null });
      console.log(JSON.stringify({ event: "email_in.poll", outcome: "ok", delivered: result.delivered }));
    } catch (e) {
      await ctx.runMutation(internal.emailIn.finish, { error: describeImapError(e) });
      console.warn(JSON.stringify({ event: "email_in.poll", outcome: "failed", kind: e instanceof ImapError ? e.kind : "unknown" }));
    }
    return null;
  },
});

/** Test connection: signs in and opens the folder, reading nothing. */
export async function testMailbox(settings: ImapSettings, options: Pick<ImapOptions, "tls" | "timeoutMs"> = {}): Promise<{ ok: boolean; error?: string; unread?: number }> {
  let client: ImapClient | null = null;
  try {
    client = await ImapClient.connect({ host: settings.host, port: settings.port, timeoutMs: 15_000, ...options });
    await client.login(settings.username, settings.password);
    await client.select(settings.folder);
    const unread = (await client.unseen()).length;
    return { ok: true, unread };
  } catch (e) {
    return { ok: false, error: describeImapError(e) };
  } finally {
    await client?.logout();
  }
}

/** serverAdmin.testEmailIn's work (the caller checked that it's the owner or an admin). */
export const test = internalAction({
  args: {},
  handler: async (ctx): Promise<{ ok: boolean; error?: string; unread?: number }> => {
    const settings = await ctx.runQuery(internal.emailIn.imapSettings, {});
    if (!settings) return { ok: false, error: "Enter the IMAP server's details and password, and choose your own mailbox, first." };
    const result = await testMailbox(settings);
    console.log(JSON.stringify({ event: "email_in.test", outcome: result.ok ? "ok" : "failed" }));
    return result;
  },
});
