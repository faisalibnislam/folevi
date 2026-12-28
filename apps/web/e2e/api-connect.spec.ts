import { createHash, randomBytes } from "node:crypto";
import { expect, request, test } from "@playwright/test";
import { APP, newPerson } from "./helpers";

// Another product connecting to the REST API: Connect there, Allow here, no token to paste. It registers itself, asks
// for the REST API with the least it needs (whose account, and new folders), and the person can leave folders out.
test("an app connects to the REST API with Allow, renews its access and gives it back", async ({ browser }) => {
  const { page } = await newPerson(browser, "Connecting Person");
  const app = await request.newContext();

  // Discovery, from the API's own 401.
  const unauth = await app.get(`${APP}/api/v1/me`, { failOnStatusCode: false });
  expect(unauth.status()).toBe(401);
  expect(unauth.headers()["www-authenticate"]).toContain("/.well-known/oauth-protected-resource/api/v1");
  const doc = await (await app.get(`${APP}/.well-known/oauth-protected-resource/api/v1`)).json();
  expect(doc.resource).toMatch(/\/api\/v1$/);
  const server = await (await app.get(`${APP}/.well-known/oauth-authorization-server`)).json();
  const resource = (doc.resource as string).replace(new URL(APP).origin, new URL(server.issuer as string).origin);

  const redirectUri = "http://localhost:47621/connected";
  const reg = await app.post(`${APP}/api/auth/oauth2/register`, { data: { client_name: "Another Product", redirect_uris: ["https://other.example/connected", redirectUri], token_endpoint_auth_method: "none" } });
  expect(reg.status(), await reg.text()).toBe(201);
  const { client_id } = await reg.json();

  /** Opens the Allow page, lets the test change what's ticked, presses Allow and trades the code for tokens. */
  const connect = async (choose: () => Promise<void>) => {
    const verifier = randomBytes(32).toString("base64url");
    const authorize = new URL(`${APP}/api/auth/oauth2/authorize`);
    const asked = { response_type: "code", client_id, redirect_uri: redirectUri, scope: "account:read folders:create offline_access", state: "s1", code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", resource };
    for (const [k, v] of Object.entries(asked)) authorize.searchParams.set(k, v);
    await page.goto(authorize.toString());
    await page.waitForURL(/\/oauth\/consent\?/);
    await expect(page.getByRole("heading", { name: "Connect Another Product to Folevi" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "See your name" })).toBeDisabled();
    await expect(page.getByRole("checkbox", { name: "Search and read your notes" })).toHaveCount(0);
    await choose();
    const back = page.waitForRequest((r) => r.url().startsWith(redirectUri));
    await page.getByRole("button", { name: "Allow" }).click();
    const answer = new URL((await back).url()).searchParams;
    expect(answer.get("state")).toBe("s1");
    expect(answer.get("iss")).toBe(server.issuer);
    const trade = () => app.post(`${APP}/api/auth/oauth2/token`, { form: { grant_type: "authorization_code", code: answer.get("code")!, redirect_uri: redirectUri, client_id, code_verifier: verifier, resource }, failOnStatusCode: false });
    const res = await trade();
    expect(res.status(), await res.text()).toBe(200);
    return { tokens: await res.json(), trade };
  };
  const as = (bearer: string) => ({ authorization: `Bearer ${bearer}` });
  const me = (bearer: string) => app.get(`${APP}/api/v1/me`, { headers: as(bearer), failOnStatusCode: false });
  const folder = (bearer: string, name: string) => app.post(`${APP}/api/v1/folders`, { headers: as(bearer), data: { name }, failOnStatusCode: false });

  // Folders left out: it still connects, and only knows whose account it is.
  const less = (await connect(async () => await page.getByRole("checkbox", { name: "Create folders" }).click())).tokens;
  expect(less.scope.split(" ").sort()).toEqual(["account:read", "offline_access"]);
  expect((await (await me(less.access_token)).json()).name).toBe("Connecting Person");
  expect((await folder(less.access_token, "No")).status()).toBe(403);

  // Connected again with folders.
  const { tokens } = await connect(async () => {});
  expect(tokens.expires_in).toBe(3600);
  expect((await folder(tokens.access_token, "From another product")).status()).toBe(201);
  expect((await app.get(`${APP}/api/v1/notes`, { headers: as(tokens.access_token), failOnStatusCode: false })).status()).toBe(403);
  // Not a token for the MCP server.
  expect((await app.post(`${APP}/mcp`, { headers: as(tokens.access_token), data: { jsonrpc: "2.0", id: 1, method: "tools/list" }, failOnStatusCode: false })).status()).toBe(401);

  // Renewed: a new refresh token each time, still for the REST API.
  const renewed = await app.post(`${APP}/api/auth/oauth2/token`, { form: { grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id } });
  expect(renewed.status(), await renewed.text()).toBe(200);
  const next = await renewed.json();
  expect(next.refresh_token).not.toBe(tokens.refresh_token);
  expect((await me(next.access_token)).status()).toBe(200);

  await page.goto(`${APP}/settings/connected-apps`);
  await expect(page.getByRole("listitem", { name: "Another Product" })).toContainText("Sees your name and creates folders in Personal");

  // Given back by the app (RFC 7009).
  const revoked = await app.post(`${APP}/api/auth/oauth2/revoke`, { form: { token: next.refresh_token, client_id }, failOnStatusCode: false });
  expect(revoked.status(), await revoked.text()).toBe(200);
  expect((await me(next.access_token)).status()).toBe(401);
  const dead = await app.post(`${APP}/api/auth/oauth2/token`, { form: { grant_type: "refresh_token", refresh_token: next.refresh_token, client_id }, failOnStatusCode: false });
  expect(dead.status()).toBe(400);
  await app.dispose();
});
