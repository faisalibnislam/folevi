// Folevi Server is paused (owner, 2026-12-15): no app offers signing in to or adding your own server. Folevi
// Cloud's sign-in form and the apps' sign-in screen show "Folevi Server is coming soon." where the entry was.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { SELF_HOSTING_AVAILABLE, SERVER_COMING_SOON_NOTE } from "@/lib/platforms";

vi.mock("@/lib/server-edition/handoff", () => ({
  appVersion: () => "1.9.91",
  lookUpServer: vi.fn(),
  openServer: vi.fn(async () => null),
}));

const { OwnServerSignIn } = await import("@/components/server/OwnServerSignIn");

const w = window as { IS_REACT_ACT_ENVIRONMENT?: boolean };
let root: Root | null = null;
let host: HTMLDivElement;

beforeEach(() => {
  w.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
});

describe("Folevi Server is coming soon", () => {
  test("the flag is off and the note reads as agreed", () => {
    expect(SELF_HOSTING_AVAILABLE).toBe(false);
    expect(SERVER_COMING_SOON_NOTE).toBe("Folevi Server is coming soon.");
  });

  test("Folevi Cloud's sign-in form shows the note, not a way to sign in to a server", async () => {
    await act(async () => root!.render(<OwnServerSignIn signedIn={false} />));
    expect(host.textContent).toContain(SERVER_COMING_SOON_NOTE);
    expect(host.textContent).not.toContain("Sign in to your own server");
    expect(host.querySelector("button, input, form")).toBeNull();
  });

  test("the apps' sign-in screen gates its own-server button and screen on the flag", () => {
    const source = readFileSync(join(__dirname, "../src/components/app/ShellSignIn.tsx"), "utf8");
    expect(source).toContain("canAddServerPlace() && SELF_HOSTING_AVAILABLE ?");
    expect(source).toContain('state === "server" && SELF_HOSTING_AVAILABLE');
    expect(source).toContain("{SERVER_COMING_SOON_NOTE}");
  });
});
