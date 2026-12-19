// A page redraw while this account's encryption keys are being made (the first Vault set-up): the keys appearing
// make the page remount (lib/convex/provider.tsx), and AccountGate starts the key session again. That must not
// throw away the session the set-up is still using.
import { afterEach, describe, expect, test } from "vitest";
import { resetKeySessionForTests, sessionImpl, startKeySession, type KeysBinding } from "@/lib/e2ee/keys/session";
import { setup } from "@/lib/e2ee/keys/setup";
import { memoryKeyStore } from "@/lib/e2ee/keys/keystore";
import { FakeKeysServer } from "./keysFakeServer";

afterEach(() => resetKeySessionForTests());

function binding(fake: FakeKeysServer, profileId = "p1"): KeysBinding {
  return { server: fake.as(profileId), profileId, email: `${profileId}@example.com`, store: memoryKeyStore(), mac: null, newDeviceId: () => `dev-${profileId}` } as unknown as KeysBinding;
}

describe("the key session across a page redraw", () => {
  test("started again while the keys are being made: the set-up still ends unlocked", async () => {
    const b = binding(new FakeKeysServer());
    const keys = b.server.keys;
    const create = keys.createAccount.bind(keys);
    const status = keys.status.bind(keys);
    let made = false;
    let again: Promise<void> | null = null;
    keys.createAccount = (async (a: Parameters<typeof create>[0]) => {
      const r = await create(a);
      made = true;
      return r;
    }) as typeof create;
    // The page is redrawn as the new status arrives, while createAccount reads it for the last time.
    keys.status = (async (a: Parameters<typeof status>[0]) => {
      const r = await status(a);
      if (made && !again) again = startKeySession(b);
      return r;
    }) as typeof status;
    await startKeySession(b);
    await setup.createAccount();
    expect(again).not.toBeNull();
    expect(sessionImpl().unlocked().profileId).toBe("p1");
    await again;
    expect(sessionImpl().state()).toBe("unlocked");
  });

  test("started again once unlocked: stays unlocked throughout, with the same keys", async () => {
    const fake = new FakeKeysServer();
    const b = binding(fake);
    await startKeySession(b);
    await setup.createAccount();
    const keys = sessionImpl().unlocked().account;
    const again = startKeySession(b);
    expect(sessionImpl().state()).toBe("unlocked");
    await again;
    expect(sessionImpl().unlocked().account).toBe(keys);
  });

  test("another person signing in still starts afresh", async () => {
    const fake = new FakeKeysServer();
    await startKeySession(binding(fake));
    await setup.createAccount();
    await startKeySession(binding(fake, "p2"));
    expect(sessionImpl().state()).toBe("none");
  });
});
