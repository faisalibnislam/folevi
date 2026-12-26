import type { MutationCtx } from "../_generated/server";
import { fail } from "./errors";
import { keyedHash } from "./crypto";

export interface RateRule {
  limit: number;
  windowMs: number;
}

/** Defaults; admins can override per rule via systemSettings key "rate_limits". */
export const DEFAULT_RATE_RULES = {
  bootstrap: { limit: 10, windowMs: 60 * 60_000 },
  invite: { limit: 30, windowMs: 60 * 60_000 },
  /** Vault writes (items, imports in batches of 100) per person. */
  vaultWrite: { limit: 600, windowMs: 60 * 60_000 },
  // Finding someone by email to share a Vault item with (vaultShares.findPerson): enough to share, too few to probe.
  vaultLookup: { limit: 30, windowMs: 60 * 60_000 },
  emailResend: { limit: 5, windowMs: 60 * 60_000 },
  passwordReset: { limit: 5, windowMs: 60 * 60_000 },
  publicLinkOpen: { limit: 120, windowMs: 60_000 },
  publicLinkPassword: { limit: 10, windowMs: 15 * 60_000 },
  /** Wrong passwords for one public link, whoever sends them (the rule above is per client). */
  publicLinkPasswordLink: { limit: 30, windowMs: 15 * 60_000 },
  syncBatch: { limit: 600, windowMs: 60_000 },
  /** Bulk note actions (move, star, archive, trash, restore, delete, empty Trash); each call is up to 50 notes. */
  bulk: { limit: 60, windowMs: 60_000 },
  upload: { limit: 120, windowMs: 60 * 60_000 },
  /**
   * Uploads made by an import (Settings > Import, Apple Notes), per person: a library's pictures and files come
   * in by the thousand, which `upload` would stop after 120 (storage quotas still apply).
   */
  importUpload: { limit: 6000, windowMs: 60 * 60_000 },
  // Text found in files and drawings, saved for search (convex/fileText.ts): a note full of PDFs opened once.
  fileText: { limit: 600, windowMs: 60 * 60_000 },
  comment: { limit: 120, windowMs: 60_000 },
  export: { limit: 20, windowMs: 60 * 60_000 },
  /** Notes made from imported files (imports.importText), per person: a whole library at once, not without end. */
  importNote: { limit: 3000, windowMs: 60 * 60_000 },
  /** Versions brought along when a library moves into the account (documents.importSnapshot), per person. */
  snapshotImport: { limit: 3000, windowMs: 60 * 60_000 },
  search: { limit: 600, windowMs: 60_000 },
  /** ⌘K search by meaning (each embeds the query), per person. */
  searchMeaning: { limit: 300, windowMs: 60 * 60_000 },
  deviceRegister: { limit: 60, windowMs: 60 * 60_000 },
  unsplash: { limit: 60, windowMs: 60 * 60_000 },
  /** Reading a bookmarked page's title, description and image. */
  bookmarkPreview: { limit: 120, windowMs: 60 * 60_000 },
  ai: { limit: 150, windowMs: 60 * 60_000 },
  /** The AI budget on plans with higher fair-use limits (Workspace Business). */
  aiHigh: { limit: 300, windowMs: 60 * 60_000 },
  /** Chunks embedded for semantic search per account (a Personal or a workspace); platform-paid. */
  aiIndex: { limit: 4_000, windowMs: 60 * 60_000 },
  /** AI agent runs per person (each also counts as an AI request and is paid in credits). */
  aiAgent: { limit: 40, windowMs: 60 * 60_000 },
  /** Approving or undoing an agent run's changes, per person. */
  aiAgentApply: { limit: 60, windowMs: 60 * 60_000 },
  /** Deep research jobs per person (each also holds and pays credits). */
  aiResearch: { limit: 10, windowMs: 60 * 60_000 },
  // A person saving their own AI keys, sealed, for their other devices (e2ee/accountRecords.ts).
  e2eeAccountRecords: { limit: 60, windowMs: 60 * 60_000 },
  /** Notes read for the knowledge graph per account (a Personal or a workspace); platform-paid. */
  aiGraph: { limit: 300, windowMs: 60 * 60_000 },
  /** Foli AI routines started by hand ("Run now"), per person (each run also holds and pays credits). */
  routineRunNow: { limit: 5, windowMs: 60 * 60_000 },
  /** Support requests from the support page or the app, per client (hashed IP). */
  supportSubmit: { limit: 10, windowMs: 60 * 60_000 },
  /** Support requests and in-app replies per requester address. */
  supportSubmitEmail: { limit: 5, windowMs: 60 * 60_000 },
  /** Inbound support email per sender address (beyond it, messages are dropped, not queued). */
  supportInbound: { limit: 20, windowMs: 60 * 60_000 },
  /** Notes made from email, per email-to-note address (beyond it, messages are dropped, not queued). */
  emailNote: { limit: 50, windowMs: 24 * 60 * 60_000 },
  /** Files added by a connected app or an API token, per person (their storage plan applies too). */
  appUpload: { limit: 600, windowMs: 60 * 60_000 },
  /** Connected apps (MCP), per connection: tool calls that read, searches (each runs a full-text query), writes. */
  mcpRead: { limit: 300, windowMs: 60_000 },
  mcpSearch: { limit: 120, windowMs: 60_000 },
  mcpWrite: { limit: 120, windowMs: 60_000 },
  mcpWriteDaily: { limit: 5_000, windowMs: 24 * 60 * 60_000 },
  /** The REST API (/api/v1), per personal access token: the same budgets as a connected app. */
  apiRead: { limit: 300, windowMs: 60_000 },
  apiSearch: { limit: 120, windowMs: 60_000 },
  apiWrite: { limit: 120, windowMs: 60_000 },
  apiWriteDaily: { limit: 5_000, windowMs: 24 * 60 * 60_000 },
  /** "Send test event" for a webhook, per person. */
  webhookTest: { limit: 20, windowMs: 60 * 60_000 },
  /** Subscribed calendars added or refreshed by hand, per person: each one makes the server fetch a link. */
  externalCalendar: { limit: 30, windowMs: 60 * 60_000 },
} satisfies Record<string, RateRule>;

export type RateRuleName = keyof typeof DEFAULT_RATE_RULES;

export async function ruleFor(ctx: MutationCtx, name: RateRuleName): Promise<RateRule> {
  const setting = await ctx.db
    .query("systemSettings")
    .withIndex("by_key", (q) => q.eq("key", "rate_limits"))
    .unique();
  const override = (setting?.value as Record<string, RateRule> | undefined)?.[name];
  if (override && override.limit > 0 && override.windowMs > 0) return override;
  return DEFAULT_RATE_RULES[name];
}

/**
 * Fixed-window counter. Throws `rate_limited` (with retryAfterMs) once the window is exhausted.
 * A rejected mutation rolls back its writes, so the durable rate-limit event is recorded by the request
 * that *reaches* the limit (which commits); every rejection is also written to the structured log.
 */
export async function consume(ctx: MutationCtx, name: RateRuleName, subject: string, cost = 1): Promise<void> {
  const rule = await ruleFor(ctx, name);
  const now = Date.now();
  const windowStart = now - (now % rule.windowMs);
  const subjectHash = await keyedHash(subject, "rate");
  const bucket = `${name}:${subjectHash}`;
  const row = await ctx.db
    .query("rateLimits")
    .withIndex("by_bucket", (q) => q.eq("bucket", bucket))
    .unique();
  if (!row || row.windowStart !== windowStart) {
    if (row) await ctx.db.patch(row._id, { windowStart, count: cost });
    else await ctx.db.insert("rateLimits", { bucket, windowStart, count: cost });
    return;
  }
  if (row.count + cost > rule.limit) {
    console.warn(JSON.stringify({ event: "rate_limited", rule: name, subject: subjectHash.slice(0, 12) }));
    fail("rate_limited", "Too many requests. Please wait a moment and try again.", {
      retryAfterMs: windowStart + rule.windowMs - now,
    });
  }
  await ctx.db.patch(row._id, { count: row.count + cost });
  if (row.count < rule.limit && row.count + cost >= rule.limit) {
    await ctx.db.insert("rateLimitEvents", { rule: name, subjectHash, createdAt: now });
  }
}
