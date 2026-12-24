// Writing in a note in a phone's browser (no app around it), in local mode with the starter library, on Chromium
// (project `local`) and on Safari's engine (project `phone-webkit`). Desktop engines have no on-screen keyboard, so
// one is stood in for the way Safari does it: the page keeps its size, `visualViewport` gets shorter, and the page may
// be slid up under the address bar.
//   E2E_LOCAL_BASE_URL=http://localhost:3003 E2E_NO_SERVER=1 \
//     npx playwright test e2e/phone-web-editing.spec.ts --project=phone-webkit
// PHONE_WEB_SHOTS=<folder> keeps a picture of each state.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Browser, Page, TestInfo } from "@playwright/test";
import { expect, prepareContext, test } from "./fixtures/localShell";

const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const SCREEN = { width: 393, height: 740 };
const KEYBOARD = 336;

/** `visualViewport` as Safari's: `__kb(height, slid)` raises a keyboard of that height with the page slid up. */
function standInKeyboard() {
  const target = new EventTarget();
  let keyboard = 0;
  let slid = 0;
  const vv = {
    get height() { return window.innerHeight - keyboard; },
    get width() { return window.innerWidth; },
    get offsetTop() { return slid; },
    offsetLeft: 0, pageLeft: 0, scale: 1,
    get pageTop() { return slid; },
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
  };
  Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
  Object.assign(window, {
    __kb: (height: number, by = 0) => {
      const resized = height !== keyboard;
      keyboard = height;
      if (resized) target.dispatchEvent(new Event("resize"));
      // (Safari says it slid the page after it said the viewport is shorter.)
      if (slid !== by) {
        slid = by;
        target.dispatchEvent(new Event("scroll"));
      }
    },
  });
  // A finger is how this window is used, whatever the desktop engine answers.
  const real = window.matchMedia.bind(window);
  window.matchMedia = (q: string) => {
    const touch = /pointer: coarse|hover: none/.test(q);
    const mouse = /pointer: fine|hover: hover/.test(q);
    if (!touch && !mouse) return real(q);
    const list = real(q);
    return new Proxy(list, { get: (t, k) => (k === "matches" ? touch && !mouse : typeof t[k as keyof MediaQueryList] === "function" ? (t[k as keyof MediaQueryList] as () => void).bind(t) : t[k as keyof MediaQueryList]) });
  };
}

let n = 0;
async function phone(browser: Browser, info: TestInfo, size = SCREEN) {
  const context = await browser.newContext({ viewport: size, userAgent: SAFARI, hasTouch: true, deviceScaleFactor: 2 });
  await prepareContext(context, info, { libraryName: `phone-web-${Date.now()}-${n++}`, platform: "ios" });
  await context.addInitScript(standInKeyboard);
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await page.goto("/documents");
  const link = page.locator("main a[href^='/d/']", { hasText: /Trip Sketch/ }).first();
  await expect(link).toBeVisible({ timeout: 60_000 });
  await link.click();
  await expect(body(page)).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(700);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  return { context, page };
}

const body = (page: Page) => page.getByRole("textbox", { name: "Document body" });
const bar = (page: Page) => page.getByRole("toolbar", { name: "Writing tools" });
const floating = (page: Page) => page.getByRole("toolbar", { name: "Text formatting" });
const keyboard = (page: Page, height: number, slid = 0) => page.evaluate(([h, s]) => (window as unknown as { __kb: (h: number, s: number) => void }).__kb(h!, s!), [height, slid]);

async function shot(page: Page, name: string) {
  if (!process.env.PHONE_WEB_SHOTS) return;
  mkdirSync(process.env.PHONE_WEB_SHOTS, { recursive: true });
  await page.screenshot({ path: join(process.env.PHONE_WEB_SHOTS, `${name}.png`) });
}

/** Selects the first `chars` letters of the note's last long line, as the handles would. */
async function selectText(page: Page, chars = 12) {
  await page.evaluate((count) => {
    const lines = [...document.querySelectorAll<HTMLElement>(".fb-editor p")].filter((p) => (p.textContent ?? "").length > 30);
    const line = lines.at(-1)!;
    line.scrollIntoView({ block: "center" });
    const text = document.createTreeWalker(line, NodeFilter.SHOW_TEXT).nextNode()!;
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, Math.min(count, text.textContent!.length));
    const sel = getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
  }, chars);
  await page.waitForTimeout(250);
}

test("the bars and the line being written stay in sight over the keyboard, also when Safari slides the page @local @phone-web", async ({ browser }, info) => {
  test.setTimeout(180_000);
  const { context, page } = await phone(browser, info);
  await body(page).locator("p").last().click();
  for (const slid of [0, 180]) {
    await keyboard(page, KEYBOARD, slid);
    await page.waitForTimeout(400);
    const top = slid;
    const bottom = SCREEN.height - KEYBOARD + slid;
    const tools = (await bar(page).boundingBox())!;
    expect(tools.y + tools.height, `the writing bar sits on the keyboard (slid ${slid})`).toBeLessThanOrEqual(bottom);
    expect(tools.y + tools.height).toBeGreaterThan(bottom - 24);
    const back = (await page.getByRole("button", { name: "Back" }).first().boundingBox())!;
    expect(back.y, `Back is in sight (slid ${slid})`).toBeGreaterThanOrEqual(top);
    await page.keyboard.type("Typed at the end. ");
    await page.waitForTimeout(200);
    const caret = await page.evaluate(() => {
      const r = getSelection()!.getRangeAt(0).cloneRange();
      const rect = r.getClientRects()[0] ?? (r.startContainer.parentElement as HTMLElement).getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom };
    });
    expect(caret.bottom, `the caret is over the bar (slid ${slid})`).toBeLessThanOrEqual(tools.y + 1);
    expect(caret.top).toBeGreaterThan(top);
    await shot(page, `writing-slid-${slid}`);
  }
  await keyboard(page, 0);
  await page.waitForTimeout(200);
  await expect(page.locator("html")).not.toHaveAttribute("data-kb-fit", "");
  await context.close();
});

test("selected text: its formatting is in the bar, and nothing floats over the note @local @phone-web", async ({ browser }, info) => {
  test.setTimeout(180_000);
  const { context, page } = await phone(browser, info);
  await body(page).locator("p").last().click();
  await keyboard(page, KEYBOARD);
  await expect(bar(page).getByRole("button", { name: "Insert" })).toBeVisible();
  await selectText(page);
  await expect(bar(page).getByRole("button", { name: "Underline" })).toBeVisible();
  await expect(floating(page)).toHaveCount(0);
  await shot(page, "selected");
  const text = await page.evaluate(() => getSelection()!.toString());
  for (const [name, tag] of [["Bold", "strong"], ["Italic", "em"], ["Strikethrough", "s"]] as const) {
    const key = bar(page).getByRole("button", { name, exact: true });
    await key.tap();
    await expect(key).toHaveAttribute("aria-pressed", "true");
    await expect(body(page).locator(tag, { hasText: text.trim() }).first()).toBeVisible();
    // The words stay selected and the note keeps the keyboard.
    expect(await page.evaluate(() => getSelection()!.toString())).toBe(text);
    expect(await body(page).evaluate((el) => el === document.activeElement)).toBe(true);
  }
  await shot(page, "selected-formatted");
  // A caret again: the writing tools again.
  await page.evaluate(() => getSelection()!.collapseToEnd());
  await expect(bar(page).getByRole("button", { name: "Insert" })).toBeVisible();
  await context.close();
});

test("dragging a selection's start upward doesn't pull the note back to its end @local @phone-web", async ({ browser }, info) => {
  test.setTimeout(180_000);
  const { context, page } = await phone(browser, info);
  await body(page).locator("p").last().click();
  await page.keyboard.type("One.\nTwo.\nThree.\nFour.\nFive.\nSix.\nSeven.\nEight.\nNine.\nTen.\nEleven.\nTwelve.\nThirteen.\nFourteen.\nFifteen.\nSixteen.");
  await keyboard(page, KEYBOARD);
  await page.waitForTimeout(500);
  const scrolled = await page.evaluate(async () => {
    const lines = [...document.querySelectorAll<HTMLElement>(".fb-editor p")];
    const end = lines.at(-1)!;
    const start = lines.at(-15)!;
    const scroller = document.getElementById("doc-scroll")!;
    getSelection()!.setBaseAndExtent(end.firstChild!, 3, start.firstChild!, 0);
    // The person has scrolled up to the start handle.
    start.scrollIntoView({ block: "center" });
    const before = scroller.scrollTop;
    getSelection()!.setBaseAndExtent(end.firstChild!, 3, start.firstChild!, 1);
    await new Promise((r) => setTimeout(r, 400));
    return { before, after: scroller.scrollTop };
  });
  expect(Math.abs(scrolled.after - scrolled.before)).toBeLessThan(4);
  await context.close();
});
