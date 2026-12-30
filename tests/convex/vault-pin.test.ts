// Opening the Vault with the passcode alone (docs/VAULT_PLAN.md §13): the server gives the sealed key out only for the
// right proof, counts the wrong ones itself, ends this way in after too many, and keeps nothing a copy of the database
// alone could be used to guess with.
import { describe, expect, test } from "vitest";
import { api } from "../../convex/_generated/api";
import { MAX_PIN_FAILURES } from "../../convex/vaultKeys";
import { enableFlag, e2eeLib, e2eePerson, join, PERSONAL, setup, teamWorkspace, wire, type E2eePerson, type T } from "./helpers";

const KDF = { m: 65536, t: 3, p: 1 };
const bytes = (b: ArrayBuffer) => new Uint8Array(b);

async function codeOf(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
    return undefined;
  } catch (e) {
    return (e as { data?: { code?: string } }).data?.code ?? String(e);
  }
}

/** The passcode and PIN layers a device makes for these keys. */
async function layers(p: E2eePerson, vaultId: string, passcode: string, vks: Map<number, Uint8Array>) {
  const e2ee = await e2eeLib();
  const salt = e2ee.randomBytes(16);
  const pinSalt = e2ee.randomBytes(16);
  const passcodeKey = await e2ee.vaultPasscodeKey(passcode, { name: "argon2id", ...KDF, salt });
  const { key, proof } = await e2ee.vaultPinKeys(passcode, { name: "argon2id", ...KDF, salt: pinSalt });
  const grants = [];
  const pinGrants = [];
  for (const [version, vk] of vks) {
    const g = { vaultId, keyVersion: version, profileId: p.profileId };
    const inner = await e2ee.sealVaultKeyTo(vk, p.account.x25519.publicKey, g);
    grants.push({ version, epoch: p.epoch, wrapped: wire(await e2ee.wrapWithPasscode(inner, passcodeKey, g)), salt: wire(salt), kdf: KDF, digits: passcode.length });
    pinGrants.push({ version, wrapped: wire(await e2ee.wrapWithPin(vk, key, g)) });
  }
  return { grants, pin: { salt: wire(pinSalt), kdf: KDF, proof: wire(proof), grants: pinGrants } };
}

async function setUp(p: E2eePerson, vaultId: string, passcode: string, withPin = true) {
  const e2ee = await e2eeLib();
  const vk = e2ee.newVaultKey();
  const { grants, pin } = await layers(p, vaultId, passcode, new Map([[1, vk]]));
  const g = { vaultId, keyVersion: 1, profileId: p.profileId };
  const recoveryKey = await e2ee.vaultRecoveryKey(e2ee.newRecoveryKey().bytes);
  await p.as.mutation(api.vaultKeys.setUp, {
    vaultId,
    check: wire((await e2ee.deriveVaultKeys(vk)).check),
    passcode: grants[0]!,
    recovery: { version: 1, epoch: p.epoch, wrapped: wire(await e2ee.wrapWithRecovery(await e2ee.sealVaultKeyTo(vk, p.account.x25519.publicKey, g), recoveryKey, g)) },
    ...(withPin ? { pin } : {}),
  });
  return { vk, pin };
}

/** What a device without the account key does. */
async function openAlone(p: E2eePerson, vaultId: string, passcode: string) {
  const e2ee = await e2eeLib();
  const start = await p.as.query(api.vaultKeys.pin, { vaultId });
  if (!start) return "off";
  const { key, proof } = await e2ee.vaultPinKeys(passcode, { name: "argon2id", ...start.kdf, salt: bytes(start.salt) });
  const r = await p.as.mutation(api.vaultKeys.pinUnlock, { vaultId, proof: wire(proof) });
  if (r.status !== "ok") return r.status;
  const g = r.grants.find((x) => x.version === r.keyVersion)!;
  return await e2ee.openPinGrant(bytes(g.wrapped), key, { vaultId, keyVersion: g.version, profileId: p.profileId }, bytes(g.check));
}

const wrongProof = async () => wire((await e2eeLib()).randomBytes(32));
const rowsOf = (t: T, layer: string) => t.run(async (ctx) => (await ctx.db.query("vaultGrants").collect()).filter((g) => g.layer === layer));
/** Ends a lockout, as if its time had passed. */
const passLockout = (t: T) =>
  t.run(async (ctx) => {
    for (const row of await ctx.db.query("vaultThrottles").collect()) await ctx.db.patch(row._id, { lockedUntil: 1 });
  });

describe("Opening the Vault with the passcode alone", { timeout: 120_000 }, () => {
  test("the right passcode opens it with no account key; a wrong one gets nothing", async () => {
    const t = setup();
    await enableFlag(t, "vault");
    const e2ee = await e2eeLib();
    const a = await e2eePerson(t, "pin-a@example.com");
    const { id } = await a.as.mutation(api.vault.create, { scope: PERSONAL });
    const { vk } = await setUp(a, id, "246810");
    expect(await a.as.query(api.vault.get, { scope: PERSONAL })).toMatchObject({ passcodeOnly: true, passcodeDigits: 6 });
    expect(e2ee.constantTimeEqual((await openAlone(a, id, "246810")) as Uint8Array, vk)).toBe(true);
    expect(await openAlone(a, id, "246811")).toBe("wrong");
    // The answer to a wrong proof has no keys in it.
    expect(await a.as.mutation(api.vaultKeys.pinUnlock, { vaultId: id, proof: await wrongProof() })).toEqual({ status: "wrong" });
    // Nor does what a device asks for first, or the ordinary unlock.
    expect(Object.keys((await a.as.query(api.vaultKeys.pin, { vaultId: id }))!).sort()).toEqual(["kdf", "salt"]);
    const ordinary = await a.as.mutation(api.vaultKeys.unlock, { vaultId: id, way: "passcode" });
    expect(ordinary).toMatchObject({ pinReady: true });
    expect((ordinary as { grants: unknown[] }).grants).toHaveLength(1);
  });

  test("the database holds neither the proof nor the sealed key as the device sent them", async () => {
    const t = setup();
    await enableFlag(t, "vault");
    const e2ee = await e2eeLib();
    const a = await e2eePerson(t, "pin-db@example.com");
    const { id } = await a.as.mutation(api.vault.create, { scope: PERSONAL });
    const { pin } = await setUp(a, id, "246810");
    const [row] = await rowsOf(t, "pin");
    const { key } = await e2ee.vaultPinKeys("246810", { name: "argon2id", ...KDF, salt: bytes(row!.passcodeSalt!) });
    // Even with the right passcode, the stored row doesn't open: it's sealed again with the server's own key.
    await expect(e2ee.openPinGrant(bytes(row!.wrapped), key, { vaultId: id, keyVersion: 1, profileId: a.profileId }, new Uint8Array(16))).rejects.toThrow();
    const hex = Buffer.from(pin.proof).toString("hex");
    expect(row!.pinProof).toMatch(/^[0-9a-f]{32}$/);
    expect(hex).not.toContain(row!.pinProof!);
  });

  test("wrong passcodes lock the person out, and after enough of them this way in ends until a trusted device adds it again", async () => {
    const t = setup();
    await enableFlag(t, "vault");
    const a = await e2eePerson(t, "pin-lock@example.com");
    const { id } = await a.as.mutation(api.vault.create, { scope: PERSONAL });
    const { vk, pin } = await setUp(a, id, "246810");
    for (let i = 1; i <= MAX_PIN_FAILURES; i++) {
      const r = await a.as.mutation(api.vaultKeys.pinUnlock, { vaultId: id, proof: await wrongProof() });
      expect(r.status).toBe(i % 5 === 0 ? "locked" : "wrong");
      if (i % 5 === 0) {
        // Locked: even the right passcode waits.
        expect(await a.as.mutation(api.vaultKeys.pinUnlock, { vaultId: id, proof: pin.proof })).toMatchObject({ status: "locked" });
        await passLockout(t);
      }
    }
    expect(await rowsOf(t, "pin")).toHaveLength(0);
    expect(await openAlone(a, id, "246810")).toBe("off");
    expect(await a.as.query(api.vault.get, { scope: PERSONAL })).toMatchObject({ passcodeOnly: false, hasAccessKey: true });
    // The device that has the account key puts it back.
    await a.as.mutation(api.vaultKeys.setPin, { vaultId: id, digits: 6, pin: (await layers(a, id, "246810", new Map([[1, vk]]))).pin });
    expect(await openAlone(a, id, "246810")).toBeInstanceOf(Uint8Array);
  });

  test("unlocking on a trusted device doesn't give someone guessing on another device more tries", async () => {
    const t = setup();
    await enableFlag(t, "vault");
    const a = await e2eePerson(t, "pin-count@example.com");
    const { id } = await a.as.mutation(api.vault.create, { scope: PERSONAL });
    await setUp(a, id, "246810");
    for (let i = 0; i < 4; i++) await a.as.mutation(api.vaultKeys.pinUnlock, { vaultId: id, proof: await wrongProof() });
    await a.as.mutation(api.vaultKeys.unlockResult, { vaultId: id, ok: true, way: "passcode", digits: 6 });
    expect(await a.as.mutation(api.vaultKeys.pinUnlock, { vaultId: id, proof: await wrongProof() })).toMatchObject({ status: "locked" });
  });

  test("a new passcode ends the old one everywhere at once", async () => {
    const t = setup();
    await enableFlag(t, "vault");
    const a = await e2eePerson(t, "pin-change@example.com");
    const { id } = await a.as.mutation(api.vault.create, { scope: PERSONAL });
    const { vk } = await setUp(a, id, "246810");
    const next = await layers(a, id, "13571357", new Map([[1, vk]]));
    await a.as.mutation(api.vaultKeys.setPasscode, { vaultId: id, grants: next.grants, reason: "changed", pin: next.pin });
    expect(await openAlone(a, id, "246810")).toBe("wrong");
    expect(await openAlone(a, id, "13571357")).toBeInstanceOf(Uint8Array);
    expect(await a.as.query(api.vault.get, { scope: PERSONAL })).toMatchObject({ passcodeDigits: 8 });
    // From an app that doesn't send the new layer, the old passcode's still goes.
    await a.as.mutation(api.vaultKeys.setPasscode, { vaultId: id, grants: next.grants, reason: "changed" });
    expect(await openAlone(a, id, "13571357")).toBe("off");
  });

  test("nobody else can ask for it, and a Vault from before has it off", async () => {
    const t = setup();
    await enableFlag(t, "vault");
    const a = await e2eePerson(t, "pin-own@example.com");
    const b = await e2eePerson(t, "pin-other@example.com");
    const { id } = await a.as.mutation(api.vault.create, { scope: PERSONAL });
    const { pin } = await setUp(a, id, "246810", false);
    expect(await a.as.query(api.vault.get, { scope: PERSONAL })).toMatchObject({ passcodeOnly: false });
    expect(await a.as.mutation(api.vaultKeys.pinUnlock, { vaultId: id, proof: pin.proof })).toEqual({ status: "off" });
    expect(await codeOf(b.as.query(api.vaultKeys.pin, { vaultId: id }))).toBe("not_found");
    expect(await codeOf(b.as.mutation(api.vaultKeys.pinUnlock, { vaultId: id, proof: pin.proof }))).toBe("not_found");
    expect(await codeOf(b.as.mutation(api.vaultKeys.setPin, { vaultId: id, digits: 6, pin }))).toBe("not_found");
    // A weaker key function, or a layer that misses a version, isn't taken.
    expect(await codeOf(a.as.mutation(api.vaultKeys.setPin, { vaultId: id, digits: 6, pin: { ...pin, kdf: { m: 1024, t: 1, p: 1 } } }))).toBe("invalid_argument");
    expect(await codeOf(a.as.mutation(api.vaultKeys.setPin, { vaultId: id, digits: 6, pin: { ...pin, grants: [] } }))).toBe("invalid_argument");
  });

  test("a team Vault: removing someone, and a new key version, end their way in with the passcode alone", async () => {
    const t = setup();
    await enableFlag(t, "vault");
    const e2ee = await e2eeLib();
    const owner = await e2eePerson(t, "pin-owner@example.com");
    const member = await e2eePerson(t, "pin-member@example.com");
    const { workspaceId, scope } = await teamWorkspace(owner);
    await join(t, owner, member, "pin-member@example.com", workspaceId, "editor");
    const { id } = await owner.as.mutation(api.vault.create, { scope });
    const { vk } = await setUp(owner, id, "246810");
    await owner.as.mutation(api.vaultPeople.add, { vaultId: id, profileId: member.profileId, role: "member" });
    const g = { vaultId: id, keyVersion: 1, profileId: member.profileId };
    await owner.as.mutation(api.vaultKeys.grant, { vaultId: id, profileId: member.profileId, grants: [{ version: 1, epoch: member.epoch, wrapped: wire(await e2ee.sealVaultKeyTo(vk, member.account.x25519.publicKey, g)) }] });
    const theirs = await layers(member, id, "111222", new Map([[1, vk]]));
    await member.as.mutation(api.vaultKeys.setPasscode, { vaultId: id, grants: theirs.grants, reason: "first", pin: theirs.pin });
    expect(await openAlone(member, id, "111222")).toBeInstanceOf(Uint8Array);
    await owner.as.mutation(api.vaultPeople.remove, { vaultId: id, profileId: member.profileId });
    expect((await rowsOf(t, "pin")).map((r) => r.profileId as string)).toEqual([owner.profileId]);
    // The new key version: the owner's passcode alone waits until their device has taken it up.
    const vk2 = e2ee.newVaultKey();
    await owner.as.mutation(api.vaultPeople.rotate, { vaultId: id, version: 2, check: wire((await e2ee.deriveVaultKeys(vk2)).check), grants: [{ profileId: owner.profileId, epoch: owner.epoch, wrapped: wire(await e2ee.sealVaultKeyTo(vk2, owner.account.x25519.publicKey, { vaultId: id, keyVersion: 2, profileId: owner.profileId })) }] });
    expect(await openAlone(owner, id, "246810")).toBe("off");
    const both = await layers(owner, id, "246810", new Map([[1, vk], [2, vk2]]));
    await owner.as.mutation(api.vaultKeys.setPasscode, { vaultId: id, grants: both.grants, reason: "rotation", pin: both.pin });
    expect(e2ee.constantTimeEqual((await openAlone(owner, id, "246810")) as Uint8Array, vk2)).toBe(true);
  });
});
