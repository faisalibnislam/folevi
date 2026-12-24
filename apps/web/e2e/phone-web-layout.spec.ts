// The phone layout in a phone's browser: bars that fit, sheets that open ready, small controls a finger can use, and
// where the focus goes. In local mode with the starter library, on Chromium (project `local`) and on Safari's engine
// (project `phone-webkit`):
//   E2E_LOCAL_BASE_URL=http://localhost:3003 E2E_NO_SERVER=1 \
//     npx playwright test e2e/phone-web-layout.spec.ts --project=local
import type { Browser, Locator, Page, TestInfo } from "@playwright/test";
import { expect, prepareContext, test } from "./fixtures/localShell";

const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";

let n = 0;
async function phone(browser: Browser, info: TestInfo, path = "/documents", size = { width: 375, height: 740 }) {
  const context = await browser.newContext({ viewport: size, userAgent: SAFARI, hasTouch: true, deviceScaleFactor: 2 });
  // (Foli AI on: the bars at their widest.)
  await prepareContext(context, info, { libraryName: `phone-layout-${Date.now()}-${n++}`, platform: "ios", ai: { onDevice: true } });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await page.goto(path);
  await expect(page.locator("main h1").first()).toBeVisible({ timeout: 90_000 });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  return { context, page };
}

async function openNote(page: Page, title: RegExp) {
  const link = page.locator("main a[href^='/d/']", { hasText: title }).first();
  await expect(link).toBeVisible({ timeout: 60_000 });
  await link.click();
  await expect(page.getByRole("textbox", { name: "Document body" })).toBeVisible({ timeout: 60_000 });
}

/** An element's left and right edges on screen. */
const sides = async (at: Locator) => {
  const b = (await at.boundingBox())!;
  return { left: b.x, right: b.x + b.width };
};
/** The tab bar's +. */
const create = (page: Page) => page.getByRole("group", { name: "Create" }).getByRole("button", { name: "Create" });

test("Settings > About opens About @local @phone-web", async ({ browser }, info) => {
  test.setTimeout(180_000);
  const { context, page } = await phone(browser, info, "/settings");
  await page.getByRole("link", { name: "About" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "About" })).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/settings\/about$/);
  await context.close();
});

test("Quick task and New folder open with the cursor in their field @local @phone-web", async ({ browser }, info) => {
  test.setTimeout(180_000);
  const { context, page } = await phone(browser, info);
  await create(page).click();
  await page.getByRole("menuitem", { name: "Quick task" }).click();
  await expect(page.getByPlaceholder("What needs doing?")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await create(page).click();
  await page.getByRole("menuitem", { name: "New folder" }).click();
  await expect(page.getByPlaceholder("Folder name")).toBeFocused();
  // ...and its color (picked at random) in sight in its row.
  const chosen = page.getByRole("radiogroup", { name: "Color" }).getByRole("radio", { checked: true });
  await expect(chosen).toBeInViewport({ ratio: 0.9 });
  await context.close();
});

test("a long folder name stays clear of the note's buttons @local @phone-web", async ({ browser }, info) => {
  test.setTimeout(240_000);
  const { context, page } = await phone(browser, info);
  await create(page).click();
  await page.getByRole("menuitem", { name: "New folder" }).click();
  await page.getByPlaceholder("Folder name").fill("Household finance and taxes");
  await page.locator("dialog[open]").getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Household finance and taxes" })).toBeVisible();
  await create(page).click();
  await page.getByRole("menuitem", { name: "New note" }).click();
  const title = page.getByRole("textbox", { name: "Title" });
  await expect(title).toBeVisible({ timeout: 60_000 });
  await title.fill("Quarterly budget review and the plan for next year");
  await title.evaluate((el: HTMLElement) => el.blur());
  for (const width of [320, 360, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 740 });
    const chip = page.getByRole("link", { name: "In Household finance and taxes" });
    const actions = page.getByRole("group", { name: "Note actions" });
    const back = page.getByRole("button", { name: "Back", exact: true });
    await expect.poll(async () => (await sides(actions)).left - (await sides(chip)).right, { message: `the folder ends before the buttons at ${width}` }).toBeGreaterThanOrEqual(0);
    expect((await sides(chip)).left).toBeGreaterThanOrEqual((await sides(back)).right);
    expect((await sides(actions)).right).toBeLessThanOrEqual(width);
    // The small title that takes its place once the note is scrolled.
    const small = page.locator("header:has(.iphone-note-actions) .iphone-small-title");
    await expect.poll(async () => (await sides(actions)).left - (await sides(small)).right, { message: `the title ends before the buttons at ${width}` }).toBeGreaterThanOrEqual(0);
  }
  await context.close();
});

test("the bars at the bottom fit narrow screens and text at 200% @local @phone-web", async ({ browser }, info) => {
  test.setTimeout(240_000);
  const { context, page } = await phone(browser, info);
  const inside = async (at: Locator, width: number) => {
    for (const b of await at.all()) {
      const name = await b.getAttribute("aria-label");
      const s = await sides(b);
      expect(s.left, `${name} at ${width}`).toBeGreaterThanOrEqual(0);
      expect(s.right, `${name} at ${width}`).toBeLessThanOrEqual(width);
      expect(Math.round(s.right - s.left), `${name} is a finger wide at ${width}`).toBeGreaterThanOrEqual(44);
    }
  };
  await expect(page.getByRole("button", { name: "Foli AI", exact: true })).toBeVisible({ timeout: 30_000 });
  // (188: a 375 px phone at 200%.)
  for (const width of [188, 320, 344, 360, 375]) {
    await page.setViewportSize({ width, height: 640 });
    await page.waitForTimeout(300);
    await inside(page.getByRole("navigation", { name: "Tabs" }).getByRole("link"), width);
    await inside(page.getByRole("group", { name: "Create" }).getByRole("button"), width);
  }
  await page.setViewportSize({ width: 188, height: 640 });
  await create(page).click();
  const menu = await sides(page.getByRole("menu", { name: "Create" }));
  expect(menu.left).toBeGreaterThanOrEqual(0);
  expect(menu.right).toBeLessThanOrEqual(188);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 375, height: 640 });
  await openNote(page, /Trip Sketch/);
  for (const width of [188, 320, 360]) {
    await page.setViewportSize({ width, height: 640 });
    await page.waitForTimeout(300);
    await inside(page.getByRole("toolbar", { name: "Note tools" }).getByRole("button"), width);
    await inside(page.getByRole("toolbar", { name: "Add to the note" }).getByRole("button"), width);
  }
  await context.close();
});

test("Format leaves the line it changes in sight; a date and a task's details open whole @local @phone-web", async ({ browser }, info) => {
  test.setTimeout(240_000);
  const { context, page } = await phone(browser, info);
  await openNote(page, /Trip Sketch/);
  const line = page.getByRole("textbox", { name: "Document body" }).getByText("Packing", { exact: true });
  await line.click();
  await page.getByRole("button", { name: "Format", exact: true }).last().click();
  const sheet = page.locator("dialog[open] [data-iphone-sheet]");
  await expect(sheet).toBeVisible();
  await expect.poll(async () => {
    const l = (await line.boundingBox())!;
    return (await sheet.boundingBox())!.y - (l.y + l.height);
  }, { message: "the line is above the sheet" }).toBeGreaterThanOrEqual(0);
  await expect(sheet.getByRole("button", { name: "Close" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  // A phone turned on its side: everything can be reached in the sheet.
  await page.setViewportSize({ width: 667, height: 375 });
  await page.locator(".fb-editor time").first().click();
  const date = page.getByRole("dialog", { name: "Change date" });
  await expect(date).toBeVisible();
  await date.getByRole("button", { name: "Remove" }).scrollIntoViewIfNeeded();
  await expect(date.getByRole("button", { name: "Remove" })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(date).toBeHidden();
  await page.setViewportSize({ width: 375, height: 740 });
  await page.locator(".fb-due-chip").first().click();
  const details = page.getByRole("dialog", { name: "Task details" });
  await expect(details).toBeVisible();
  await expect.poll(async () => {
    const b = (await details.getByRole("button", { name: "Done" }).boundingBox())!;
    return b.y + b.height;
  }, { message: "Done is whole on the screen" }).toBeLessThanOrEqual(740);
  await details.getByRole("button", { name: "Done" }).click();
  await expect(details).toBeHidden();
  await context.close();
});

test("Select mode's notes are checkboxes, and the focus comes back from a note's menu @local @phone-web", async ({ browser }, info) => {
  test.setTimeout(240_000);
  const { context, page } = await phone(browser, info, "/notes");
  const card = page.locator("main a[href^='/d/']").nth(1);
  await expect(card).toBeVisible({ timeout: 60_000 });
  const inMain = () => page.evaluate(() => document.activeElement?.closest("main") !== null && document.activeElement !== document.body);
  // Escape from its menu, and from a dialog opened from it.
  await card.click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toBeFocused();
  await card.click({ button: "right" });
  await page.getByRole("menuitem", { name: /Move to folder/ }).click();
  await expect(page.getByRole("dialog", { name: "Move to folder" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(card).toBeFocused();
  // Picking.
  await page.getByRole("button", { name: "Select", exact: true }).click();
  const first = page.locator("main").getByRole("checkbox").first();
  await expect(first).not.toBeChecked();
  await expect(page.locator("main a[aria-pressed]")).toHaveCount(0);
  await first.click();
  await expect(first).toBeChecked();
  await first.press("Space");
  await expect(first).not.toBeChecked();
  await first.press("Space");
  await expect(first).toBeChecked();
  // The bar goes with what was picked: the focus stays on the screen.
  await page.getByRole("toolbar", { name: "Selected notes" }).getByRole("button", { name: "Trash" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Moved to Trash" })).toBeVisible();
  await expect.poll(inMain).toBe(true);
  await context.close();
});
