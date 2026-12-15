import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

// Better Auth's rate limits, kept in this component's rateLimit table (auth.ts passes these as
// rateLimit.customStorage). Its own database storage reads a row in one call and inserts it in another, so two
// requests at once from one address both tried to insert the same key: Better Auth caught the second and retried,
// but the failed insert still ended as an error in Sentry (FOLEVI-CONVEX-2, "rateLimit key already exists").
// `consume` reads and writes in one mutation, so concurrent requests are serialized by Convex instead.

const row = (ctx: { db: import("./_generated/server").QueryCtx["db"] }, key: string) =>
  ctx.db
    .query("rateLimit")
    .withIndex("key", (q) => q.eq("key", key))
    .first();

export const get = query({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    const r = await row(ctx, key);
    return r ? { key: r.key, count: r.count, lastRequest: r.lastRequest } : null;
  },
});

export const set = mutation({
  args: { key: v.string(), count: v.number(), lastRequest: v.number() },
  handler: async (ctx, { key, count, lastRequest }) => {
    const r = await row(ctx, key);
    if (r) await ctx.db.patch(r._id, { count, lastRequest });
    else await ctx.db.insert("rateLimit", { key, count, lastRequest });
  },
});

/** How many stale rows one consume clears, oldest first, so the table doesn't grow with every address seen. */
const PRUNE_BATCH = 20;

/**
 * Records one request against `key` and says whether it's allowed, the way Better Auth's database storage does:
 * a window starts at the first request and resets once `window` seconds have passed since the last one counted;
 * `retryAfter` is the seconds until that happens.
 */
export const consume = mutation({
  args: { key: v.string(), window: v.number(), max: v.number(), pruneAfterSeconds: v.number() },
  handler: async (ctx, { key, window, max, pruneAfterSeconds }) => {
    const now = Date.now();
    const windowMs = window * 1000;
    const r = await row(ctx, key);
    if (!r) {
      await ctx.db.insert("rateLimit", { key, count: 1, lastRequest: now });
      return { allowed: true, retryAfter: null };
    }
    if (now - r.lastRequest > windowMs) {
      await ctx.db.patch(r._id, { count: 1, lastRequest: now });
      const cutoff = now - pruneAfterSeconds * 1000;
      for (const old of await ctx.db.query("rateLimit").order("asc").take(PRUNE_BATCH)) {
        if (old._id !== r._id && old.lastRequest < cutoff) await ctx.db.delete(old._id);
      }
      return { allowed: true, retryAfter: null };
    }
    if (r.count < max) {
      await ctx.db.patch(r._id, { count: r.count + 1, lastRequest: now });
      return { allowed: true, retryAfter: null };
    }
    return { allowed: false, retryAfter: Math.ceil((r.lastRequest + windowMs - now) / 1000) };
  },
});
