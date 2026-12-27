// Small interface defects found in the December 2026 screen review, kept fixed.
import { expect, test, type Page } from "@playwright/test";
import { APP, SITE, newPerson } from "./helpers";

/** Holds back what the backend sends, as a slow connection does. */
async function slowBackend(page: Page, ms: number) {
  await page.routeWebSocket(/\/api\/.*sync/, (ws) => {
    const server = ws.connectToServer();
    server.onMessage((m) => void setTimeout(() => ws.send(m), ms));
    ws.onMessage((m) => server.send(m));
  });
}

test("a list says it's empty only once the server has said so", async ({ browser }) => {
  const { context } = await newPerson(browser, "Slow Reader");
  const state = await context.storageState();
  await context.close();
  // A new browser: signed in, with none of the notes on the device yet.
  const fresh = await browser.newContext({ storageState: { cookies: state.cookies, origins: [] } });
  const slow = await fresh.newPage();
  await slowBackend(slow, 700);
  await slow.addInitScript(() => {
    const w = window as unknown as { saidEmpty: boolean };
    w.saidEmpty = false;
    new MutationObserver(() => {
      if (document.body?.innerText.includes("No notes yet")) w.saidEmpty = true;
    }).observe(document, { childList: true, subtree: true });
  });
  await slow.goto(`${APP}/notes`);
  await expect(slow.locator("main a[href^='/d/']").first()).toBeVisible({ timeout: 40_000 });
  expect(await slow.evaluate(() => (window as unknown as { saidEmpty: boolean }).saidEmpty)).toBe(false);
  await fresh.close();
});

test("Home's Saves to list works from the keyboard", async ({ browser }) => {
  const { context, page } = await newPerson(browser, "Key Presser");
  await page.goto(`${APP}/documents`);
  const button = page.locator('button[aria-haspopup="listbox"]', { hasText: "Drafts" });
  await button.focus();
  await page.keyboard.press("Enter");
  const list = page.getByRole("listbox", { name: "Where it saves" });
  await expect(list).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(list.getByRole("option", { selected: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await expect(button).toBeFocused();
  await context.close();
});

test("the site's sample cards show no date they don't have", async ({ browser }) => {
  // West of Greenwich, where an unknown date read "Dec 31, 1969" and the page didn't match the server's.
  const context = await browser.newContext({ timezoneId: "America/New_York" });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${SITE}/features/folders`);
  await expect(page.locator("[data-card='created']").first()).toBeAttached();
  await expect(page.getByText(/Created (Dec 31, 1969|Jan 1, 1970)/)).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});
