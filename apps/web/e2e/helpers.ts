import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, type APIRequestContext, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { TOTP } from "otpauth";

export const APP = process.env.E2E_BASE_URL ?? "http://app.localhost:3000";
/** The marketing site: the app's host without "app." (src/proxy.ts), on the same server. */
export const SITE = (process.env.E2E_SITE_URL ?? APP.replace("://app.", "://")).replace(/\/$/, "");
export const PASSWORD = "quiet folio test password";
const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));

function envFileValue(path: string, key: string): string | undefined {
  if (!existsSync(path)) return undefined;
  const match = new RegExp(`^${key}=(\\S+)`, "m").exec(readFileSync(path, "utf8"));
  return match?.[1];
}

/**
 * The Convex deployment URL the web app talks to: the environment first, then apps/web/.env.local (what the
 * Next dev server reads), then the root .env.local that `convex dev` writes. Defaults to the local backend's
 * usual port.
 */
export function convexUrl(): string {
  return (
    process.env.NEXT_PUBLIC_CONVEX_URL ||
    process.env.CONVEX_URL ||
    envFileValue(`${REPO_ROOT}apps/web/.env.local`, "NEXT_PUBLIC_CONVEX_URL") ||
    envFileValue(`${REPO_ROOT}.env.local`, "CONVEX_URL") ||
    "http://127.0.0.1:3210"
  );
}

export function uniqueEmail(prefix = "e2e"): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
}

/** Current 6-digit code for an authenticator secret (what an authenticator app would show). */
export function totpCode(secret: string): string {
  return new TOTP({ secret: secret.replace(/\s/g, ""), digits: 6, period: 30 }).generate();
}

export interface Account {
  email: string;
  name: string;
  password: string;
  totpSecret: string;
  backupCodes: string[];
}

/** Picks `date` (YYYY-MM-DD) in a Folevi calendar shown inside `scope`, moving month by month to it. */
export async function pickDate(scope: Locator, date: string) {
  for (let i = 0; i < 48; i++) {
    const cell = scope.locator(`[data-date="${date}"]`);
    if (await cell.count()) {
      await cell.first().click();
      return;
    }
    const middle = (await scope.locator("[data-date]").nth(15).getAttribute("data-date")) ?? "";
    await scope.getByRole("button", { name: date < middle ? "Previous month" : "Next month" }).click();
  }
  throw new Error(`no ${date} in the calendar`);
}

/** Latest identity email of a kind for an address, from the development mailbox (non-production only). */
/**
 * The development backend writes links for app.localhost:3000. Run against a second dev server (another
 * port, while 3000 is busy, or other hosts such as app.folevi.localhost), a link opens on that server instead,
 * and so does where it returns to.
 */
function onThisServer(raw: string): string {
  const app = new URL(APP);
  const here = (u: URL) => {
    if (u.hostname !== app.hostname && u.hostname !== "app.localhost") return;
    u.hostname = app.hostname;
    u.port = app.port;
  };
  const link = new URL(raw);
  here(link);
  for (const key of ["callbackURL", "redirectTo"]) {
    const inner = link.searchParams.get(key);
    if (inner && /^https?:/.test(inner)) {
      const u = new URL(inner);
      here(u);
      link.searchParams.set(key, u.toString());
    }
  }
  return link.toString();
}

export async function mailboxLink(request: APIRequestContext, email: string, key: "auth_verify_email" | "auth_password_reset"): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const res = await request.get(`${APP}/api/dev/mailbox?to=${encodeURIComponent(email)}`);
    const { messages } = (await res.json()) as { messages: { key: string; actionUrl: string }[] };
    const hit = messages.find((m) => m.key === key);
    if (hit) return onThisServer(hit.actionUrl);
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no ${key} email for ${email}`);
}

/**
 * Where an email's link lands, on this server: the backend redirects to its own SITE_URL (the reset link
 * goes to app.localhost:3000/reset-password?token=...), so each redirect is followed here and moved over.
 */
export async function landingUrl(request: APIRequestContext, link: string): Promise<string> {
  let url = link;
  for (let i = 0; i < 5; i++) {
    const res = await request.get(url, { maxRedirects: 0 });
    const to = res.headers()["location"];
    if (res.status() < 300 || res.status() >= 400 || !to) return url;
    url = onThisServer(new URL(to, url).toString());
  }
  return url;
}

/** Fills and submits the sign-up form; ends on "Check your inbox". */
export async function signUp(page: Page, opts: { email: string; name: string; password?: string }) {
  await page.goto(`${APP}/signup`);
  await page.getByLabel("Your name").fill(opts.name);
  await page.getByLabel("Email").fill(opts.email);
  await page.getByLabel("Password", { exact: true }).fill(opts.password ?? PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible({ timeout: 20_000 });
}

/** Opens the emailed confirmation link; the person is signed in and lands in the app. */
export async function confirmEmail(page: Page, email: string) {
  await page.goto(await mailboxLink(page.context().request, email, "auth_verify_email"));
  await page.waitForURL((url) => url.host.startsWith("app.") && !/^\/(signin|signup|verify-email|two-factor|api)/.test(url.pathname), { timeout: 20_000 });
}

/**
 * Turns on (optional) two-step verification: password → scan → code → backup codes, then continues.
 * Opens the setup page itself unless `opts.onPage` says it's already showing.
 */
export async function enrollTwoFactor(page: Page, opts: { password?: string; onPage?: boolean } = {}): Promise<{ totpSecret: string; backupCodes: string[] }> {
  if (!opts.onPage) await page.goto(`${APP}/two-factor/setup?returnTo=${encodeURIComponent("/documents")}`);
  await page.getByLabel("Password", { exact: true }).fill(opts.password ?? PASSWORD);
  await page.getByRole("button", { name: "Continue" }).click();
  const totpSecret = ((await page.getByTestId("totp-secret").textContent({ timeout: 20_000 })) ?? "").replace(/\s/g, "");
  await page.getByLabel("6-digit code").fill(totpCode(totpSecret));
  await page.getByRole("button", { name: "Turn on two-step verification" }).click();
  await expect(page.getByRole("heading", { name: "Save your backup codes" })).toBeVisible({ timeout: 20_000 });
  const backupCodes = (await page.getByRole("list", { name: "Backup codes" }).locator("li").allTextContents()).map((c) => c.trim());
  await page.getByRole("checkbox", { name: /I saved these codes/ }).check();
  await page.getByRole("button", { name: "Continue to Folevi" }).click();
  return { totpSecret, backupCodes };
}

/** A brand-new, verified account with two-step verification turned on, signed in on `context`. */
export async function createAccount(context: BrowserContext, opts: { name?: string; email?: string } = {}): Promise<{ page: Page; account: Account }> {
  const page = await context.newPage();
  const email = opts.email ?? uniqueEmail();
  const name = opts.name ?? "Test Person";
  await signUp(page, { email, name });
  await confirmEmail(page, email);
  const { totpSecret, backupCodes } = await enrollTwoFactor(page);
  await page.waitForURL(/\/documents/, { timeout: 20_000 });
  return { page, account: { email, name, password: PASSWORD, totpSecret, backupCodes } };
}

/** Signs an existing account in on `context` (password + authenticator code). */
export async function signIn(context: BrowserContext, account: Pick<Account, "email" | "password" | "totpSecret">, opts: { trustDevice?: boolean; returnTo?: string } = {}): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`${APP}/signin${opts.returnTo ? `?returnTo=${encodeURIComponent(opts.returnTo)}` : ""}`);
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(/\/two-factor(\?|$)/, { timeout: 20_000 });
  // Avoid reusing a code in the same 30-second window as a previous verification for this account.
  await page.getByLabel("6-digit code").fill(totpCode(account.totpSecret));
  if (opts.trustDevice) await page.getByRole("checkbox", { name: /Trust this device/ }).check();
  await page.getByRole("button", { name: "Verify" }).click();
  await page.waitForURL((url) => !/\/(signin|two-factor)/.test(url.pathname), { timeout: 20_000 });
  return page;
}

/** Skips onboarding's choices (nothing is added or changed) and opens the Welcome document. */
export async function completeOnboarding(page: Page) {
  await page.getByRole("button", { name: "Skip setup" }).click({ timeout: 30_000 });
  await page.getByRole("button", { name: "Open “Welcome to Folevi”" }).click();
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Welcome to Folevi");
}

/**
 * Signs up a brand-new person (verified email + 2FA), completes onboarding; lands on the Welcome document
 * in their Personal (no workspaces yet; Personal is not a workspace).
 */
export async function newPerson(browser: Browser, name = "Test Person"): Promise<{ context: BrowserContext; page: Page; email: string; account: Account }> {
  const context = await browser.newContext();
  const { page, account } = await createAccount(context, { name });
  await completeOnboarding(page);
  return { context, page, email: account.email, account };
}

/** The switcher at the bottom of the sidebar (Personal, your workspaces, and account items). */
export function switcher(page: Page): Locator {
  return page.getByRole("navigation", { name: "Folio" }).getByRole("button", { name: /: Personal, workspaces and account$/ });
}

/** Opens the switcher and picks Personal, or the workspace called `name`. */
export async function switchTo(page: Page, name: "Personal" | (string & {})) {
  await showFolders(page);
  await switcher(page).click();
  await page.getByRole("menuitemradio", { name, exact: true }).click();
  await expect(switcher(page)).toHaveAccessibleName(`${name}: Personal, workspaces and account`);
}

/** Creates a team workspace from the switcher and switches to it. */
export async function createWorkspace(page: Page, name: string) {
  await showFolders(page);
  await switcher(page).click();
  await page.getByRole("menuitem", { name: "New workspace…" }).click();
  await page.getByRole("dialog", { name: "New workspace" }).getByLabel("Workspace name").fill(name);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(switcher(page)).toHaveAccessibleName(`${name}: Personal, workspaces and account`);
}

/** Grants a platform role on the local (non-production) deployment via the Convex CLI. */
export function grantPlatformRole(email: string, role: "super_admin" | "support_admin" | "ops_admin" = "super_admin") {
  execFileSync("npx", ["convex", "run", "testSupport:grantPlatformRole", JSON.stringify({ email, role })], {
    cwd: REPO_ROOT,
    stdio: "ignore",
    timeout: 60_000,
    env: { ...process.env, CONVEX_AGENT_MODE: process.env.CONVEX_AGENT_MODE ?? "anonymous" },
  });
}

/** Ends an account's Pro trial on the local deployment (so Free's limits apply). */
export function endTrial(email: string) {
  execFileSync("npx", ["convex", "run", "testSupport:endTrial", JSON.stringify({ email })], {
    cwd: REPO_ROOT,
    stdio: "ignore",
    timeout: 60_000,
    env: { ...process.env, CONVEX_AGENT_MODE: process.env.CONVEX_AGENT_MODE ?? "anonymous" },
  });
}

/** Subscribes an account to a calendar with the given iCalendar text, as if fetched (local deployment only). */
export function seedExternalCalendar(email: string, name: string, color: string, ics: string) {
  execFileSync("npx", ["convex", "run", "testSupport:seedExternalCalendar", JSON.stringify({ email, name, color, ics })], {
    cwd: REPO_ROOT,
    stdio: "ignore",
    timeout: 60_000,
    env: { ...process.env, CONVEX_AGENT_MODE: process.env.CONVEX_AGENT_MODE ?? "anonymous" },
  });
}

/**
 * Opens a canvas block at a phone's width. There the phone layout draws it as a card (PhoneCanvasCover) that opens
 * the full canvas ("Open Flowchart"); a card squeezed in a wider window offers "Open canvas" instead.
 */
export async function openCanvasOnPhone(page: Page, name: string) {
  const open = page.getByRole("button", { name: new RegExp(`^Open (canvas|${name})`) }).first();
  await open.click();
}

/**
 * Waits until `target` has stopped moving and is wholly on screen: a phone sheet springs up from below, and a
 * click made while it's still rising lands where the button was a moment ago.
 */
export async function untilSettled(target: Locator) {
  await expect
    .poll(async () => {
      const a = await target.boundingBox();
      await target.page().waitForTimeout(120);
      const b = await target.boundingBox();
      const h = target.page().viewportSize()?.height ?? Infinity;
      return Boolean(a && b && a.y === b.y && a.x === b.x && b.y + b.height <= h);
    })
    .toBe(true);
}

export async function waitForSaved(page: Page) {
  // (At a phone's width the phone layout shows its own save status, sync-status-touch, with the same states.)
  await expect(page.getByTestId("sync-status").or(page.getByTestId("sync-status-touch")).first()).toHaveAttribute("data-status", "saved", { timeout: 20_000 });
}

/**
 * Pages show their own sidebar (contents, tasks, attachments, find). Tests that drive the app navigation
 * from a page switch the left sidebar to the folders view, as a person would from the sidebar menu.
 */
export async function showFolders(page: Page) {
  // The Folders / Document choice only exists on notes; elsewhere the sidebar already shows folders.
  if (!/\/d\/[0-9A-Z]{26}/.test(page.url())) return;
  await page.getByRole("button", { name: "Sidebar", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "Show folders" }).click();
  await expect(page.getByRole("navigation", { name: "Folio" })).toBeVisible();
}

/** Seeds demo folders, tags and notes for an account on the local (non-production) deployment. */
export function seedDemo(email: string, counts: { notes: number; folders: number; tags: number }) {
  execFileSync("npx", ["convex", "run", "testSupport:seedDemoContent", JSON.stringify({ email, ...counts })], {
    cwd: REPO_ROOT,
    stdio: "ignore",
    timeout: 60_000,
    env: { ...process.env, CONVEX_AGENT_MODE: process.env.CONVEX_AGENT_MODE ?? "anonymous" },
  });
}

/** Where the note's "…" menu keeps its items (components/doc/noteMenu.tsx): the submenu each is in. */
const NOTE_MENU_GROUPS: Record<string, string> = {
  "Related notes": "Connections",
  "Foli DNA": "Connections",
  "Version history…": "History",
  "Show editors": "History",
  "Hide editors": "History",
  "Move…": "Move and copy",
  "Move or copy to workspace…": "Move and copy",
  Duplicate: "Move and copy",
  "Move to another place…": "Move and copy",
  "Move to the Vault…": "Move and copy",
  "Export…": "Share and export",
  Present: "Share and export",
  "Save as template": "Share and export",
  "Mute comment notifications": "Note settings",
  "Unmute comment notifications": "Note settings",
  "Follow comments": "Note settings",
  "Unfollow comments": "Note settings",
  "Always fully encrypted": "Note settings",
};

/**
 * An item of the note's "…" menu, which is open: its submenu opened first when it's in one (a submenu with only
 * that item available shows it in the menu itself).
 */
export async function noteMenuItem(page: Page, name: string, role: "menuitem" | "menuitemcheckbox" = "menuitem"): Promise<Locator> {
  const menu = page.getByRole("menu", { name: "Document actions" });
  await expect(menu).toBeVisible();
  const group = NOTE_MENU_GROUPS[name];
  if (group) {
    const row = menu.getByRole("menuitem", { name: group, exact: true });
    if ((await row.count()) && (await row.getAttribute("aria-expanded")) !== "true") await row.click();
  }
  return page.getByRole(role, { name, exact: true });
}

/** Opens a page tool (Insert, Format, Style, Info) from the dock at the bottom of the note; returns its panel. */
export async function openTool(page: Page, name: "Insert" | "Format" | "Style" | "Info") {
  // Insert, Format and Style are on the floating bar; Info is in the page's "…" menu. Each opens in the right sidebar.
  if (name === "Info") {
    await page.getByRole("group", { name: "Page" }).getByRole("button", { name: "Document actions" }).click();
    await page.getByRole("menuitem", { name: "Info" }).click();
  } else {
    const button = page.getByRole("toolbar", { name: "Page tools" }).getByRole("button", { name, exact: true });
    if ((await button.getAttribute("aria-pressed")) !== "true") await button.click();
  }
  const panel = page.getByRole("region", { name, exact: true });
  await expect(panel).toBeVisible();
  return panel;
}

/**
 * The note's tools panel, closed (it stays closed from note to note). A note opens with it, on Foli AI, and a
 * canvas block beside it gets the narrower, compact layout (colours and less used tools behind a button): for
 * tests of a block at the note's full width. Call it before the keyboard goes to the note, since closing the
 * panel hands focus to the floating bar.
 */
export async function closeToolsPanel(page: Page) {
  const panel = page.locator("#document-inspector");
  await expect(page.getByRole("toolbar", { name: "Page tools" })).toBeVisible({ timeout: 30_000 });
  await panel.waitFor({ state: "visible", timeout: 5_000 }).catch(() => undefined);
  if (await panel.isVisible()) await page.getByRole("toolbar", { name: "Page tools" }).locator('button[aria-pressed="true"]').first().click();
  await expect(panel).toBeHidden();
}

/**
 * The note's Foli AI panel, open: a note opens with it (since 18 November 2026), so the floating bar's Foli AI
 * button is pressed only when the panel isn't showing already (pressing it again would close it). `byHand`
 * closes a panel that came up with the note first, for a test of what opening it from the button does (the
 * composer takes the keyboard, focus goes back to the button when it closes).
 */
export async function openFoliAi(page: Page, o: { byHand?: boolean } = {}) {
  const button = page.getByRole("toolbar", { name: "Page tools" }).getByRole("button", { name: "Foli AI", exact: true });
  await expect(button).toBeVisible({ timeout: 30_000 });
  const showing = (await button.getAttribute("aria-pressed")) === "true";
  if (showing && o.byHand) {
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "false");
  }
  if (!showing || o.byHand) await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
}

/** Opens a page's Share dialog (the Share or Shared button on the floating bar). */
export async function openShare(page: Page) {
  await page.getByRole("group", { name: "Page" }).getByRole("button", { name: /^Share/ }).click();
}

/** Chooses an option in one of Folevi's dropdowns (the custom Select: a combobox with a listbox). */
export async function pick(combobox: Locator, option: string) {
  await combobox.click();
  await expect(combobox).toHaveAttribute("aria-expanded", "true");
  const list = combobox.page().locator(`[id="${await combobox.getAttribute("aria-controls")}"]`);
  await list.getByRole("option", { name: option, exact: true }).click();
  await expect(combobox).toHaveAttribute("aria-expanded", "false");
}

/**
 * Waits until nothing on the page is animating (CSS animations and colour transitions included), so an
 * accessibility scan measures final colours, not a frame mid-fade. Slow CI machines need more than a
 * fixed pause.
 */
export async function settle(page: Page, timeout = 10_000) {
  await page
    .waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity), undefined, { timeout })
    .catch(() => undefined);
}

/**
 * Opens the sidebar's More section if it's closed (lib/app/sidebarLayout.ts: Shared with Me, Changes and Templates
 * start under it), so their links can be clicked.
 */
export async function openMore(scope: Page | Locator) {
  const page = "goto" in scope ? scope : scope.page();
  const toggle = page.getByRole("navigation", { name: "Folio" }).getByRole("button", { name: "More", exact: true });
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

/**
 * What a screen reader says for each of these bulleted lines ("Bullet", "Bullet, level 2"). The words are the
 * alternative text of the dot editor.css draws, so they are no part of the line's text.
 */
export function spokenBullets(lines: Locator): Promise<string[]> {
  return lines.evaluateAll((els) => els.map((el) => /\/ "(.*), "$/.exec(getComputedStyle(el, "::before").content)?.[1] ?? ""));
}
