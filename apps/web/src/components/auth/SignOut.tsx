"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { marketingUrl } from "@/lib/env";
import { isServerEdition } from "@/lib/edition";
import { desktop } from "@/lib/desktop";
import { nativeApp } from "@/lib/nativeApp";
import { hostAuth } from "@/lib/auth/shellFetch";
import { shell } from "@/lib/shell";
import { forgetThisDevice } from "@/lib/nativeDevice";
import { clearAccountData, clearAllLocalData, journaledAccounts, journaledWork, keepOnlyUnsent, openExistingAccount, outboxKeys } from "@/lib/sync/db";
import { forgetLearntSpelling } from "@/lib/spelling/learnt";
import { adoptNextSignIn, pinnedUserId } from "@/lib/places/pin";
import { knownAccount } from "@/lib/places/registry";
import { afterAccountSignedOut, signOutOfAccount } from "@/lib/places/web";
import { endKeySession, keepOnSignOut } from "@/lib/e2ee/keys";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";

/**
 * Changes on this device that haven't reached the server yet (queued edits, conflicts, what the server refused,
 * uploads, the outbox); null when that can't be told, because the device can't read its own copy.
 */
export async function unsyncedChangeCount(accountKey: string | null): Promise<number | null> {
  if (!accountKey) return 0;
  // What a tab couldn't store in the database (lib/sync/engine.ts), and what it has there too, counted once.
  const work = new Set<string>(journaledWork(accountKey));
  try {
    const db = await openExistingAccount(accountKey);
    if (!db) return work.size;
    try {
      for (const state of await db.getAll("syncState")) {
        for (const op of [...(state.pending ?? []), ...(state.inflight ?? [])]) work.add(op.opId);
        for (const c of state.conflicts ?? []) work.add(`conflict:${c.id}`);
        for (const e of state.errors ?? []) work.add(`refused:${e.opId}`);
      }
      const uploads = db.objectStoreNames.contains("uploads") ? await db.count("uploads") : 0;
      // Folders, moves, comments and table changes waiting in the outbox (lib/sync/outbox.ts).
      return work.size + uploads + (await db.count("meta", outboxKeys()));
    } finally {
      db.close();
    }
  } catch {
    return work.size || null;
  }
}

function lastAccount(): string | null {
  try {
    return localStorage.getItem("folevi:last-account");
  } catch {
    return null;
  }
}

/** The accounts with a copy on this device that holds work the server doesn't have (or that can't be read), by database name. */
async function accountsWithUnsent(): Promise<Set<string>> {
  const names = ((await indexedDB.databases?.().catch(() => [])) ?? []).flatMap((d) => (d.name?.startsWith("folevi-") ? [d.name.slice("folevi-".length)] : []));
  const out = new Set<string>();
  for (const key of new Set([...names, ...journaledAccounts()])) if ((await unsyncedChangeCount(key)) !== 0) out.add(`folevi-${key}`);
  return out;
}

/** Everything on this device, in every account, that clearing it would delete for good. */
export async function unsentOnDevice(): Promise<number> {
  let count = 0;
  for (const name of await accountsWithUnsent()) count += (await unsyncedChangeCount(name.slice("folevi-".length))) ?? 1;
  return count;
}

/** The website lands on the marketing home page; the apps (iPhone, iPad, Android, Mac) stay on their sign-in screen. */
function signedOutDestination(): string {
  return nativeApp() || desktop() ? "/signin?notice=signed_out" : isServerEdition() ? "/signin?notice=signed_out" : `${marketingUrl()}/`;
}

/**
 * Signs this device out of the account it shows, and only that one (several accounts in one browser or app,
 * docs/MULTI_ACCOUNT_PLAN.md §9): the session ends on the server, this account's copy on the device goes, and
 * its encryption keys too. The other accounts stay signed in, and the page opens the next one; with none left
 * the website lands on the marketing home page and the apps on their sign-in screen, as before.
 *
 * A `destination` on /signin is "sign in again" (to confirm it's you, or because the session ended): the keys
 * stay (a trusted browser unlocks with no prompt afterwards) and the page opens whoever signs in next.
 *
 * `keepUnsent`: the person didn't ask to be signed out (the session ended), or signs in again right away. What the
 * server doesn't have yet stays on this device, and nothing else of the account does; it syncs once they're back.
 *
 * In the apps' built-in interface the host ends its own session and forgets the token.
 */
export async function signOutNow(destination = signedOutDestination(), opts: { forget?: boolean; profileId?: string | null; keepUnsent?: boolean } = {}) {
  const again = destination.startsWith("/signin");
  await forgetThisDevice();
  // End-to-end encryption: signing out of an account removes its device keys from here; signing in again (above)
  // keeps a trusted browser's (IndexedDB "folevi-e2ee"), unless it was a public computer (docs/E2EE_DESIGN.md §6.3).
  // Decided before the session ends, while it still knows which it was.
  const forget = opts.forget ?? !again;
  const keepE2ee = keepOnSignOut(forget)("folevi-e2ee");
  // Of the accounts with unsent work, a chosen sign-out deletes its own only: nobody was asked about the others'.
  const unsent = await accountsWithUnsent();
  if (!opts.keepUnsent) {
    const user = hostAuth() ? (shell()?.places?.current ?? "").replace(/^acct:/, "") : pinnedUserId();
    const own = opts.profileId ?? (user ? knownAccount(user)?.profileId : null) ?? lastAccount();
    if (own) unsent.delete(`folevi-${own}`);
  }
  const keep = (name: string) => (name === "folevi-e2ee" && keepE2ee) || unsent.has(name);
  const clearAccount = async (profileId: string, userId?: string | null) => {
    if (unsent.has(`folevi-${profileId}`)) await reduce(profileId, userId);
    else await clearAccountData(profileId, userId);
  };
  // (A database that can't be read can't be sorted either: it's left as it is, rather than lose what's in it.)
  const reduce = (profileId: string, userId?: string | null) => keepOnlyUnsent(profileId, userId).catch(() => undefined);
  // No account is left on this device: its copy goes, and what the browser learnt from its notes with it.
  const clearDevice = async () => {
    forgetLearntSpelling();
    for (const name of unsent) await reduce(name.slice("folevi-".length));
    await clearAllLocalData({ keep });
  };
  await endKeySession({ forget }).catch(() => undefined);
  if (hostAuth()) {
    const host = shell();
    const place = host?.places?.current ?? null;
    // Several places: only this account goes (its copy here, then its session, token and keys in the host, which
    // opens the next place). The library and the other accounts stay.
    if (host?.places && place?.startsWith("acct:")) {
      const profileId = opts.profileId ?? (opts.keepUnsent ? knownAccount(place.slice(5))?.profileId : null);
      if (profileId) await clearAccount(profileId, place.slice(5));
      await host.places.signOut(place).catch(() => undefined);
      return;
    }
    await host?.auth.signOut().catch(() => undefined);
    await clearDevice();
    window.location.assign("/");
    return;
  }
  const userId = pinnedUserId() ?? (await authClient.getSession().catch(() => null))?.data?.user?.id ?? null;
  const profileId = opts.profileId ?? (userId ? knownAccount(userId)?.profileId : null) ?? null;
  let left: string[] | null = null;
  if (userId) {
    // Only this account's session ends. (Better Auth's own sign-out would end every account in the browser.)
    left = await signOutOfAccount(userId);
  } else {
    try {
      await authClient.signOut();
    } catch {
      // Offline: the session expires on its own, and Settings > Devices can end it from anywhere.
    }
  }
  if (profileId) await clearAccount(profileId, userId);
  const next = userId ? afterAccountSignedOut(userId, left) : null;
  if (again) {
    adoptNextSignIn();
    if (!next) await clearDevice();
    window.location.assign(destination);
    return;
  }
  if (next) {
    window.location.assign("/documents");
    return;
  }
  await clearDevice();
  window.location.assign(destination);
}

/**
 * Sign-out that never silently deletes work: if anything on this device hasn't synced, the person
 * must explicitly choose to discard it (or stay and let it sync).
 */
export function useSafeSignOut(accountKey: string | null) {
  // What's unsent here, while the question about it is up ("unknown": this device can't read its own copy).
  const [pending, setPending] = useState<number | "unknown" | null>(null);
  const [busy, setBusy] = useState(false);
  const unsynced =
    pending === "unknown"
      ? "Folevi can't tell if everything on this device has synced. If you sign out now, anything that hasn't will be deleted from this device."
      : pending === 1
      ? "One change on this device hasn't reached Folevi yet. If you sign out now it will be deleted from this device."
      : `${pending ?? 0} changes on this device haven't reached Folevi yet. If you sign out now they will be deleted from this device.`;
  const wait = typeof navigator !== "undefined" && !navigator.onLine ? "You're offline. Reconnect and wait for the status to show “Saved”, then sign out." : "Wait a moment for the status to show “Saved”, then sign out.";
  const request = async () => {
    // (The screens before the app, like the device limit's, don't know the account: the one last open here.)
    const count = await unsyncedChangeCount(accountKey ?? lastAccount());
    if (count === null) setPending("unknown");
    else if (count > 0) setPending(count);
    else {
      setBusy(true);
      await signOutNow(undefined, { profileId: accountKey });
    }
  };
  const dialog = (
    <Dialog
      open={pending !== null}
      onClose={() => setPending(null)}
      title={pending === "unknown" ? "Some changes may not have synced" : "Some changes haven't synced yet"}
      description={unsynced}
      size="sm"
      // In the iPhone, iPad and Android apps: the system's alert, with the same words and choices.
      confirm={{
        label: "Sign out and delete them",
        destructive: true,
        cancel: "Stay signed in",
        message: `${unsynced} ${wait}`,
        onConfirm: () => {
          setBusy(true);
          void signOutNow(undefined, { profileId: accountKey });
        },
      }}
      footer={
        <>
          <Button variant="primary" onClick={() => setPending(null)}>
            Stay signed in
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await signOutNow(undefined, { profileId: accountKey });
            }}
          >
            Sign out and delete them
          </Button>
        </>
      }
    >
      <p className="text-subheadline text-muted">{wait}</p>
    </Dialog>
  );
  return { request, dialog, busy };
}

export function SignOutButton({ accountKey, label = "Sign out" }: { accountKey: string | null; label?: string }) {
  const { request, dialog, busy } = useSafeSignOut(accountKey);
  return (
    <>
      <Button variant="secondary" onClick={() => void request()} disabled={busy}>
        {label}
      </Button>
      {dialog}
    </>
  );
}
