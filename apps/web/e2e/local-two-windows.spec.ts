// One note open in two windows of a library on this device (the main window and a floating note, or two windows of the
// Mac app): words typed in the same line in both are never lost (they were, silently, until 2026-12-24), and typing in
// one window, however fast, never makes a conflict. Local mode, in Chromium (project `local`) and in WebKit, the Mac
// app's engine (project `mac-webkit`):
//   E2E_LOCAL_BASE_URL=http://localhost:3003 E2E_NO_SERVER=1 \
//     npx playwright test e2e/local-two-windows.spec.ts --project local --project mac-webkit --workers=1
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures/localShell";

const body = (page: Page) => page.getByRole("textbox", { name: "Document body" });
const lines = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".fb-editor > .fb")].map((l) => l.textContent));
const banner = (page: Page) => page.getByRole("region").filter({ hasText: "changed in two places" });
const mod = process.platform === "darwin" ? "Meta" : "Control";

async function newNote(page: Page, title: string): Promise<string> {
  await page.goto("/documents");
  await expect(async () => {
    await page.getByRole("button", { name: "New note", exact: true }).first().click();
    await page.waitForURL(/\/d\/[0-9A-Z]{26}/, { timeout: 5_000 });
  }).toPass({ timeout: 120_000 });
  const t = page.getByRole("textbox", { name: "Title" });
  await expect(t).toBeFocused();
  await t.fill(title);
  await page.keyboard.press("Enter");
  return /\/d\/([0-9A-Z]{26})/.exec(page.url())![1]!;
}
/** Remembers if a conflict was ever shown, however briefly. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __asked: boolean };
    w.__asked = false;
    new MutationObserver(() => (w.__asked ||= /changed in two places|Title changed/.test(document.body.innerText))).observe(document.body, { childList: true, subtree: true });
  });
const asked = (page: Page) => page.evaluate(() => (window as unknown as { __asked: boolean }).__asked);

test.describe("one note in two windows", { tag: ["@local", "@mac"] }, () => {
  test.beforeEach(({ backendMode }) => {
    test.skip(backendMode !== "local", "local mode only");
    test.setTimeout(300_000);
  });

  test("both type in one line before either shows the other's words: both versions are shown, and can be kept", async ({ page, context, browserName }) => {
    const id = await newNote(page, "Two windows");
    await page.keyboard.type("beta two");
    await page.waitForTimeout(3000);
    const b = await context.newPage();
    await b.goto(`/d/${id}`);
    await expect(body(b)).toContainText("beta two", { timeout: 120_000 });
    await b.waitForTimeout(1500);
    const line = b.locator(".fb-editor > .fb").first();
    await line.click();
    await b.keyboard.press(`${mod}+ArrowUp`);

    await page.bringToFront();
    await body(page).locator("p").first().click();
    await page.keyboard.press(`${mod}+ArrowDown`);
    await page.keyboard.type(" FROM-A");
    await b.bringToFront();
    await b.keyboard.type("FROM-B ");
    expect(await lines(b), "typed before the other window's words came").toEqual(["FROM-B beta two"]);

    // One of the two is asked, with both texts; nothing is overwritten meanwhile.
    await expect.poll(async () => (await banner(page).count()) + (await banner(b).count()), { timeout: 30_000 }).toBe(1);
    const shown = (await banner(b).count()) ? b : page;
    await expect(banner(shown)).toContainText("beta two FROM-A");
    await expect(banner(shown)).toContainText("FROM-B beta two");
    await shown.bringToFront();
    await banner(shown).getByRole("button", { name: "Keep both" }).click();
    for (const w of [page, b]) {
      await expect.poll(async () => (await lines(w)).sort(), { timeout: 30_000 }).toEqual(["FROM-B beta two", "beta two FROM-A"]);
      await expect(banner(w)).toHaveCount(0);
    }
    // (WebKit's test library is in the page's memory: a reload starts it anew.)
    if (browserName !== "chromium") return;
    await page.waitForTimeout(3000);
    await b.close();
    await page.reload();
    await expect.poll(async () => (await lines(page)).sort(), { timeout: 60_000 }).toEqual(["FROM-B beta two", "beta two FROM-A"]);
  });

  test("typing fast in the main window with the note floating beside it, then in the floating one: nothing is ever asked", async ({ page, context }) => {
    const id = await newNote(page, "Beside");
    const float = await context.newPage();
    await float.goto(`/float/${id}`);
    await expect(float.locator(".ProseMirror")).toBeVisible({ timeout: 120_000 });
    for (const w of [page, float]) await watch(w);

    await page.bringToFront();
    await body(page).click();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.type(`line ${i} typed without a pause, words after words`);
      await page.keyboard.press("Backspace");
      await page.keyboard.press("Enter");
      await page.keyboard.type("- a bullet");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Alt+Shift+ArrowUp");
      await page.keyboard.press("Alt+Shift+ArrowDown");
      await page.keyboard.press(`${mod}+b`);
      await page.keyboard.type(" and more");
      await page.keyboard.press(`${mod}+z`);
      await page.keyboard.press(`${mod}+Shift+z`);
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      // Long enough for some saves to be on their way while the next line is typed.
      await page.waitForTimeout(i * 120);
    }
    await page.getByRole("textbox", { name: "Title" }).click();
    await page.keyboard.type(" and beyond", { delay: 60 });
    await expect.poll(async () => JSON.stringify(await lines(float)) === JSON.stringify(await lines(page)), { timeout: 30_000 }).toBe(true);

    // Now the floating one, and back again.
    await float.bringToFront();
    await float.locator(".ProseMirror > .fb").first().click();
    await float.keyboard.press(`${mod}+ArrowDown`);
    await float.keyboard.type("typed in the floating note, as fast");
    await expect.poll(async () => (await lines(page)).at(-1), { timeout: 30_000 }).toContain("floating note, as fast");
    await page.bringToFront();
    await body(page).click();
    await page.keyboard.press(`${mod}+ArrowDown`);
    await page.keyboard.type(" and on");
    await expect.poll(async () => (await lines(float)).at(-1), { timeout: 30_000 }).toContain("as fast and on");
    for (const w of [page, float]) expect(await asked(w)).toBe(false);
  });
});
