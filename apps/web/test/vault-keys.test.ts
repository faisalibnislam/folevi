// The Vault on a device (lib/vault/keys.ts) with real cryptography against a small fake of convex/vaultKeys.ts:
// set up, lock, unlock by passcode or recovery key, a wrong passcode, a reset, auto-lock after idle.
import { afterEach, describe, expect, test, vi } from "vitest";
import { getFunctionName, type FunctionReference } from "convex/server";
import { deriveAccountKeys, randomBytes } from "@folevi/local-store/e2ee";
import { passcodeOnlyActor, resetVaultSessionsForTests, vaultSessions, type VaultClient } from "@/lib/vault/keys";

type Grant = { version: number; epoch: number; wrapped: ArrayBuffer; salt?: ArrayBuffer; kdf?: { m: number; t: number; p: number }; digits?: number };
type Pin = { salt: ArrayBuffer; kdf: { m: number; t: number; p: number }; proof: ArrayBuffer; grants: { version: number; wrapped: ArrayBuffer }[] };
const same = (a: ArrayBuffer, b: ArrayBuffer) => Buffer.from(a).equals(Buffer.from(b));

/** Just enough of the server: the grants, the check value, wrong-passcode reports and the log's events. */
function fakeServer() {
  const s = { check: null as ArrayBuffer | null, passcode: [] as Grant[], recovery: [] as Grant[], custodian: [] as Grant[], pin: null as Pin | null, log: [] as string[] };
  const client: VaultClient = {
    async query(ref: FunctionReference<"query">) {
      if (getFunctionName(ref) !== "vaultKeys:pin") throw new Error("no other queries in this test");
      return s.pin ? { salt: s.pin.salt, kdf: s.pin.kdf } : null;
    },
    async mutation(ref: FunctionReference<"mutation">, args: Record<string, unknown>) {
      const name = getFunctionName(ref);
      const a = args as { check?: ArrayBuffer; passcode?: Grant; recovery?: Grant; way?: string; ok?: boolean; grants?: Grant[]; reason?: string; how?: string; pin?: Pin; proof?: ArrayBuffer; digits?: number };
      switch (name) {
        case "vaultKeys:setUp":
          s.check = a.check!;
          s.passcode = [{ ...a.passcode! }];
          s.recovery = [a.recovery!];
          s.pin = a.pin ?? null;
          s.log.push("setUp");
          return null;
        case "vaultKeys:unlock":
          s.log.push(`unlock:${a.way}`);
          return {
            locked: false,
            keyVersion: 1,
            keys: [{ version: 1, check: s.check }],
            grants: (a.way === "passcode" ? s.passcode : s.recovery).map((g) => ({ version: g.version, epoch: g.epoch, wrapped: g.wrapped, salt: g.salt ?? null, kdf: g.kdf ?? null })),
            fromCustodian: s.custodian,
            autoLockMinutes: 5,
            role: "owner",
            pinReady: s.pin !== null,
          };
        case "vaultKeys:pinUnlock":
          s.log.push("pinUnlock");
          if (!s.pin) return { status: "off" };
          if (!same(a.proof!, s.pin.proof)) return { status: "wrong" };
          return { status: "ok", keyVersion: 1, grants: s.pin.grants.map((g) => ({ ...g, check: s.check })), autoLockMinutes: 5, role: "owner" };
        case "vaultKeys:setPin":
          s.pin = a.pin!;
          s.log.push(`setPin:${a.digits}`);
          return null;
        case "vaultKeys:unlockResult":
          s.log.push(`result:${a.ok ? "ok" : "wrong"}`);
          return { lockedUntil: null };
        case "vaultKeys:setPasscode":
          s.passcode = a.grants!.map((g) => ({ ...g }));
          s.pin = a.pin ?? null;
          s.log.push(`setPasscode:${a.reason}`);
          return null;
        case "vaultKeys:lock":
          s.log.push(`lock:${a.how}`);
          return null;
        default:
          throw new Error(`unexpected ${name}`);
      }
    },
  } as unknown as VaultClient;
  return { s, client };
}

afterEach(() => {
  resetVaultSessionsForTests();
  vi.useRealTimers();
});

describe("the Vault on this device", { timeout: 60_000 }, () => {
  test("set up, lock, unlock with the passcode, a wrong one, the recovery key, then a reset with it", async () => {
    const { s, client } = fakeServer();
    const account = await deriveAccountKeys(randomBytes(32));
    const v = vaultSessions();
    v.bind(client, { profileId: "p1", epoch: 1, account: account.x25519, deviceId: "dev-1" });

    await expect(v.setUp("vault-1", "12345")).rejects.toThrow(/6, 8 or 12 digits/);
    await expect(v.setUp("vault-1", "1234567")).rejects.toThrow(/6, 8 or 12 digits/);
    await expect(v.setUp("vault-1", "a good passcode")).rejects.toThrow(/numbers only/);
    const { recoveryText } = await v.setUp("vault-1", "246810");
    expect(recoveryText.length).toBeGreaterThan(20);
    expect(v.isOpen("vault-1")).toBe(true);
    const check = v.keys("vault-1").check;

    await v.lock("vault-1", "manual");
    expect(v.isOpen("vault-1")).toBe(false);
    expect(() => v.keys("vault-1")).toThrow(/locked/);

    expect(await v.unlock("vault-1", { passcode: "000000" })).toEqual({ status: "wrong" });
    expect(v.isOpen("vault-1")).toBe(false);
    expect(await v.unlock("vault-1", { passcode: "246810" })).toEqual({ status: "ok" });
    expect(Array.from(v.keys("vault-1").check)).toEqual(Array.from(check));
    await v.lock("vault-1", "manual");

    expect(await v.unlock("vault-1", { recoveryText: "not a recovery key" })).toEqual({ status: "wrong" });
    expect(await v.unlock("vault-1", { recoveryText })).toEqual({ status: "ok" });
    await v.lock("vault-1", "manual");

    // Forgot the passcode: the recovery key proves it, a new passcode replaces the old one.
    expect(await v.changePasscode("vault-1", { recoveryText }, "135791357913")).toEqual({ status: "ok" });
    await v.lock("vault-1", "manual");
    expect(await v.unlock("vault-1", { passcode: "246810" })).toEqual({ status: "wrong" });
    expect(await v.unlock("vault-1", { passcode: "135791357913" })).toEqual({ status: "ok" });

    expect(s.log).toEqual([
      "setUp",
      "lock:manual",
      "unlock:passcode",
      "result:wrong",
      "unlock:passcode",
      "result:ok",
      "lock:manual",
      "unlock:recovery",
      "result:ok",
      "lock:manual",
      "unlock:recovery",
      "setPasscode:reset",
      "unlock:passcode",
      "result:ok",
      "lock:manual",
      "unlock:passcode",
      "result:wrong",
      "unlock:passcode",
      "result:ok",
    ]);
  });

  test("a device without the account's keys opens it with the passcode alone, and nothing else", async () => {
    const { s, client } = fakeServer();
    const account = await deriveAccountKeys(randomBytes(32));
    const v = vaultSessions();
    v.bind(client, { profileId: "p1", epoch: 1, account: account.x25519, deviceId: "dev-1" });
    const { recoveryText } = await v.setUp("vault-3", "246810");
    expect(s.passcode[0]!.digits).toBe(6);
    const check = Array.from(v.keys("vault-3").check);
    await v.lock("vault-3", "manual");

    // Another device: signed in as the same person, none of the account's keys.
    resetVaultSessionsForTests();
    const other = vaultSessions();
    other.bind(client, passcodeOnlyActor("p1"));
    s.log.length = 0;
    expect(await other.unlock("vault-3", { passcode: "000000" })).toEqual({ status: "wrong" });
    expect(other.isOpen("vault-3")).toBe(false);
    expect(await other.unlock("vault-3", { passcode: "246810" })).toEqual({ status: "ok" });
    expect(Array.from(other.keys("vault-3").check)).toEqual(check);
    // It never asked for the grants sealed to the account key.
    expect(s.log).toEqual(["pinUnlock", "pinUnlock"]);
    // What's sealed to the account key needs it, and changes nothing without it.
    expect(await other.changePasscode("vault-3", { passcode: "246810" }, "111222")).toEqual({ status: "needsKeys" });
    expect(await other.unlock("vault-3", { recoveryText })).toEqual({ status: "needsKeys" });
    await expect(other.newRecoveryKey("vault-3")).rejects.toMatchObject({ data: { code: "e2ee_locked_session" } });
    expect(s.log).toEqual(["pinUnlock", "pinUnlock"]);
  });

  test("a Vault from before: the next unlock with the account's keys adds the passcode-only way in; a new passcode replaces it", async () => {
    const { s, client } = fakeServer();
    const account = await deriveAccountKeys(randomBytes(32));
    const mine = { profileId: "p1", epoch: 1, account: account.x25519, deviceId: "dev-1" };
    const v = vaultSessions();
    v.bind(client, mine);
    await v.setUp("vault-4", "246810");
    s.pin = null;
    await v.lock("vault-4", "manual");
    v.bind(client, passcodeOnlyActor("p1"));
    expect(await v.unlock("vault-4", { passcode: "246810" })).toEqual({ status: "needsKeys" });
    v.bind(client, mine);
    expect(await v.unlock("vault-4", { passcode: "246810" })).toEqual({ status: "ok" });
    await vi.waitFor(() => expect(s.log.at(-1)).toBe("setPin:6"), 20_000);
    expect(await v.changePasscode("vault-4", { passcode: "246810" }, "13571357")).toEqual({ status: "ok" });
    await v.lock("vault-4", "manual");
    v.bind(client, passcodeOnlyActor("p1"));
    expect(await v.unlock("vault-4", { passcode: "246810" })).toEqual({ status: "wrong" });
    expect(await v.unlock("vault-4", { passcode: "13571357" })).toEqual({ status: "ok" });
  });

  test("auto-lock: idle past the Vault's limit locks it and reports it as idle", async () => {
    const { s, client } = fakeServer();
    const account = await deriveAccountKeys(randomBytes(32));
    const v = vaultSessions();
    v.bind(client, { profileId: "p1", epoch: 1, account: account.x25519 });
    await v.setUp("vault-2", "246810");
    vi.useFakeTimers();
    vi.advanceTimersByTime(4 * 60_000);
    expect(v.isOpen("vault-2")).toBe(true);
    // Using the Vault keeps it open.
    v.touch("vault-2");
    vi.advanceTimersByTime(4 * 60_000);
    expect(v.isOpen("vault-2")).toBe(true);
    vi.advanceTimersByTime(2 * 60_000);
    expect(v.isOpen("vault-2")).toBe(false);
    await vi.runOnlyPendingTimersAsync();
    expect(s.log.at(-1)).toBe("lock:idle");
  });
});
