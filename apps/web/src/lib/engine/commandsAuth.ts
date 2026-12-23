// Revision 40's security commands: what Settings > Security does through the sign-in service (Better Auth) on the
// web (components/views/settings/SecuritySection.tsx, SignInMethods.tsx, components/auth/TwoFactor.tsx), for the
// native Settings. Passwords, codes and keys only pass through: nothing here keeps, logs or repeats one, and every
// error is worded by authErrorMessage (never the service's own reply with the request in it).
import type { EngineDeps } from "./context";
import type { CommandDef } from "./commands";
import { BridgeError, oneOf, only, text } from "./validate";
import { authFactsChanged } from "./viewsAccount";
import type { BackupCodesResult, CommandName, TotpKeyResult, TwoFactorEnrollment } from "./protocol";

type Failure = { code?: string; message?: string; status?: number } | null | undefined;
type Answer<T> = { data?: T | null; error?: Failure } | null | undefined;

/** The web's shortest password (SecuritySection.tsx PasswordCard). */
const MIN_PASSWORD = 10;

/** The sign-in service, for an account (a library has no password, codes or passkeys). */
async function service(deps: EngineDeps) {
  if (deps.app.mode !== "account") throw new BridgeError("unavailable", "Sign in to Folevi to change this.");
  return import("@/lib/auth/client");
}

/** The answer's data, or its error in the web's words; "session_not_fresh" is its own code (sign in again first). */
async function answer<T>(run: Promise<unknown>, words: (e: Failure) => string): Promise<T | null> {
  let r: Answer<T>;
  try {
    r = (await run) as Answer<T>;
  } catch {
    // (Not the thrown error's own words: a fetch error can name the request.)
    throw new BridgeError("failed", "Something went wrong. Please try again.");
  }
  if (r?.error) throw new BridgeError(r.error.code === "SESSION_NOT_FRESH" ? "session_not_fresh" : "failed", words(r.error));
  return r?.data ?? null;
}

const password = (args: Record<string, unknown>, key = "password") => text(args, key, { max: 200 }) as string;

export const AUTH_COMMANDS = {
  "security.changePassword": {
    async run(deps, args) {
      only(args, ["current", "password"]);
      const currentPassword = password(args, "current");
      const newPassword = password(args);
      if (newPassword.length < MIN_PASSWORD) throw new BridgeError("invalid_args", "Use at least 10 characters for the new password.");
      const { authClient, authErrorMessage } = await service(deps);
      await answer(authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true }), (e) => authErrorMessage(e, undefined, "up to an hour"));
      return { ok: true };
    },
  },

  "security.twoFactorStart": {
    async run(deps, args): Promise<TwoFactorEnrollment> {
      only(args, ["password"]);
      const { authClient, authErrorMessage } = await service(deps);
      const fallback = "Couldn't start setup. Try again.";
      const data = await answer<{ totpURI: string; backupCodes: string[] }>(authClient.twoFactor.enable({ password: password(args), issuer: "Folevi", method: "totp" }), (e) => authErrorMessage(e, fallback));
      if (!data?.totpURI) throw new BridgeError("failed", fallback);
      return { totpUri: data.totpURI, codes: data.backupCodes };
    },
  },

  "security.twoFactorConfirm": {
    async run(deps, args) {
      only(args, ["code"]);
      const code = text(args, "code", { max: 12 }) as string;
      if (!/^\d{6}$/.test(code)) throw new BridgeError("invalid_args", "Enter all 6 digits.");
      const { authClient, authErrorMessage } = await service(deps);
      await answer(authClient.twoFactor.verifyTotp({ code }), (e) => authErrorMessage(e));
      authFactsChanged();
      return { ok: true };
    },
  },

  "security.twoFactorOff": {
    async run(deps, args) {
      only(args, ["password"]);
      const { authClient, authErrorMessage } = await service(deps);
      await answer(authClient.twoFactor.disable({ password: password(args) }), (e) => authErrorMessage(e));
      authFactsChanged();
      return { ok: true };
    },
  },

  "security.backupCodes": {
    async run(deps, args): Promise<BackupCodesResult> {
      only(args, ["password"]);
      const { authClient, authErrorMessage } = await service(deps);
      const data = await answer<{ backupCodes: string[] }>(authClient.twoFactor.generateBackupCodes({ password: password(args) }), (e) => authErrorMessage(e));
      if (!data?.backupCodes) throw new BridgeError("failed", authErrorMessage(null));
      return { codes: data.backupCodes };
    },
  },

  "security.totpKey": {
    async run(deps, args): Promise<TotpKeyResult> {
      only(args, ["password"]);
      const { authClient, authErrorMessage } = await service(deps);
      const data = await answer<{ totpURI: string }>(authClient.twoFactor.getTotpUri({ password: password(args) }), (e) => authErrorMessage(e));
      if (!data?.totpURI) throw new BridgeError("failed", authErrorMessage(null));
      return { totpUri: data.totpURI };
    },
  },

  "security.renamePasskey": {
    async run(deps, args) {
      only(args, ["id", "name"]);
      const name = (text(args, "name", { max: 100 }) as string).trim();
      if (!name) throw new BridgeError("invalid_args", "Enter a name.");
      const { authClient, authErrorMessage } = await service(deps);
      await answer(authClient.passkey.updatePasskey({ id: text(args, "id", { max: 200 }) as string, name }), (e) => authErrorMessage(e));
      authFactsChanged();
      return { ok: true };
    },
  },

  "security.removePasskey": {
    async run(deps, args) {
      only(args, ["id"]);
      const { authClient, authErrorMessage } = await service(deps);
      await answer(authClient.passkey.deletePasskey({ id: text(args, "id", { max: 200 }) as string }), (e) => authErrorMessage(e));
      authFactsChanged();
      return { ok: true };
    },
  },

  "security.unlinkMethod": {
    async run(deps, args) {
      only(args, ["method"]);
      const providerId = oneOf(args, "method", ["apple", "google"] as const);
      const { authClient, authErrorMessage } = await service(deps);
      // The service removes an account by its own id, which only its list has.
      const accounts = await answer<{ id: string; providerId: string }[]>(authClient.listAccounts(), (e) => authErrorMessage(e));
      const account = accounts?.find((a) => a.providerId === providerId);
      if (account) await answer(authClient.unlinkAccount({ accountId: account.id }), (e) => authErrorMessage(e));
      authFactsChanged();
      return { ok: true };
    },
  },
} satisfies Partial<Record<CommandName, CommandDef>>;
