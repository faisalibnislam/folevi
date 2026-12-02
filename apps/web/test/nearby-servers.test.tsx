// "On this network" on the Your own server form (components/server/OwnServerSignIn.tsx): the servers the Mac,
// iPhone and iPad apps find over Bonjour (places.listLocalServers) are listed, and picking one checks it like a
// typed address. In a browser (no shell) there is no list.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const lookUpServer = vi.fn();
vi.mock("@/lib/server-edition/handoff", () => ({
  appVersion: () => "1.9.91",
  lookUpServer: (origin: string) => lookUpServer(origin),
  openServer: vi.fn(async () => null),
}));

const { OwnServerAddress } = await import("@/components/server/OwnServerSignIn");

const w = window as { __foleviTestShell?: unknown; IS_REACT_ACT_ENVIRONMENT?: boolean };
let root: Root | null = null;
let host: HTMLDivElement;

async function render() {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(<OwnServerAddress />));
  // Let the first listLocalServers answer land.
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  w.IS_REACT_ACT_ENVIRONMENT = true;
  lookUpServer.mockReset();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  delete w.__foleviTestShell;
});

describe("servers on this network", () => {
  test("the apps list what they find, and picking one checks it like a typed address", async () => {
    const listLocalServers = vi.fn(async () => [{ name: "Home NAS", origin: "https://192-168-1-20.ab12.folevi.app", serverId: "ab12", version: "1.9.83" }]);
    w.__foleviTestShell = { platform: "ios", places: { listLocalServers } };
    lookUpServer.mockResolvedValue({ ok: true, info: { kind: "folevi-server", name: "Home NAS", needsSetup: false, minAppVersion: null } });
    await render();

    expect(listLocalServers).toHaveBeenCalled();
    expect(host.querySelector("#nearby-servers")?.textContent).toBe("On this network");
    const pick = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Home NAS"));
    expect(pick?.textContent).toContain("192-168-1-20.ab12.folevi.app");

    await act(async () => pick!.click());
    expect(lookUpServer).toHaveBeenCalledWith("https://192-168-1-20.ab12.folevi.app");
    expect(host.textContent).toContain("Sign in to Home NAS");
  });

  test("nothing found, or no app around it: no list", async () => {
    w.__foleviTestShell = { platform: "mac", places: { listLocalServers: vi.fn(async () => []) } };
    await render();
    expect(host.querySelector("#nearby-servers")).toBeNull();
    act(() => root?.unmount());
    host.remove();

    delete w.__foleviTestShell;
    await render();
    expect(host.querySelector("#nearby-servers")).toBeNull();
    expect(host.textContent).toContain("Server address");
  });
});
