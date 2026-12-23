// Revision 41 through the bridge host: encryption settings for the native apps. The keys are a fake session (the real
// one has its own tests in test/e2ee); what's checked here is what each command asks for, and what it refuses first.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BridgeHost } from "@/lib/engine/host";
import type { E2eeSettingsValue, Reply } from "@/lib/engine/protocol";
import { Posts, rig, type Rig } from "./fakes";

const keys = vi.hoisted(() => {
  const calls: unknown[][] = [];
  const session = {
    now: "unlocked" as string,
    methods: [] as { publicId: string; kind: string; label: string; createdAt: number }[],
    opened: null as string | null,
    state: () => session.now,
    subscribe: () => () => undefined,
    deviceId: () => "dev_1",
    unlockWithPassphrase: async (p: string) => (p === "the right passphrase" ? ((session.opened = "wrap_pp"), "ok") : "wrong"),
    unlockWithRecoveryKey: async () => "bad_format",
    recheckedWrapId: () => session.opened,
  };
  const setup = {
    createAccount: async () => void calls.push(["createAccount"]),
    setUpSpace: async (s: unknown) => void calls.push(["setUpSpace", s]),
    addRecoveryKey: async () => ({ text: "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH-JJJJ", confirm: async (g: string[]) => g[0] === "CCCC" && g[1] === "GGGG" }),
    addPassphrase: async (p: string) => void calls.push(["addPassphrase", p]),
    removeMethod: async (id: string) => void calls.push(["removeMethod", id]),
    rotateAccount: async (o: unknown): Promise<{ recoveryKey: string | null }> => (calls.push(["rotateAccount", o]), { recoveryKey: "NEW" }),
  };
  return { calls, session, setup };
});
vi.mock("@/lib/e2ee/keys/session", () => ({ getKeySession: () => keys.session }));
vi.mock("@/lib/e2ee/keys", () => ({ setup: keys.setup }));

const PLACE = "acct:user_1";
const OFF = { foliAi: "off", backgroundAi: false, searchEverywhere: false, apps: false, emailToNote: false, webClipper: false, notificationPreviews: false };
const TWO = [
  { publicId: "w1", kind: "recoveryKey", label: "Recovery key", createdAt: 1 },
  { publicId: "w2", kind: "passphrase", label: "Encryption passphrase", createdAt: 2 },
];
let host: BridgeHost;
let r: Rig;
const send = async (kind: string, name: string, args: Record<string, unknown>) => JSON.parse(await host.handle(JSON.stringify({ v: 1, id: "1", kind, place: PLACE, name, args }))) as Reply;
const ok = async (name: string, args: Record<string, unknown> = {}, kind = "command") => {
  const reply = await send(kind, name, args);
  if (!reply.ok) throw new Error(`${reply.error.code}: ${reply.error.message}`);
  return reply.value;
};
const code = async (name: string, args: Record<string, unknown> = {}) => {
  const reply = await send("command", name, args);
  return reply.ok ? null : reply.error.code;
};
const space = (over: Record<string, unknown> = {}) => r.client.answer("e2ee/spaces:get", { setUp: false, level: "standard", state: "off", switches: OFF, lockedCount: 0, keyHolders: 0, active: false, ...over });

beforeEach(() => {
  keys.calls.length = 0;
  Object.assign(keys.session, { now: "unlocked", methods: TWO, opened: null });
  host = new BridgeHost({ post: new Posts().post, schedule: () => undefined, marker: { platform: "macos", protocol: 1, place: PLACE }, queryTimeoutMs: 50 });
  r = rig(PLACE);
  host.attach(r.deps());
  space();
  r.client.answer("e2ee/devices:list", []);
  r.client.answer("e2ee/migrate:progress", []);
});
afterEach(() => host.dispose());

describe("e2ee.members", () => {
  it("lists members waiting for the key once, and not people given one page", async () => {
    space({ setUp: true, level: "full" });
    r.client.answer("e2ee/spaces:keyHolders", { holders: [], pending: [{ profileId: "p2", reason: "member" }, { profileId: "p2", reason: "rotation" }, { profileId: "p3", reason: "page" }] });
    expect(await ok("e2ee.members", {}, "query")).toEqual({ encrypted: true, waiting: ["p2"], rotating: null });
  });

  it("has nothing for a Standard space", async () => {
    r.client.answer("e2ee/spaces:keyHolders", { holders: [], pending: [{ profileId: "p2", reason: "member" }] });
    expect(await ok("e2ee.members", {}, "query")).toEqual({ encrypted: false, waiting: [], rotating: null });
  });

  it("a member's code is 12 digits, and none without keys", async () => {
    r.client.answer("e2ee/keys:accountKeysOf", [{ profileId: "p2", ed25519Pub: new Uint8Array(32).fill(7).buffer }]);
    expect(await ok("e2ee.member.code", { profileId: "p2" })).toEqual({ code: expect.stringMatching(/^\d{12}$/) });
    r.client.answer("e2ee/keys:accountKeysOf", []);
    expect(await ok("e2ee.member.code", { profileId: "p2" })).toEqual({ code: null });
  });
});

describe("e2ee.settings", () => {
  it("shows the level, the ways to unlock, the devices with a key and what's running", async () => {
    space({ setUp: true, level: "selected", lockedCount: 2, keyHolders: 1 });
    r.client.answer("e2ee/devices:list", [
      { deviceId: "dev_1", kind: "app", label: "This Mac", status: "trusted", hasWrap: true, lastSeenAt: 5 },
      { deviceId: "dev_2", kind: "session", label: "Library PC", status: "trusted", hasWrap: true, lastSeenAt: 4 },
      { deviceId: "dev_3", kind: "app", label: "Old phone", status: "revoked", hasWrap: false, lastSeenAt: 3 },
    ]);
    r.client.answer("e2ee/migrate:progress", [{ id: "j1", direction: "seal", scopeOf: "space", rootId: null, phase: "documents", total: 10, done: 4, failed: 0, finishedAt: null, running: false }]);
    const v = (await ok("e2ee.settings", { space: "personal" }, "query")) as { value: E2eeSettingsValue } & E2eeSettingsValue;
    const s = v.value ?? v;
    expect(s).toMatchObject({ state: "unlocked", level: "selected", canManage: true, lockedCount: 2, kinds: ["recoveryKey", "passphrase"] });
    expect(s.devices).toEqual([
      { id: "dev_1", label: "This Mac", kind: "app", canUnlock: true, lastSeenAt: 5, current: true },
      { id: "dev_2", label: "Library PC", kind: "session", canUnlock: false, lastSeenAt: 4, current: false },
    ]);
    expect(s.progress).toMatchObject({ fraction: 0.4, paused: true, failed: 0 });
  });

  it("keeps nothing on the device", async () => {
    await ok("e2ee.settings", {}, "query");
    expect(r.kept.writes.filter((w) => w.name.startsWith("e2ee/"))).toEqual([]);
  });
});

describe("e2ee.level.set", () => {
  it("makes the space's key once, then starts encrypting", async () => {
    await ok("e2ee.level.set", { space: "personal", level: "selected" });
    expect(keys.calls).toEqual([["setUpSpace", { kind: "personal" }]]);
    expect(r.client.mutations).toEqual([{ name: "e2ee/spaces:enable", args: { scope: { kind: "personal" }, level: "selected", switches: { ...OFF, foliAi: "ask" } } }]);
  });

  it("refuses with fewer than two ways to unlock, or while locked", async () => {
    keys.session.methods = [TWO[0]!];
    expect(await code("e2ee.level.set", { level: "full" })).toBe("e2ee_recovery_required");
    Object.assign(keys.session, { methods: TWO, now: "locked" });
    expect(await code("e2ee.level.set", { level: "full" })).toBe("e2ee_locked");
    expect(r.client.mutations).toEqual([]);
    expect(keys.calls).toEqual([]);
  });

  it("lowers only with a recovery method typed again", async () => {
    space({ setUp: true, level: "full" });
    expect(await code("e2ee.level.set", { level: "standard" })).toBe("invalid_args");
    expect(await ok("e2ee.level.set", { level: "standard", method: "passphrase", secret: "not it" })).toMatchObject({ status: "wrong" });
    expect(await ok("e2ee.level.set", { level: "standard", method: "recovery", secret: "nope" })).toMatchObject({ status: "badFormat" });
    expect(r.client.mutations).toEqual([]);
    expect(await ok("e2ee.level.set", { level: "standard", method: "passphrase", secret: "the right passphrase" })).toEqual({ status: "ok", message: null });
    expect(r.client.mutations).toEqual([{ name: "e2ee/spaces:lower", args: { scope: { kind: "personal" }, level: "standard", recheckedWrapId: "wrap_pp" } }]);
  });
});

describe("ways to unlock", () => {
  it("counts a recovery key only once its groups come back", async () => {
    expect(await ok("e2ee.recoveryKey.create")).toEqual({ key: "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH-JJJJ" });
    expect(await code("e2ee.recoveryKey.confirm", { group3: "AAAA", group7: "GGGG" })).toBe("wrong_groups");
    expect(await ok("e2ee.recoveryKey.confirm", { group3: " cccc", group7: "gggg" })).toEqual({ ok: true });
    expect(await code("e2ee.recoveryKey.confirm", { group3: "CCCC", group7: "GGGG" })).toBe("not_found");
  });

  it("refuses a short or common passphrase", async () => {
    expect(await code("e2ee.passphrase.set", { passphrase: "short" })).toBe("e2ee_passphrase_short");
    expect(keys.calls).toEqual([]);
    await ok("e2ee.passphrase.set", { passphrase: "seven green kettles" });
    expect(keys.calls).toEqual([["addPassphrase", "seven green kettles"]]);
  });

  it("says why the last way can't go", async () => {
    vi.spyOn(keys.setup, "removeMethod").mockRejectedValueOnce(Object.assign(new Error("e2ee_last_method"), { data: { code: "e2ee_last_method" } }));
    const reply = await send("command", "e2ee.method.remove", { id: "w1" });
    expect(reply.ok).toBe(false);
    if (!reply.ok) expect(reply.error).toMatchObject({ code: "e2ee_last_method", message: expect.stringContaining("two") });
  });
});

describe("e2ee.device.remove", () => {
  it("removes a device, and changes the key when asked", async () => {
    expect(await ok("e2ee.device.remove", { id: "dev_2", changeKey: false })).toEqual({ key: null });
    expect(keys.calls).toEqual([]);
    expect(await ok("e2ee.device.remove", { id: "dev_3", changeKey: true, passphrase: "seven green kettles" })).toEqual({ key: "NEW" });
    expect(keys.calls).toEqual([["rotateAccount", { passphrase: "seven green kettles", passkeys: false }]]);
    expect(r.client.mutations.map((m) => m.args)).toEqual([{ deviceId: "dev_2" }, { deviceId: "dev_3" }]);
  });

  it("refuses this device and a bad passphrase before anything is removed, and says when only the key failed", async () => {
    expect(await code("e2ee.device.remove", { id: "dev_1", changeKey: false })).toBe("invalid_args");
    expect(await code("e2ee.device.remove", { id: "dev_2", changeKey: true, passphrase: "short" })).toBe("e2ee_passphrase_short");
    expect(r.client.mutations).toEqual([]);
    vi.spyOn(keys.setup, "rotateAccount").mockRejectedValueOnce(new Error("offline"));
    expect(await code("e2ee.device.remove", { id: "dev_2", changeKey: true })).toBe("e2ee_key_unchanged");
  });
});

it("a workspace's encryption is its owner's and admins'", async () => {
  const base = r.deps();
  host.attach(r.deps({ spaces: base.app.spaces.map((s) => (s.id === "ws1" ? { ...s, canManage: false } : s)) }));
  expect(await code("e2ee.level.set", { space: "ws1", level: "full" })).toBe("forbidden");
  expect(await code("e2ee.switches.set", { space: "ws1", switches: OFF })).toBe("forbidden");
  expect(r.client.mutations).toEqual([]);
});
