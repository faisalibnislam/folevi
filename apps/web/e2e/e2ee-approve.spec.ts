import { expect, test } from "@playwright/test";
import { APP, newPerson, signIn } from "./helpers";
import { turnOnEncryption } from "./e2ee-helpers";

// §11.4 e2ee-approve: two browsers; the new one asks, the trusted one approves, both show the same code.
// "They don't match" cancels.

test("approve a new browser from a trusted one, and refuse one", async ({ browser }) => {
  test.setTimeout(300_000);
  const trusted = await newPerson(browser, "Approve Person");
  await turnOnEncryption(trusted.page);
  await trusted.page.goto(`${APP}/documents`);

  const fresh = await browser.newContext();
  const page = await signIn(fresh, trusted.account);
  await page.goto(`${APP}/documents`);
  await page.getByRole("button", { name: "Approve from another device" }).click();
  const waiting = page.getByRole("dialog", { name: "Waiting for approval" });
  const ask = trusted.page.getByRole("dialog", { name: "Approve a new device?" });
  await expect(ask).toBeVisible({ timeout: 30_000 });
  const code = (await ask.getByLabel(/^Code /).getAttribute("aria-label"))!;
  await expect(waiting.getByLabel(code)).toBeVisible({ timeout: 30_000 });
  await ask.getByRole("button", { name: "They match" }).click();
  await expect(page.getByRole("radiogroup", { name: "Your notes are unlocked" })).toBeVisible({ timeout: 30_000 });
  // The first request's dialog closes before the next one can show (so the steps below act on the second request).
  await expect(ask).toHaveCount(0, { timeout: 30_000 });
  await page.getByRole("button", { name: "Continue" }).click();

  // Closed, so the first browser is the one that answers (every trusted one that's open does; the first counts).
  await fresh.close();
  const other = await browser.newContext();
  const second = await signIn(other, trusted.account);
  await second.goto(`${APP}/documents`);
  await second.getByRole("button", { name: "Approve from another device" }).click();
  // Refuse once the code is on show, as a person would (and as e2ee-screens.spec.ts does): the trusted browser has
  // answered the request by then, so the refusal can't race its answer.
  await expect(ask.getByLabel(/^Code /)).toBeVisible({ timeout: 60_000 });
  await ask.getByRole("button", { name: "They don't match" }).click();
  await expect(ask.getByRole("alert")).toContainText("Approval canceled.");
  await expect(second.getByRole("dialog", { name: "Waiting for approval" }).getByRole("alert")).toBeVisible({ timeout: 30_000 });

  await Promise.all([trusted.context.close(), other.close()]);
});
