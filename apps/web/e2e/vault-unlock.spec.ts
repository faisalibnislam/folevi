import { expect, test, type Browser, type Page } from "@playwright/test";
import { APP, createWorkspace, newPerson, switchTo } from "./helpers";
import { PASSPHRASE, hideDevOverlay, turnOnEncryption } from "./e2ee-helpers";

// The Vault on a browser without the account's encryption keys (docs/VAULT_PLAN.md §13): the passcode alone opens it.
// Only a forgotten passcode (or a new one) needs those keys: one card with the ways to unlock
// (components/vault/VaultEncryptionStep.tsx), unlocked in place, then the trust choice, never another page. On the dev backend with a fresh account: encrypting a workspace gives it keys, a recovery key and a
// passphrase (Personal stays Standard, so nothing else asks first); the Personal Vault is set up on that browser.

const PASSCODE = "246813";
const SHOTS = process.env.VAULT_SHOTS;

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/** A fresh account with keys and a Personal Vault, and a second browser that's signed in but has no keys. */
async function lockedVault(browser: Browser) {
  const { page, context } = await newPerson(browser, "Vault Unlock");
  await hideDevOverlay(context);
  await createWorkspace(page, "Key Team");
  const { recoveryKey } = await turnOnEncryption(page, { workspace: true });
  await switchTo(page, "Personal");
  await page.goto(`${APP}/vault`);
  await expect(page.getByRole("heading", { name: "Set up your Vault" })).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("Choose a passcode").fill(PASSCODE);
  await page.getByLabel("Type it again").fill(PASSCODE);
  await page.getByRole("button", { name: "Set up the Vault" }).click();
  await expect(page.getByRole("heading", { name: "Save your Vault recovery key" })).toBeVisible({ timeout: 60_000 });
  const groups = (await page.getByRole("list", { name: "Your recovery key" }).locator("li").allInnerTexts()).map((g) => g.replace(/^Group \d+:\s*/, "").trim());
  await page.getByRole("button", { name: "I've saved it" }).click();
  await page.getByLabel("Group 3").fill(groups[2]!);
  await page.getByLabel("Group 7").fill(groups[6]!);
  await page.getByRole("button", { name: "Check and continue" }).click();
  await expect(page.getByRole("tab", { name: "Files & Notes" })).toBeVisible({ timeout: 30_000 });

  // Signed in, no keys: the cookies only (the keys live in this browser's IndexedDB).
  const other = await browser.newContext({ storageState: { cookies: (await context.storageState()).cookies, origins: [] } });
  await hideDevOverlay(other);
  const fresh = await other.newPage();
  await fresh.goto(`${APP}/vault`);
  return { context, other, fresh, recoveryKey };
}

/** The one card for encryption, reached by forgetting the passcode: its ways to unlock (a passkey on the web), and no second card inside it. */
async function forgot(page: Page) {
  await expect(page.getByRole("heading", { name: "The Vault is locked" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Forgot your passcode?" }).click();
  await unlockCard(page);
}
async function unlockCard(page: Page) {
  await expect(page.getByRole("heading", { name: "Unlock the Vault on this browser" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("To choose a new passcode, unlock your account's encryption on this browser first. Then enter your Vault recovery key.")).toBeVisible();
  for (const name of ["Approve from another device", "Use a passkey", "Enter passphrase", "Enter recovery key", "Use the passcode"]) await expect(page.getByRole("button", { name })).toBeVisible();
  await expect(page.getByRole("region", { name: "Unlock your encrypted notes" })).toHaveCount(0);
}

const open = (page: Page) => expect(page.getByRole("tab", { name: "Files & Notes" })).toBeVisible({ timeout: 30_000 });

/** After the keys: the trust choice in the same card, then the Vault's recovery key and a new passcode. */
async function trustThenRecovery(page: Page) {
  const choice = page.getByRole("radiogroup", { name: "Your notes are unlocked" });
  await expect(choice).toBeVisible({ timeout: 30_000 });
  await choice.getByRole("radio", { name: /^Trust this browser/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Vault recovery key")).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/vault/);
}

test("a new browser opens the Vault with the passcode alone, on the last digit", async ({ browser }) => {
  test.setTimeout(180_000);
  const { context, other, fresh } = await lockedVault(browser);
  await expect(fresh.getByRole("heading", { name: "The Vault is locked" })).toBeVisible({ timeout: 30_000 });
  await shot(fresh, "pin-1-locked");
  const field = fresh.getByLabel("Passcode");
  // A wrong one says so and is cleared, ready to type again.
  await field.pressSequentially("111111");
  await expect(fresh.getByRole("alert").filter({ hasText: "That isn't right. Try again." })).toBeVisible({ timeout: 30_000 });
  await expect(field).toHaveValue("");
  await shot(fresh, "pin-2-wrong");
  // Nothing pressed after the last digit.
  await field.pressSequentially(PASSCODE);
  await open(fresh);
  await shot(fresh, "pin-3-open");
  // It's really open: a password can be added and read.
  await fresh.getByRole("tab", { name: "Passwords & Credentials" }).click();
  await fresh.getByRole("button", { name: "Add", exact: true }).click();
  const add = fresh.getByRole("dialog", { name: "Add to the Vault" });
  await add.getByLabel("Title").fill("Opened by passcode");
  await add.getByRole("button", { name: "Save" }).click();
  await expect(fresh.getByRole("region", { name: "Opened by passcode" })).toBeVisible({ timeout: 30_000 });
  // The account's keys are still not on this browser, so a new passcode asks for them first.
  await fresh.getByRole("button", { name: "More in the Vault" }).click();
  await fresh.getByRole("menuitemradio", { name: "Settings" }).click();
  await fresh.getByRole("button", { name: "Change passcode…" }).click();
  await expect(fresh.getByRole("dialog", { name: "Unlock encryption on this browser" })).toBeVisible();
  await shot(fresh, "pin-4-needs-keys");
  await fresh.keyboard.press("Escape");
  // Reloading locks it; the passcode opens it again.
  await fresh.goto(`${APP}/vault`);
  await fresh.getByLabel("Passcode").pressSequentially(PASSCODE);
  await open(fresh);
  await Promise.all([context.close(), other.close()]);
});

test("a forgotten passcode asks for encryption in the same card: the passphrase", async ({ browser }) => {
  test.setTimeout(180_000);
  const { context, other, fresh } = await lockedVault(browser);
  await forgot(fresh);
  await shot(fresh, "forgot-1-card");
  // Back to the passcode without unlocking anything.
  await fresh.getByRole("button", { name: "Use the passcode" }).click();
  await forgot(fresh);
  await fresh.getByRole("button", { name: "Enter passphrase" }).click();
  // A wrong one says what to do next, and the card stays.
  await fresh.getByLabel("Encryption passphrase").fill("not the passphrase");
  await fresh.getByRole("button", { name: "Unlock", exact: true }).click();
  await expect(fresh.getByRole("alert").filter({ hasText: "That passphrase didn't unlock your notes. Check it and try again." })).toBeVisible({ timeout: 30_000 });
  await fresh.getByLabel("Encryption passphrase").fill(PASSPHRASE);
  await fresh.getByRole("button", { name: "Unlock", exact: true }).click();
  await trustThenRecovery(fresh);
  await shot(fresh, "forgot-2-recovery");
  // Remembered it after all: the passcode opens it with the keys here too.
  await fresh.getByRole("button", { name: "Use the passcode" }).click();
  await fresh.getByLabel("Passcode").pressSequentially(PASSCODE);
  await open(fresh);
  await Promise.all([context.close(), other.close()]);
});

test("a forgotten passcode asks for encryption in the same card: the recovery key", async ({ browser }) => {
  test.setTimeout(180_000);
  const { context, other, fresh, recoveryKey } = await lockedVault(browser);
  await forgot(fresh);
  await fresh.getByRole("button", { name: "Enter recovery key" }).click();
  // Not shaped like a recovery key: what one looks like.
  await fresh.getByLabel("Recovery key").fill("ABCD");
  await fresh.getByRole("button", { name: "Unlock", exact: true }).click();
  await expect(fresh.getByRole("alert").filter({ hasText: "A recovery key has 36 letters and numbers in 9 groups of 4. Check it and try again." })).toBeVisible({ timeout: 30_000 });
  // Other ways goes back to the choices, in the same card.
  await fresh.getByRole("button", { name: "Other ways to unlock" }).click();
  await unlockCard(fresh);
  await fresh.getByRole("button", { name: "Enter recovery key" }).click();
  await fresh.getByLabel("Recovery key").fill(recoveryKey);
  await fresh.getByRole("button", { name: "Unlock", exact: true }).click();
  await trustThenRecovery(fresh);
  await Promise.all([context.close(), other.close()]);
});
