import { expect, test } from "@playwright/test";
import { createWorkspace, newPerson, pick, switcher, switchTo, waitForSaved, noteMenuItem } from "./helpers";

test("copy a Personal note to a workspace and open the copy there", async ({ browser }) => {
  const { page } = await newPerson(browser, "Copier");
  await createWorkspace(page, "Acme Studio");
  await switchTo(page, "Personal");

  await page.getByRole("button", { name: "New note", exact: true }).first().click();
  await page.waitForURL(/\/d\/[0-9A-Z]{26}\?new=1/);
  const original = page.url().match(/\/d\/([0-9A-Z]{26})/)![1]!;
  await page.getByRole("textbox", { name: "Title" }).fill("Trip plan");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Pack the tent and the stove.");
  await waitForSaved(page);

  await page.getByRole("button", { name: "Document actions" }).click();
  await (await noteMenuItem(page, "Move or copy to workspace…")).click();
  const dialog = page.getByRole("dialog", { name: "Move or copy “Trip plan”" });
  await dialog.getByRole("radio", { name: "Copy" }).click();
  // Another place is picked to start with; Personal is where the note is now.
  const place = dialog.getByRole("combobox", { name: "Copy to" });
  await expect(place).toContainText("Acme Studio");
  await pick(place, "Personal (here)");
  await pick(place, "Acme Studio");
  await expect(dialog.getByRole("checkbox", { name: "Include sub-pages" })).toHaveAttribute("aria-checked", "true");
  await dialog.getByRole("button", { name: "Copy", exact: true }).click();

  const toast = page.getByRole("status").filter({ hasText: "Copied to Acme Studio" });
  await expect(toast).toBeVisible();
  await toast.getByRole("button", { name: "Open" }).click();

  // The copy opens in the workspace: a new note with the same content.
  await page.waitForURL((url) => /\/d\/[0-9A-Z]{26}/.test(url.pathname) && !url.pathname.includes(original));
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Trip plan");
  await expect(page.getByRole("textbox", { name: "Document body" })).toContainText("Pack the tent and the stove.");
  await expect(switcher(page)).toHaveAccessibleName("Acme Studio: Personal, workspaces and account");
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Document body" })).toContainText("Pack the tent and the stove.");

  // The original is still in Personal.
  await page.goto(page.url().replace(/\/d\/[0-9A-Z]{26}.*/, `/d/${original}`));
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Trip plan");
});

test("move a note, then a folder with its notes, to a workspace", async ({ browser }) => {
  const { page } = await newPerson(browser, "Mover");
  await createWorkspace(page, "Acme Studio");
  await switchTo(page, "Personal");

  await page.getByRole("button", { name: "New note", exact: true }).first().click();
  await page.waitForURL(/\/d\/[0-9A-Z]{26}\?new=1/);
  const id = page.url().match(/\/d\/([0-9A-Z]{26})/)![1]!;
  await page.getByRole("textbox", { name: "Title" }).fill("Trip plan");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Pack the tent and the stove.");
  await waitForSaved(page);

  await page.getByRole("button", { name: "Document actions" }).click();
  await (await noteMenuItem(page, "Move or copy to workspace…")).click();
  const dialog = page.getByRole("dialog", { name: "Move or copy “Trip plan”" });
  await expect(dialog.getByRole("radio", { name: "Move" })).toHaveAttribute("aria-checked", "true");
  await expect(dialog.getByRole("combobox", { name: "Move to" })).toContainText("Acme Studio");
  await dialog.getByRole("button", { name: "Move", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Moved to Acme Studio" })).toBeVisible();

  // The same note, still open, now in the workspace; it takes edits there.
  await expect(switcher(page)).toHaveAccessibleName("Acme Studio: Personal, workspaces and account");
  expect(page.url()).toContain(id);
  const body = page.getByRole("textbox", { name: "Document body" });
  await expect(body).toContainText("Pack the tent and the stove.");
  await body.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" And the map.");
  await waitForSaved(page);
  await page.reload();
  await expect(body).toContainText("Pack the tent and the stove. And the map.");

  // A folder of Personal, from its own page, with a note in it.
  await switchTo(page, "Personal");
  await page.goto(new URL("/folders", page.url()).href);
  await page.getByRole("button", { name: "New folder" }).first().click();
  const prompt = page.getByRole("dialog");
  await prompt.getByRole("textbox").fill("Client");
  await prompt.getByRole("button", { name: /Create/ }).click();
  await page.getByRole("link", { name: /Client/ }).first().click();
  await page.waitForURL(/\/folders\/[0-9A-Z]{26}/);
  const before = page.url();
  await page.getByRole("button", { name: "Folder options for Client" }).last().click();
  await page.getByRole("menuitem", { name: "New note in folder" }).click();
  await page.waitForURL(/\/d\/[0-9A-Z]{26}/);
  await page.getByRole("textbox", { name: "Title" }).fill("Brief");
  await waitForSaved(page);
  await page.goto(before);
  await page.getByRole("button", { name: "Folder options for Client" }).last().click();
  await page.getByRole("menuitem", { name: "Move or copy to workspace…" }).click();
  const folderDialog = page.getByRole("dialog", { name: "Move or copy “Client”" });
  await folderDialog.getByRole("button", { name: "Move", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Moved to Acme Studio" })).toBeVisible();
  await expect(switcher(page)).toHaveAccessibleName("Acme Studio: Personal, workspaces and account");
  await expect(page.getByText("Brief").first()).toBeVisible();
});
