// Revision 41: Settings > Privacy and Devices for the native apps: a space's encryption level, the features that may
// read it, the account's ways to unlock and the devices that hold the key. The web's PrivacyPanel, SetupWizard,
// LowerLevelDialog and EncryptionDevices do the same through the same modules (lib/e2ee/keys, convex/e2ee).
// Passphrases and recovery keys pass through here to the person's own screen: never log or keep them.
import { api } from "@/lib/convex/api";
import { formatBytes } from "@/lib/format";
import { copy, e2eeErrorMessage } from "@/lib/e2ee/copy";
import { passphraseProblem } from "@/lib/e2ee/keys/passphrase";
import { getKeySession, type MethodSummary } from "@/lib/e2ee/keys/session";
import { rotationStore } from "@/lib/e2ee/features/grants";
import { progressOf, progressStore, type MigrationProgress, type ServerJobRow } from "@/lib/e2ee/migrate/progress";
import { spaceArg, type CommandDef } from "./commands";
import type { EngineDeps, EngineSpace } from "./context";
import { QuerySource, signalOf, type Signal } from "./live";
import type { CommandName, E2eeDeviceRow, E2eeLevel, E2eeLevelSetResult, E2eeMemberCodeResult, E2eeMembersValue, E2eeMethodKind, E2eeProgress, E2eeRecoveryKeyResult, E2eeSettingsValue, E2eeSwitches, OkResult, ViewName } from "./protocol";
import { bool, BridgeError, id, invalid, oneOf, only, optionalId, text } from "./validate";
import type { ValueViewDef } from "./views";

const LEVELS = ["standard", "selected", "full"] as const;
const RANK: Record<E2eeLevel, number> = { standard: 0, selected: 1, full: 2 };
/** The features off, as at Fully encrypted; "Encrypted, with the features you pick" starts with Foli AI asking. */
const NONE: E2eeSwitches = { foliAi: "off", backgroundAi: false, searchEverywhere: false, apps: false, emailToNote: false, webClipper: false, notificationPreviews: false };
const PICKED: E2eeSwitches = { ...NONE, foliAi: "ask" };
const SWITCHES = ["backgroundAi", "searchEverywhere", "apps", "emailToNote", "webClipper", "notificationPreviews"] as const;

interface SpaceData {
  level: E2eeLevel;
  switches: E2eeSwitches;
  lockedCount: number;
  keyHolders: number;
}
interface DeviceData {
  deviceId: string;
  kind: string;
  label: string;
  status: string;
  hasWrap: boolean;
  lastSeenAt: number;
}

/** Personal is its owner's; a workspace's encryption is its owner's and admins'. */
const manages = (s: EngineSpace) => s.kind === "personal" || s.canManage;

/** Kinds that count toward the two needed (docs/E2EE_DESIGN.md §4.7.5): devices only once there are two. */
export function kindsOf(methods: readonly MethodSummary[]): E2eeMethodKind[] {
  const kinds = new Set<E2eeMethodKind>();
  for (const m of methods) if (m.kind !== "device") kinds.add(m.kind);
  if (methods.filter((m) => m.kind === "device").length >= 2) kinds.add("device");
  return [...kinds];
}

function progressValue(p: MigrationProgress | null): E2eeProgress | null {
  if (!p || p.phase === "done") return null;
  const m = copy.migration;
  const total = p.documents.total + p.history.total + p.files.total;
  const done = p.documents.done + p.history.done + p.files.done;
  const say = p.direction === "unseal" ? m.decrypting : p.direction === "reseal" ? m.rekeying : m.encrypting;
  return {
    line: say(p.documents.done, p.documents.total),
    details: [p.documents.done >= p.documents.total ? m.notesDone : m.notes(p.documents.done, p.documents.total), m.history(p.history.done, p.history.total), m.files(p.files.done, p.files.total, formatBytes(p.files.bytesLeft))].join(" "),
    fraction: total ? Math.min(1, done / total) : 1,
    paused: p.paused,
    failed: p.failed.length,
  };
}

/** The ways to unlock the session last read (its hooks read the same field: lib/e2ee/keys/useKeys.ts). */
const waysOf = (session: unknown): readonly MethodSummary[] => (session as { methods?: MethodSummary[] }).methods ?? [];

function thisDeviceId(): string | null {
  try {
    return getKeySession().deviceId();
  } catch {
    return null;
  }
}

const settings: ValueViewDef = {
  kind: "value",
  parse: (args) => {
    only(args, ["space"]);
    const space = optionalId(args, "space");
    return space === undefined ? {} : { space };
  },
  create: (ctx, args) => {
    const space = spaceArg(ctx.deps(), args);
    const account = ctx.deps().app.mode === "account";
    // Encryption's own answers stay in memory: nothing here is kept on the device.
    const client = ctx.deps().client;
    const row = account ? new QuerySource<SpaceData>(client, api.e2ee.spaces.get, { scope: space.scope }) : null;
    const devices = account ? new QuerySource<DeviceData[]>(client, api.e2ee.devices.list, {}) : null;
    const jobs = account ? new QuerySource<ServerJobRow[]>(client, api.e2ee.migrate.progress, { scope: space.scope }) : null;
    return {
      signals: [signalOf((cb) => getKeySession().subscribe(cb)), signalOf(progressStore.subscribe), ...([row, devices, jobs].filter(Boolean) as Signal[])],
      compute: () => {
        if (!row || !devices || !jobs) return { value: null, stale: false, error: { code: "unavailable", message: "Encryption is for Folevi accounts." } };
        const r = row.snapshot();
        if (!r.value) return { value: null, stale: r.stale, error: r.error };
        const session = getKeySession();
        const state = session.state();
        const here = state === "none" ? null : thisDeviceId();
        const methods = waysOf(session);
        const now = spaceArg(ctx.deps(), args);
        const value: E2eeSettingsValue = {
          state,
          level: r.value.level,
          switches: r.value.switches,
          canManage: manages(now),
          lockedCount: r.value.lockedCount,
          keyHolders: r.value.keyHolders,
          methods: methods.map((m) => ({ id: m.publicId, kind: m.kind, label: m.label, createdAt: m.createdAt })),
          kinds: kindsOf(methods),
          devices:
            state === "none"
              ? []
              : (devices.snapshot().value ?? []).filter((d) => d.status !== "revoked").map((d): E2eeDeviceRow => ({ id: d.deviceId, label: d.label, kind: d.kind, canUnlock: d.kind !== "session" && d.status === "trusted" && d.hasWrap, lastSeenAt: d.lastSeenAt, current: d.deviceId === here })),
          progress: progressValue(progressOf(jobs.snapshot().value, () => "")),
        };
        return { value, stale: r.stale, error: null };
      },
    };
  },
};

interface HoldersData {
  pending: { profileId: string; reason: string }[];
}

/** Who in an encrypted workspace still waits for its key (MembersSection.tsx, useWorkspaceKeys). */
const members: ValueViewDef = {
  kind: "value",
  parse: (args) => {
    only(args, ["space"]);
    const space = optionalId(args, "space");
    return space === undefined ? {} : { space };
  },
  create: (ctx, args) => {
    const space = spaceArg(ctx.deps(), args);
    const account = ctx.deps().app.mode === "account";
    const row = account ? new QuerySource<SpaceData>(ctx.deps().client, api.e2ee.spaces.get, { scope: space.scope }) : null;
    const holders = account ? new QuerySource<HoldersData>(ctx.deps().client, api.e2ee.spaces.keyHolders, { scope: space.scope }) : null;
    return {
      signals: [signalOf(rotationStore.subscribe), ...([row, holders].filter(Boolean) as Signal[])],
      compute: () => {
        if (!row || !holders) return { value: { encrypted: false, waiting: [], rotating: null } satisfies E2eeMembersValue, stale: false, error: null };
        const r = row.snapshot();
        const h = holders.snapshot();
        if (!r.value || !h.value) return { value: null, stale: r.stale || h.stale, error: r.error ?? h.error };
        const encrypted = r.value.level !== "standard";
        const turn = encrypted ? rotationStore.get(space.scope) : null;
        const value: E2eeMembersValue = {
          encrypted,
          // (Someone given a single page isn't a member waiting.)
          waiting: encrypted ? [...new Set(h.value.pending.filter((p) => p.reason !== "page").map((p) => p.profileId))] : [],
          rotating: turn ? copy.members.rotating(turn.done, turn.total) : null,
        };
        return { value, stale: r.stale || h.stale, error: null };
      },
    };
  },
};

export const E2EE_SETTINGS_VALUE_VIEWS = { "e2ee.settings": settings, "e2ee.members": members } satisfies Partial<Record<ViewName, ValueViewDef>>;

/** Encryption's refusals in its own words (lib/e2ee/copy.ts), with their codes. */
async function said<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    const message = e instanceof BridgeError ? null : e2eeErrorMessage(e);
    if (!message) throw e;
    throw new BridgeError((e as { data?: { code?: string }; code?: string }).data?.code ?? (e as { code?: string }).code ?? "e2ee_failed", message);
  }
}

function needAccount(deps: EngineDeps) {
  if (deps.app.mode !== "account") throw new BridgeError("unavailable", "Encryption is for Folevi accounts.");
}

function switchesArg(raw: unknown): E2eeSwitches {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid("switches must be an object.");
  const o = raw as Record<string, unknown>;
  only(o, ["foliAi", ...SWITCHES]);
  const out = { ...NONE, foliAi: oneOf(o, "foliAi", ["off", "ask", "auto"] as const) };
  for (const k of SWITCHES) out[k] = bool(o, k);
  return out;
}

function passphraseArg(args: Record<string, unknown>): string {
  const p = (text(args, "passphrase", { max: 1000 }) as string).normalize("NFC");
  const problem = passphraseProblem(p);
  if (problem) throw new BridgeError(`e2ee_passphrase_${problem}`, problem === "short" ? "Use at least 12 characters." : "That passphrase is too common.");
  return p;
}

/** Making and changing keys (lib/e2ee/keys/setup.ts), loaded when first used, as folder.lock does. */
const keySetup = async () => (await import("@/lib/e2ee/keys")).setup;

/** The recovery key shown and not confirmed yet: it counts only once two of its groups come back. */
let recovery: { text: string; confirm(groups: [string, string]): Promise<boolean> } | null = null;

export const E2EE_SETTINGS_COMMANDS = {
  "e2ee.keys.create": {
    async run(deps, args): Promise<OkResult> {
      only(args, []);
      needAccount(deps);
      if (getKeySession().state() === "none") await said(async () => (await keySetup()).createAccount());
      return { ok: true };
    },
  },

  "e2ee.level.set": {
    async run(deps, args): Promise<E2eeLevelSetResult> {
      only(args, ["space", "level", "method", "secret"]);
      needAccount(deps);
      const space = spaceArg(deps, args);
      const level = oneOf(args, "level", LEVELS);
      if (!manages(space)) throw new BridgeError("forbidden", copy.privacy.workspaceReadOnly);
      const now = (await deps.client.query(api.e2ee.spaces.get, { scope: space.scope })) as SpaceData & { setUp: boolean };
      const ok: E2eeLevelSetResult = { status: "ok", message: null };
      if (now.level === level) return ok;
      const session = getKeySession();
      if (RANK[level] > RANK[now.level]) {
        if (session.state() !== "unlocked") throw new BridgeError("e2ee_locked", "Unlock encryption on this device first.");
        if (kindsOf(waysOf(session)).length < 2) throw new BridgeError("e2ee_recovery_required", "Add at least two ways to unlock first.");
        await said(async () => {
          if (!now.setUp) await (await keySetup()).setUpSpace(space.scope);
          await deps.client.mutation(api.e2ee.spaces.enable, { scope: space.scope, level, switches: level === "full" ? NONE : PICKED });
        });
        return ok;
      }
      // A lower level makes notes readable again: a recovery method, typed again, proves who's asking.
      const u = copy.unlock;
      const method = oneOf(args, "method", ["passphrase", "recovery"] as const);
      const secret = text(args, "secret", { max: 1000 }) as string;
      const r = method === "passphrase" ? await session.unlockWithPassphrase(secret.normalize("NFC")) : await session.unlockWithRecoveryKey(secret);
      if (r === "rate_limited") return { status: "rateLimited", message: u.rateLimited };
      if (r === "bad_format") return { status: "badFormat", message: u.badFormat };
      const recheckedWrapId = (session as { recheckedWrapId?: () => string | null }).recheckedWrapId?.() ?? null;
      if (r !== "ok" || !recheckedWrapId) return { status: "wrong", message: method === "passphrase" ? u.wrongPassphrase : u.wrongRecovery };
      await said(() => deps.client.mutation(api.e2ee.spaces.lower, { scope: space.scope, level, recheckedWrapId }));
      return ok;
    },
  },

  "e2ee.switches.set": {
    async run(deps, args): Promise<OkResult> {
      only(args, ["space", "switches"]);
      needAccount(deps);
      const space = spaceArg(deps, args);
      const switches = switchesArg(args.switches);
      if (!manages(space)) throw new BridgeError("forbidden", copy.privacy.workspaceReadOnly);
      await said(() => deps.client.mutation(api.e2ee.spaces.setSwitches, { scope: space.scope, switches: { ...switches } }));
      return { ok: true };
    },
  },

  "e2ee.recoveryKey.create": {
    async run(deps, args): Promise<E2eeRecoveryKeyResult> {
      only(args, []);
      needAccount(deps);
      recovery = await said(async () => (await keySetup()).addRecoveryKey());
      return { key: recovery.text };
    },
  },

  "e2ee.recoveryKey.confirm": {
    async run(_deps, args): Promise<OkResult> {
      only(args, ["group3", "group7"]);
      const groups: [string, string] = [(text(args, "group3", { max: 20 }) as string).trim().toUpperCase(), (text(args, "group7", { max: 20 }) as string).trim().toUpperCase()];
      const waiting = recovery;
      if (!waiting) throw new BridgeError("not_found", "Make a new recovery key first.");
      if (!(await said(() => waiting.confirm(groups)))) throw new BridgeError("wrong_groups", copy.wizard.recovery.wrong);
      recovery = null;
      return { ok: true };
    },
  },

  "e2ee.passphrase.set": {
    async run(deps, args): Promise<OkResult> {
      only(args, ["passphrase"]);
      needAccount(deps);
      const p = passphraseArg(args);
      await said(async () => (await keySetup()).addPassphrase(p));
      return { ok: true };
    },
  },

  "e2ee.method.remove": {
    async run(deps, args): Promise<OkResult> {
      only(args, ["id"]);
      needAccount(deps);
      const publicId = id(args, "id");
      await said(async () => (await keySetup()).removeMethod(publicId));
      return { ok: true };
    },
  },

  "e2ee.device.remove": {
    async run(deps, args): Promise<E2eeRecoveryKeyResult> {
      only(args, ["id", "changeKey", "passphrase"]);
      needAccount(deps);
      const deviceId = id(args, "id");
      const changeKey = bool(args, "changeKey");
      if (deviceId === thisDeviceId()) throw invalid("This device can't remove itself.");
      // Checked before the device goes, so a refused passphrase changes nothing.
      const passphrase = changeKey && args.passphrase !== undefined ? passphraseArg(args) : undefined;
      if (changeKey && getKeySession().state() !== "unlocked") throw new BridgeError("e2ee_locked", "Unlock encryption on this device first.");
      await said(() => deps.client.mutation(api.e2ee.devices.revoke, { deviceId }));
      if (!changeKey) return { key: null };
      try {
        // (No passkeys in the apps: the browser adds them again.)
        return { key: (await (await keySetup()).rotateAccount({ passphrase, passkeys: false })).recoveryKey };
      } catch (e) {
        throw new BridgeError("e2ee_key_unchanged", `The device was removed, but the encryption key didn't change. ${e2eeErrorMessage(e) ?? "Try again."}`);
      }
    },
  },

  "e2ee.member.code": {
    async run(deps, args): Promise<E2eeMemberCodeResult> {
      only(args, ["profileId"]);
      needAccount(deps);
      const [keys] = (await deps.client.query(api.e2ee.keys.accountKeysOf, { profileIds: [id(args, "profileId")] as never })) as { ed25519Pub?: ArrayBuffer }[];
      if (!keys?.ed25519Pub) return { code: null };
      const { memberSecurityCode } = await import("@folevi/local-store/e2ee");
      return { code: await memberSecurityCode(new Uint8Array(keys.ed25519Pub)) };
    },
  },

  "e2ee.progress.retry": {
    async run(_deps, args): Promise<OkResult> {
      only(args, []);
      const { retryFailed } = await import("@/lib/e2ee/migrate/runner");
      await retryFailed();
      return { ok: true };
    },
  },
} satisfies Partial<Record<CommandName, CommandDef>>;
