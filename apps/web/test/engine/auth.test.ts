// Settings > Security's commands through the bridge host (commandsAuth.ts): what each asks the sign-in service,
// the web's words for its errors, a fresh view after a change, and nothing secret in an error.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BridgeHost } from "@/lib/engine/host";
import { resetNoteHost } from "@/lib/engine/noteHost";
import { resetGates } from "@/lib/engine/gates";
import type { NotificationSettings, Reply, SecuritySettings } from "@/lib/engine/protocol";
import { Posts, rig, type Rig } from "./fakes";

type Result = { data?: unknown; error?: { code?: string; status?: number; message?: string } | null };
const auth = vi.hoisted(() => {
  const yes = () => vi.fn(async (_: unknown): Promise<Result> => ({ data: { status: true } }));
  return {
    getSession: vi.fn(async () => ({ data: { user: { twoFactorEnabled: false } } })),
    $fetch: vi.fn(async () => ({ data: [] as unknown[] })),
    listAccounts: vi.fn(async () => ({ data: [{ id: "a1", providerId: "credential" }, { id: "a2", providerId: "google", createdAt: "2026-10-01T00:00:00.000Z" }] })),
    changePassword: yes(),
    unlinkAccount: yes(),
    twoFactor: { enable: yes(), verifyTotp: yes(), disable: yes(), generateBackupCodes: yes(), getTotpUri: yes() },
    passkey: { updatePasskey: yes(), deletePasskey: yes() },
  };
});
vi.mock("@/lib/auth/client", async (original) => ({ authErrorMessage: (await original<typeof import("@/lib/auth/client")>()).authErrorMessage, authClient: auth }));

const PLACE = "acct:user_1";
let host: BridgeHost;
let r: Rig;
let n = 0;
const send = async (name: string, args: Record<string, unknown>, kind = "command") => JSON.parse(await host.handle(JSON.stringify({ v: 1, id: String(++n), kind, place: PLACE, name, args }))) as Reply;
const ok = async (name: string, args: Record<string, unknown> = {}, kind = "command") => {
  const reply = await send(name, args, kind);
  if (!reply.ok) throw new Error(`${reply.error.code}: ${reply.error.message}`);
  return reply.value;
};
const failed = async (name: string, args: Record<string, unknown>) => {
  const reply = await send(name, args);
  if (reply.ok) throw new Error("It worked.");
  return reply.error;
};

beforeEach(() => {
  host = new BridgeHost({ post: new Posts().post, schedule: () => undefined, marker: { platform: "macos", protocol: 1, place: PLACE }, queryTimeoutMs: 50 });
  r = rig(PLACE);
  host.attach(r.deps());
  r.client.answer("users:listSessions", []);
  r.client.answer("passkeyUsage:lastUsed", []);
  r.client.answer("signInOptions:options", { google: true, apple: true });
});
afterEach(() => {
  host.dispose();
  resetNoteHost();
  resetGates();
  vi.clearAllMocks();
});

describe("password", () => {
  it("changes it and signs other devices out; a short one never leaves the page", async () => {
    await ok("security.changePassword", { current: "old one", password: "a longer password" });
    expect(auth.changePassword).toHaveBeenCalledWith({ currentPassword: "old one", newPassword: "a longer password", revokeOtherSessions: true });
    expect(await failed("security.changePassword", { current: "old one", password: "short" })).toMatchObject({ code: "invalid_args", message: "Use at least 10 characters for the new password." });
    expect(auth.changePassword).toHaveBeenCalledTimes(1);
  });

  it("words errors as the web does, and never repeats what was typed", async () => {
    auth.changePassword.mockResolvedValueOnce({ error: { code: "INVALID_PASSWORD", status: 400 } });
    expect((await failed("security.changePassword", { current: "old one", password: "a longer password" })).message).toBe("The email or password is incorrect.");
    auth.changePassword.mockResolvedValueOnce({ error: { status: 429 } });
    expect((await failed("security.changePassword", { current: "old one", password: "a longer password" })).message).toBe("Too many attempts. Wait up to an hour, then try again.");
    auth.changePassword.mockRejectedValueOnce(new Error("POST {\"currentPassword\":\"old one\"} failed"));
    expect(JSON.stringify(await failed("security.changePassword", { current: "old one", password: "a longer password" }))).not.toContain("old one");
  });
});

describe("two-step verification", () => {
  it("starts, confirms with six digits, and the open view says it's on", async () => {
    expect(((await ok("settings.security", {}, "query")) as SecuritySettings).twoFactor).toBe(false);
    auth.twoFactor.enable.mockResolvedValueOnce({ data: { totpURI: "otpauth://totp/x?secret=ABC", backupCodes: ["a-1"] } });
    expect(await ok("security.twoFactorStart", { password: "pw" })).toEqual({ totpUri: "otpauth://totp/x?secret=ABC", codes: ["a-1"] });
    expect(auth.twoFactor.enable).toHaveBeenCalledWith({ password: "pw", issuer: "Folevi", method: "totp" });
    expect(await failed("security.twoFactorConfirm", { code: "12a456" })).toMatchObject({ code: "invalid_args", message: "Enter all 6 digits." });
    auth.getSession.mockResolvedValue({ data: { user: { twoFactorEnabled: true } } });
    await ok("security.twoFactorConfirm", { code: "123456" });
    expect(auth.twoFactor.verifyTotp).toHaveBeenCalledWith({ code: "123456" });
    expect(((await ok("settings.security", {}, "query")) as SecuritySettings).twoFactor).toBe(true);
  });

  it("new codes, the key again, and off", async () => {
    auth.twoFactor.generateBackupCodes.mockResolvedValueOnce({ data: { backupCodes: ["c-3"] } });
    expect(await ok("security.backupCodes", { password: "pw" })).toEqual({ codes: ["c-3"] });
    auth.twoFactor.getTotpUri.mockResolvedValueOnce({ data: { totpURI: "otpauth://totp/y" } });
    expect(await ok("security.totpKey", { password: "pw" })).toEqual({ totpUri: "otpauth://totp/y" });
    await ok("security.twoFactorOff", { password: "pw" });
    expect(auth.twoFactor.disable).toHaveBeenCalledWith({ password: "pw" });
  });
});

describe("passkeys and sign-in methods", () => {
  it("renames and removes a passkey", async () => {
    await ok("security.renamePasskey", { id: "pk1", name: " Work Mac " });
    expect(auth.passkey.updatePasskey).toHaveBeenCalledWith({ id: "pk1", name: "Work Mac" });
    await ok("security.removePasskey", { id: "pk1" });
    expect(auth.passkey.deletePasskey).toHaveBeenCalledWith({ id: "pk1" });
  });

  it("lists what's offered and linked, and says when a sign-in is too old to remove one", async () => {
    // (The second read has the sign-in service's answer: the first query can time out before it.)
    await ok("settings.security", {}, "query");
    expect(((await ok("settings.security", {}, "query")) as SecuritySettings).methodRows).toEqual([
      { id: "apple", linked: false, linkedAt: null },
      { id: "google", linked: true, linkedAt: Date.parse("2026-10-01T00:00:00.000Z") },
    ]);
    auth.unlinkAccount.mockResolvedValueOnce({ error: { code: "SESSION_NOT_FRESH", status: 403 } });
    expect((await failed("security.unlinkMethod", { method: "google" })).code).toBe("session_not_fresh");
    await ok("security.unlinkMethod", { method: "google" });
    expect(auth.unlinkAccount).toHaveBeenLastCalledWith({ accountId: "a2" });
    // One that isn't linked (any more) has nothing to remove.
    auth.unlinkAccount.mockClear();
    await ok("security.unlinkMethod", { method: "apple" });
    expect(auth.unlinkAccount).not.toHaveBeenCalled();
    expect((await failed("security.unlinkMethod", { method: "credential" })).code).toBe("invalid_args");
  });
});

describe("the Vault's notifications", () => {
  it("shows its topic where there's a Vault, without an email switch, and saves it", async () => {
    expect(((await ok("settings.notifications", {}, "query")) as NotificationSettings).topics.map((t) => t.id)).not.toContain("vault");
    r.client.answer("vault:get", { id: "v1" });
    expect(((await ok("settings.notifications", {}, "query")) as NotificationSettings).topics.at(-1)).toMatchObject({ id: "vault", inApp: true, noEmail: true });
    await ok("settings.setNotificationTopic", { topic: "vault", inApp: false });
    expect(r.client.mutations.at(-1)).toMatchObject({ name: "users:updateProfile", args: { notificationPrefs: { inApp: { vault: false, mentions: true } } } });
    expect((await failed("settings.setNotificationTopic", { topic: "vault", email: true })).code).toBe("invalid_args");
  });
});

describe("exporting every conversation", () => {
  it("gathers every page into one zip, or says there are none", async () => {
    r.client.answer("aiChat:exportAll", { page: [{ folder: "Personal", name: "Kyoto", markdown: "# Kyoto" }, { folder: "Personal", name: "Kyoto", markdown: "# Again" }], isDone: true, continueCursor: "" });
    const out = (await ok("ai.exportAll")) as { count: number; filename: string; data: string };
    expect(out.count).toBe(2);
    expect(out.filename).toMatch(/^foli-conversations-\d{4}-\d\d-\d\d\.zip$/);
    const { unzipSync } = await import("fflate");
    expect(Object.keys(unzipSync(Uint8Array.from(atob(out.data), (c) => c.charCodeAt(0))))).toEqual(["Personal/Kyoto.md", "Personal/Kyoto (2).md"]);
    r.client.answer("aiChat:exportAll", { page: [], isDone: true, continueCursor: "" });
    expect(await ok("ai.exportAll")).toMatchObject({ count: 0, data: null });
  });
});
