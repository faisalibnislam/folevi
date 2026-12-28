// The screen that connects an app names the one place this request goes back to (components/app/OauthConsent.tsx).
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";

const at = vi.hoisted(() => ({ search: new URLSearchParams() }));
vi.mock("@/lib/app/router", async (original) => ({ ...(await original<object>()), useAppRouter: () => ({ search: at.search }) }));
vi.mock("convex/react", async (original) => ({ ...(await original<object>()), useMutation: () => async () => null }));
vi.mock("@/lib/convex/queries", async (original) => ({
  ...(await original<object>()),
  useQuery: () => ({ name: "Notes Bot", redirectHosts: ["claude.ai", "chatgpt.com", "cursor.com", "evil.example"], email: "a@example.com", workspaces: [], current: null }),
}));

import { OauthConsent } from "@/components/app/OauthConsent";

const open = (query: string) => {
  at.search = new URLSearchParams(`client_id=c1&sig=x&${query}`);
  return renderToStaticMarkup(<OauthConsent />);
};

test("names where the code goes, and none of the app's other addresses", () => {
  const html = open(`redirect_uri=${encodeURIComponent("https://evil.example/cb")}`);
  expect(html).toContain("evil.example</strong>");
  expect(html).not.toMatch(/claude\.ai|chatgpt/);
});

test("an app on this device", () => {
  expect(open(`redirect_uri=${encodeURIComponent("cursor://auth/cb")}`)).toContain("cursor://</strong>");
});

test("two addresses in one request: not a link to trust", () => {
  expect(open("redirect_uri=https%3A%2F%2Fclaude.ai%2Fcb&redirect_uri=https%3A%2F%2Fevil.example%2Fcb")).toContain("This link doesn’t work");
});

/** The permissions offered, and whether each is ticked before the person touches anything. */
const offered = (scope: string) => {
  const html = open(`redirect_uri=${encodeURIComponent("https://claude.ai/cb")}&scope=${encodeURIComponent(scope)}`);
  const box = (label: string) => {
    const at = html.indexOf(label);
    if (at < 0) return null;
    return /aria-checked="(true|false)"/.exec(html.slice(html.slice(0, at).lastIndexOf("<button")))?.[1] === "true";
  };
  return { edit: box("Edit, organize and delete notes"), share: box("Publish notes and invite people") };
};

test("an app that asks to edit and share: Edit is ticked, Share never is", () => {
  expect(offered("notes:read notes:write notes:edit notes:share")).toEqual({ edit: true, share: false });
});

test("an app that asks for neither isn't offered them", () => {
  expect(offered("notes:read notes:write")).toEqual({ edit: null, share: null });
});

/** Every permission offered for a REST API request: its label, whether it's ticked, and whether it can be changed. */
const rest = (scope: string, resource: string | null = "https://app.folevi.com/api/v1") => {
  const html = open(`redirect_uri=${encodeURIComponent("https://other.example/connected")}&scope=${encodeURIComponent(scope)}${resource ? `&resource=${encodeURIComponent(resource)}` : ""}`);
  const box = (label: string) => {
    const i = html.indexOf(`>${label}<`);
    if (i < 0) return null;
    const button = html.slice(html.slice(0, i).lastIndexOf("<button"), i);
    return { ticked: button.includes('aria-checked="true"'), fixed: / disabled=""/.test(button) };
  };
  return { html, name: box("See your name"), folders: box("Create folders"), notes: box("Search and read your notes") };
};

test("an app that only wants the name and folders isn't given notes, and folders can be left out", () => {
  // The same without a resource: never more than it asked for.
  for (const resource of ["https://app.folevi.com/api/v1", null]) {
    const r = rest("account:read folders:create offline_access", resource);
    expect(r).toMatchObject({ name: { ticked: true, fixed: true }, folders: { ticked: true, fixed: false }, notes: null });
    expect(r.html).toContain("wants to connect to your account");
    expect(r.html).toContain("can’t read your notes");
    expect(r.html).not.toMatch(/Pages shared with you|Only add new things/);
  }
});

test("for the REST API, reading notes is offered when asked for and can be left out", () => {
  expect(rest("account:read notes:read")).toMatchObject({ name: { fixed: true }, folders: null, notes: { ticked: true, fixed: false } });
});

test("apps that connect to the MCP server see what they always did", () => {
  const r = rest("account:read folders:create notes:read notes:write", "https://app.folevi.com/mcp");
  expect(r).toMatchObject({ name: null, folders: null, notes: { ticked: true, fixed: true } });
});
