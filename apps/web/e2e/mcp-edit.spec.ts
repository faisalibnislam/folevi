import { createHash, randomBytes } from "node:crypto";
import { expect, request, test, type Page } from "@playwright/test";
import { APP, newPerson } from "./helpers";

// What a connected app may do since "Edit" and "Share" exist, as Claude would: an app registered before them asks for
// them, the person chooses on the consent screen, then it edits, deletes, restores and uploads; what it publishes
// opens only once the person accepts it in Changes.

const OLD = "notes:read notes:write tasks:read tasks:write offline_access";
const ALL = "notes:read notes:write notes:edit notes:share tasks:read tasks:write offline_access";
const REDIRECT = "http://127.0.0.1:47620/callback";

async function register(api: Awaited<ReturnType<typeof request.newContext>>, name: string) {
  const reg = await api.post(`${APP}/api/auth/oauth2/register`, { data: { client_name: name, redirect_uris: [REDIRECT], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], scope: OLD } });
  expect(reg.ok()).toBe(true);
  return ((await reg.json()) as { client_id: string }).client_id;
}

/** Opens the consent screen for `scope`; `allow` presses Allow and trades the code for a token. */
async function authorize(page: Page, api: Awaited<ReturnType<typeof request.newContext>>, clientId: string, scope: string) {
  const { resource } = (await (await api.get(`${APP}/.well-known/oauth-protected-resource/mcp`)).json()) as { resource: string };
  const verifier = randomBytes(32).toString("base64url");
  const url = new URL(`${APP}/api/auth/oauth2/authorize`);
  const query = { response_type: "code", client_id: clientId, redirect_uri: REDIRECT, scope, state: "s", code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", resource };
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  await page.goto(url.toString());
  await page.waitForURL(/\/oauth\/consent\?/);
  await expect(page.getByRole("button", { name: "Allow" })).toBeEnabled();
  return async () => {
    const back = page.waitForRequest((r) => r.url().startsWith(REDIRECT));
    await page.getByRole("button", { name: "Allow" }).click();
    const code = new URL((await back).url()).searchParams.get("code")!;
    const res = await api.post(`${APP}/api/auth/oauth2/token`, { form: { grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier, resource } });
    expect(res.status(), await res.text()).toBe(200);
    return ((await res.json()) as { access_token: string }).access_token;
  };
}

function tools(api: Awaited<ReturnType<typeof request.newContext>>, token: string) {
  let id = 0;
  return async (name: string, args: Record<string, unknown>) => {
    const res = await api.post(`${APP}/mcp`, { headers: { authorization: `Bearer ${token}`, "mcp-protocol-version": "2025-06-18" }, data: { jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name, arguments: args } } });
    const body = (await res.json()) as { result?: { isError?: boolean; structuredContent: Record<string, unknown>; content: { text: string }[] }; error?: { message: string } };
    expect(body.result?.isError, `${name}: ${body.result?.content[0]?.text ?? body.error?.message}`).toBeFalsy();
    return body.result!.structuredContent;
  };
}

test("an app connected before can be given Edit and Share, and does what it was allowed", async ({ browser }) => {
  const { page } = await newPerson(browser, "Editing Person");
  const api = await request.newContext();
  const clientId = await register(api, "Old Assistant");
  await (await authorize(page, api, clientId, OLD))();

  // Reconnecting, it asks for what came later: Edit is ticked, Share never is.
  const allow = await authorize(page, api, clientId, ALL);
  const edit = page.getByRole("checkbox", { name: /Edit, organize and delete notes/ });
  const share = page.getByRole("checkbox", { name: /Publish notes and invite people/ });
  await expect(edit).toBeChecked();
  await expect(share).not.toBeChecked();
  // "Only add new things" rules both out, and gives them back.
  await page.getByRole("switch", { name: "Only add new things" }).click();
  await expect(edit).not.toBeChecked();
  await expect(edit).toBeDisabled();
  await page.getByRole("switch", { name: "Only add new things" }).click();
  await expect(edit).toBeChecked();
  await share.click();
  await expect(share).toBeChecked();
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/consent.png`, fullPage: true });
  const tool = tools(api, await allow());

  const { noteId } = (await tool("create_note", { title: "Trip plan", markdown: "Leave on Monday.\n\nPack light.\n\n- [ ] Book the hotel" })) as { noteId: string };
  await tool("edit_note", { noteId, edits: [{ action: "replace_text", find: "Monday", replace: "**Tuesday**" }] });
  await page.goto(`${APP}/d/${noteId}`);
  await expect(page.getByText("Leave on Tuesday.")).toBeVisible();

  // Edited while the person has the note open: it shows without a reload.
  const { version } = (await tool("get_note", { noteId })) as { version: string };
  await tool("rewrite_note", { noteId, version, markdown: "Leave on **Tuesday**.\n\nPack very light.\n\n- [ ] Book the hotel\n- [ ] Buy tickets" });
  await expect(page.getByText("Pack very light.")).toBeVisible();
  await expect(page.getByText("Buy tickets")).toBeVisible();

  const { folderId } = (await tool("create_folder", { name: "Travel" })) as { folderId: string };
  await tool("update_note", { noteId, folderId, title: "Trip to Rome", addTags: ["travel"] });
  await tool("delete_note", { noteId });
  await tool("restore_note", { noteId });

  // A picture, sent straight to storage.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const up = (await tool("start_upload", { noteId, filename: "dot.png", size: png.length, mimeType: "image/png" })) as { uploadId: string; uploadUrl: string };
  const sent = await api.post(up.uploadUrl, { headers: { "content-type": "image/png" }, data: png });
  expect(sent.ok()).toBe(true);
  const { storageId } = (await sent.json()) as { storageId: string };
  await tool("finish_upload", { noteId, uploadId: up.uploadId, storageId, alt: "A dot" });
  await page.goto(`${APP}/d/${noteId}`);
  await expect(page.getByRole("img", { name: "A dot" })).toBeVisible();

  // Publishing waits: the link opens nothing until it's accepted in Changes.
  const { publicUrl } = (await tool("publish_note", { noteId })) as { publicUrl: string };
  const stranger = await (await browser.newContext()).newPage();
  const link = `${APP}${new URL(publicUrl).pathname}`;
  await stranger.goto(link);
  await expect(stranger.getByText("Pack very light.")).toHaveCount(0);
  await page.goto(`${APP}/changes`);
  const card = page.getByRole("article").filter({ hasText: "Publish this note to the web" });
  await expect(card).toContainText("Trip to Rome");
  await expect(card).toContainText("Old Assistant");
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/changes-publish.png` });
  await card.getByRole("button", { name: "Publish" }).click();
  await expect(card).toHaveCount(0);
  await stranger.goto(link);
  await expect(stranger.getByText("Pack very light.")).toBeVisible();
});

test("asked to review first, edits and deletions wait in Changes with what goes and what comes", async ({ browser }) => {
  const { page } = await newPerson(browser, "Careful Person");
  const api = await request.newContext();
  const tool = tools(api, await (await authorize(page, api, await register(api, "Assistant"), ALL))());
  const { noteId } = (await tool("create_note", { title: "Budget", markdown: "Rent is 900.\n\nFood is 300." })) as { noteId: string };
  await page.goto(`${APP}/settings/connected-apps`);
  await page.getByRole("switch", { name: "Ask me before changes are made to existing notes" }).click();
  await expect(page.getByText("Apps will ask before changing your notes")).toBeVisible();
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/settings.png`, fullPage: true });

  expect(await tool("edit_note", { noteId, edits: [{ action: "replace_text", find: "900", replace: "950" }] })).toMatchObject({ proposed: true });
  expect(await tool("delete_note", { noteId })).toMatchObject({ proposed: true });
  await page.goto(`${APP}/changes`);
  const edit = page.getByRole("article").filter({ hasText: "Change 1 line" });
  await expect(edit).toContainText("Rent is 900.");
  await expect(edit).toContainText("Rent is 950.");
  const trash = page.getByRole("article").filter({ hasText: "Move this note to Trash" });
  await expect(trash.getByRole("button", { name: "Move to Trash" })).toBeVisible();
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/changes-edit.png` });
  await trash.getByRole("button", { name: "Reject" }).click();
  await edit.getByRole("button", { name: "Accept" }).click();
  await expect(page.getByRole("article").filter({ hasText: "Budget" }).filter({ hasText: "proposed this" })).toHaveCount(0);
  await page.goto(`${APP}/d/${noteId}`);
  await expect(page.getByText("Rent is 950.")).toBeVisible();
});
