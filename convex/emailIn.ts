// Folevi Server's email to note from the owner's own mailbox (settings `emailIn`, docs/self-hosting/CONTRACT.md
// §8). With mode "imap", a cron (every 2 minutes) starts `emailInPoll.poll`, a Node action that reads the
// mailbox's unread mail over IMAP and hands each message to the same email-to-note pipeline Folevi Cloud's
// Resend webhook uses (emailNotes.receiveNoteMail): the same sender checks, daily limit and Inbox notes.
//
// A message goes to the person whose address it was sent to: their address on a server is the mailbox's with
// "+n-<token>" added (folevi+n-abc...@example.com), and the token is found in To, Cc, Delivered-To or
// X-Original-To. Mail without one goes to the account whose own address sent it, when that account has
// email to note turned on. Mail for nobody is left unread and isn't read again (the last UID seen is kept).
//
// Mode "folevi" (mail through Folevi Connect) isn't available yet: Connect has no inbound mail. Folevi Cloud
// never runs any of this.
import { v } from "convex/values";
import { internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internalMutation } from "./lib/functions";
import { internal } from "./_generated/api";
import { isServerEdition } from "./lib/edition";
import { noteTokenInAddress } from "./lib/emailNotes";
import { readServerSettings } from "./lib/serverSettings";
import { normalizeEmail } from "./lib/support";

/** Where the poll's state lives (systemSettings): a lease so two runs never overlap, and the last UID read. */
const STATE_KEY = "server.emailIn";
/** A run that hasn't finished in this long is taken to have died; the next tick starts another. */
export const EMAIL_IN_LEASE_MS = 5 * 60_000;

export type EmailInState = { leaseUntil: number; mailbox?: string; uidValidity?: string; lastUid?: number; lastRunAt?: number; lastError?: string | null };

/** The IMAP settings, password included (internal only: read by emailInPoll inside the backend). Null unless mode is imap. */
export const imapSettings = internalQuery({
  args: {},
  handler: async (ctx) => {
    if (!isServerEdition()) return null;
    const s = await readServerSettings(ctx);
    const imap = s.emailIn.imap;
    if (s.emailIn.mode !== "imap" || !imap?.host || !imap.password) return null;
    return { host: imap.host, port: imap.port, username: imap.username, password: imap.password, folder: imap.folder || "INBOX" };
  },
});

async function readState(ctx: QueryCtx | MutationCtx) {
  const row = await ctx.db
    .query("systemSettings")
    .withIndex("by_key", (q) => q.eq("key", STATE_KEY))
    .unique();
  return { row, state: (row?.value ?? { leaseUntil: 0 }) as EmailInState };
}

/** The cron (every 2 minutes): starts a poll when the server reads a mailbox and no other poll is running. */
export const tick = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!isServerEdition()) return null;
    const s = await readServerSettings(ctx);
    if (s.emailIn.mode !== "imap" || !s.emailIn.imap?.password) return null;
    const now = Date.now();
    const { row, state } = await readState(ctx);
    if (state.leaseUntil > now) return null;
    const next: EmailInState = { ...state, leaseUntil: now + EMAIL_IN_LEASE_MS };
    if (row) await ctx.db.patch(row._id, { value: next, updatedAt: now });
    else await ctx.db.insert("systemSettings", { key: STATE_KEY, value: next, updatedAt: now });
    await ctx.scheduler.runAfter(0, internal.emailInPoll.poll, {});
    return null;
  },
});

/** Where the last poll left off in this mailbox (null when the mailbox or its UIDVALIDITY changed). */
export const position = internalQuery({
  args: { mailbox: v.string(), uidValidity: v.string() },
  handler: async (ctx, args) => {
    const { state } = await readState(ctx);
    return state.mailbox === args.mailbox && state.uidValidity === args.uidValidity ? (state.lastUid ?? 0) : 0;
  },
});

/** A poll finished: where it got to, and the error in words when it failed (shown to the owner). The lease ends. */
export const finish = internalMutation({
  args: { mailbox: v.optional(v.string()), uidValidity: v.optional(v.string()), lastUid: v.optional(v.number()), error: v.union(v.string(), v.null()) },
  handler: async (ctx, args) => {
    const now = Date.now();
    const { row, state } = await readState(ctx);
    const next: EmailInState = {
      ...state,
      leaseUntil: 0,
      lastRunAt: now,
      lastError: args.error,
      ...(args.mailbox !== undefined && args.uidValidity !== undefined ? { mailbox: args.mailbox, uidValidity: args.uidValidity, lastUid: args.lastUid ?? 0 } : {}),
    };
    if (row) await ctx.db.patch(row._id, { value: next, updatedAt: now });
    else await ctx.db.insert("systemSettings", { key: STATE_KEY, value: next, updatedAt: now });
    return null;
  },
});

/**
 * Which email-to-note addresses a message is for (their tokens, at most 5): those named in its recipients
 * (n-<token> as the local part, or after a "+", "." or "-"), else the address of the account whose own
 * address sent it. Empty when it's for nobody.
 */
export const route = internalQuery({
  args: { recipients: v.array(v.string()), fromAddress: v.string() },
  handler: async (ctx, args): Promise<string[]> => {
    const tokens: string[] = [];
    for (const r of args.recipients.slice(0, 50)) {
      const token = noteTokenInAddress(r);
      if (!token || tokens.includes(token)) continue;
      const row = await ctx.db
        .query("emailNoteAddresses")
        .withIndex("by_token", (q) => q.eq("token", token))
        .first();
      if (row) tokens.push(token);
      if (tokens.length >= 5) break;
    }
    if (tokens.length) return tokens;
    const from = normalizeEmail(args.fromAddress);
    if (!from) return [];
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_email", (q) => q.eq("email", from))
      .first();
    if (!profile || profile.status !== "active") return [];
    const row = await ctx.db
      .query("emailNoteAddresses")
      .withIndex("by_profile", (q) => q.eq("profileId", profile._id))
      .first();
    return row ? [row.token] : [];
  },
});
