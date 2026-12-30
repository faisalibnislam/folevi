import { crc32, deflateSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import { APP, completeOnboarding, confirmEmail, newPerson, signUp, uniqueEmail } from "./helpers";

// A valid 1×1 PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("Personal is not a workspace; profile pictures and team logos upload and remove", async ({ browser }) => {
  const { page } = await newPerson(browser, "Iris Identity");

  // Personal has no workspace settings (no name, no logo, no members): it's you.
  await page.goto(`${APP}/settings/workspace`);
  await expect(page.getByRole("heading", { name: "You're in Personal" })).toBeVisible();
  await expect(page.getByLabel("Workspace name", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/personal workspace/i)).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Settings sections" }).getByRole("link", { name: "Members" })).toHaveCount(0);

  // Profile picture: the initial until an image is uploaded.
  await page.goto(`${APP}/settings/account`);
  const avatar = page.getByRole("group", { name: "Profile picture" });
  await expect(avatar.locator("img")).toHaveCount(0);
  await expect(avatar.getByRole("button", { name: "Remove" })).toHaveCount(0);
  await avatar.getByLabel("Upload profile picture").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByRole("status").filter({ hasText: "Profile picture updated" })).toBeVisible({ timeout: 20_000 });
  await expect(avatar.locator("img")).toHaveAttribute("src", /\/files\/[0-9A-Z]{26}\?exp=\d+&sig=/);
  await expect(avatar.locator("img")).toHaveAttribute("alt", "");
  await avatar.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Profile picture removed" })).toBeVisible();
  await expect(avatar.locator("img")).toHaveCount(0);

  // Not an image: refused before uploading.
  await avatar.getByLabel("Upload profile picture").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.getByRole("alert").filter({ hasText: "Choose a PNG, JPEG, WebP or GIF image." })).toBeVisible();

  // A team workspace (created from Settings, where the Workspace group would be) can be renamed and gets a square logo.
  await page.goto(`${APP}/settings/workspace`);
  await page.getByRole("button", { name: "Create a workspace" }).last().click();
  await page.getByRole("dialog", { name: "New workspace" }).getByLabel("Workspace name").fill("Iris Studio");
  await page.getByRole("button", { name: "Create workspace" }).click();
  // Already on /settings/workspace, so wait for the dialog to close rather than for the URL.
  await expect(page.getByRole("dialog", { name: "New workspace" })).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings\/workspace$/);
  await expect(page.getByRole("heading", { name: "Workspace", exact: true, level: 2 })).toBeVisible();
  await expect(page.getByLabel("Workspace name", { exact: true })).toHaveValue("Iris Studio");
  await expect(page.getByLabel("Workspace name", { exact: true })).not.toHaveAttribute("readonly", "");
  const logo = page.getByRole("group", { name: "Workspace logo" });
  await logo.getByLabel("Upload workspace logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByRole("status").filter({ hasText: "Workspace logo updated" })).toBeVisible({ timeout: 20_000 });
  await expect(logo.locator("img")).toHaveAttribute("src", /\/files\/[0-9A-Z]{26}\?/);
  await logo.getByRole("button", { name: "Remove" }).click();
  await expect(logo.locator("img")).toHaveCount(0);
});

/** A picture as big as a real logo (over 4 KB), so it's made smaller in the browser first (lib/images/compress.ts). */
function realLogo(size = 256): Buffer {
  const rows = Buffer.concat(
    Array.from({ length: size }, (_, y) => Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: size }, (_, x) => [x & 255, y & 255, (x ^ y) & 255, 255]).flat())])),
  );
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", head), chunk("IDAT", deflateSync(rows, { level: 1 })), chunk("IEND", Buffer.alloc(0))]);
}

test("a workspace's logo and name change, and a connection that goes quiet is said rather than waited on", async ({ browser }) => {
  test.setTimeout(150_000);
  const page = await (await browser.newContext()).newPage();
  // Quiet: the connection stays open, but nothing gets through either way.
  let quiet = false;
  await page.routeWebSocket(/\/api\/[^/]+\/sync/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => (quiet ? undefined : server.send(m)));
    server.onMessage((m) => (quiet ? undefined : ws.send(m)));
  });
  const email = uniqueEmail();
  await signUp(page, { email, name: "Iris Identity" });
  await confirmEmail(page, email);
  await completeOnboarding(page);
  await page.goto(`${APP}/settings/workspace`);
  await page.getByRole("button", { name: "Create a workspace" }).last().click();
  await page.getByRole("dialog", { name: "New workspace" }).getByLabel("Workspace name").fill("Iris Studio");
  await page.getByRole("button", { name: "Create workspace" }).click();

  const logo = page.getByRole("group", { name: "Workspace logo" });
  const picture = { name: "logo.png", mimeType: "image/png", buffer: realLogo() };
  expect(picture.buffer.length).toBeGreaterThan(4096);
  await logo.getByLabel("Upload workspace logo").setInputFiles(picture);
  await expect(page.getByRole("status").filter({ hasText: "Workspace logo updated" })).toBeVisible({ timeout: 20_000 });
  const name = page.getByLabel("Workspace name", { exact: true });
  await name.fill("Iris Atelier");
  await page.getByRole("button", { name: "Rename" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Renamed" })).toBeVisible();

  quiet = true;
  const said = page.getByRole("alert").filter({ hasText: "Folevi didn't answer. Check your connection and try again." });
  await logo.getByLabel("Upload workspace logo").setInputFiles(picture);
  await expect(logo.getByRole("button", { name: "Uploading…" })).toBeDisabled();
  await expect(said.first()).toBeVisible({ timeout: 30_000 });
  await expect(logo.getByRole("button", { name: "Upload…" })).toBeEnabled();
  await name.fill("Iris Works");
  await page.getByRole("button", { name: "Rename" }).click();
  await expect(page.getByRole("button", { name: "Renaming…" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Rename", exact: true })).toBeEnabled({ timeout: 30_000 });
  await expect(name).toHaveValue("Iris Works");
});
