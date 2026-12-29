// "Float this note" on the website, in Chrome's real Picture-in-Picture window and with the site's real headers: the
// note shows there and typing in it reaches the main window. (float-note.spec.ts covers the menus and the page itself
// on the shell's dev server, which sends no security headers.)
import { expect, test } from "@playwright/test";
import { newPerson, waitForSaved } from "./helpers";

test("a note floats in Chrome's always-on-top window, and edits there reach the main window", async ({ browser }) => {
  const { page } = await newPerson(browser, "Floating Person");
  await page.getByRole("button", { name: "New note", exact: true }).first().click();
  await page.waitForURL(/\/d\/[0-9A-Z]{26}/);
  const title = page.getByRole("textbox", { name: "Title" });
  await expect(title).toBeFocused();
  await title.fill("Floating plans");
  await page.keyboard.press("Enter");
  await page.keyboard.type("First line.");
  await waitForSaved(page);

  await page.getByRole("link", { name: "Floating plans" }).first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Float this note" }).click();

  const id = /\/d\/([0-9A-Z]{26})/.exec(page.url())![1]!;
  const floating = () => page.context().pages().flatMap((p) => p.frames()).find((f) => f.url().includes(`/float/${id}`));
  await expect.poll(() => Boolean(floating()), { timeout: 20_000 }).toBe(true);
  const note = floating()!;
  await expect(note.getByRole("textbox", { name: "Title" })).toHaveValue("Floating plans", { timeout: 30_000 });
  await expect(note.getByText("First line.")).toBeVisible();

  await note.getByText("First line.").click();
  await note.page().keyboard.press("End");
  await note.page().keyboard.type(" Written in the small window.");
  await expect(page.getByText("First line. Written in the small window.")).toBeVisible({ timeout: 20_000 });

  await note.getByRole("button", { name: "Close", exact: true }).click();
  await expect.poll(() => Boolean(floating())).toBe(false);
});
