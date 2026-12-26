import { ConvexError } from "convex/values";

export type ErrorCode =
  | "unauthenticated"
  | "email_unverified"
  | "mfa_required"
  | "suspended"
  | "account_deleted"
  | "profile_missing"
  | "forbidden"
  | "not_found"
  | "invalid_argument"
  | "invalid_block"
  | "conflict"
  | "rate_limited"
  | "quota_exceeded"
  | "maintenance"
  | "expired"
  | "password_required"
  | "unsupported_file"
  | "limit_exceeded"
  | "device_limit"
  | "out_of_credits"
  /** Folevi Server: a guest tried to make something of their own (lib/serverGuest.ts). */
  | "guest_read_only"
  /** REST API: the same Idempotency-Key with a different request. */
  | "idempotency_key_reused";

/** Refuses, saying why. Convex reports what is thrown to Sentry, so the message never holds a title, a name or an address. */
export function fail(code: ErrorCode, message?: string, extra?: Record<string, string | number | boolean>): never {
  throw new ConvexError({ code, message: message ?? code, ...extra });
}

/** What a refusal (`fail`) says, or null for any other error. */
export function refusalMessage(e: unknown): string | null {
  const message = e instanceof ConvexError ? (e.data as { message?: unknown } | undefined)?.message : undefined;
  return typeof message === "string" ? message : null;
}
