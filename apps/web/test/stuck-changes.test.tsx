// When Folevi's connection goes quiet (still open, but nothing comes back, which Convex only notices after a minute),
// or an upload stalls, Settings says so: the logo's button never stays on "Uploading…", and a rename shows that it's
// being saved, then what went wrong.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

const never = () => new Promise<never>(() => {});
const backend = vi.hoisted(() => ({ mutation: vi.fn(), action: vi.fn() }));
const toast = vi.hoisted(() => ({ show: vi.fn() }));
const look = vi.hoisted(() => ({ iphone: false }));
const workspace = { id: "ws_1", name: "Iris Studio", role: "owner", canManage: true, canManageBilling: false, logoUrl: null, plan: { name: "Free" }, storageUsedBytes: 0, storageQuotaBytes: 100, storageRule: "per_person", memberAccess: "edit" };
vi.mock("convex/react", () => ({ useConvex: () => backend, useMutation: (ref: unknown) => (args: unknown) => backend.mutation(ref, args), useQuery: () => undefined, useAction: () => async () => undefined }));
vi.mock("@/lib/app/state", () => ({ useAppState: () => ({ workspace, profile: { id: "p_1" }, setContext: vi.fn() }) }));
vi.mock("@/lib/app/router", () => ({ useAppRouter: () => ({ navigate: vi.fn() }), AppLink: (p: { children: unknown }) => p.children }));
vi.mock("@/lib/iphone", async (real) => ({ ...(await real<object>()), useIphoneLook: () => look.iphone }));
vi.mock("@/components/ui/Toast", async (real) => ({ ...(await real<object>()), useToast: () => toast }));

const { WorkspaceSection } = await import("@/components/views/settings/WorkspaceSection");
const { setProfilePicture, setWorkspaceLogo } = await import("@/lib/app/identityImages");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Under 4 KB, so it isn't made smaller first.
const picture = () => new File([new Uint8Array(100)], "logo.png", { type: "image/png" });
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
let root: Root;
let host: HTMLElement;
const button = (name: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === name);

async function show() {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(createElement(WorkspaceSection)));
}
async function type(value: string) {
  const input = host.querySelector<HTMLInputElement>('input:not([type="file"])')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return input;
}
async function choose(file: File) {
  const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
}

beforeEach(() => {
  vi.useFakeTimers();
  look.iphone = false;
});
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("with no answer from the server", () => {
  test("the logo stops uploading and says why", async () => {
    backend.mutation.mockImplementation(never);
    await show();
    await choose(picture());
    expect(button("Uploading…")).toBeTruthy();
    await wait(30_000);
    expect(button("Uploading…")).toBeUndefined();
    expect(button("Upload…")!.disabled).toBe(false);
    expect(toast.show).toHaveBeenCalledWith("Folevi didn't answer. Check your connection and try again.", { tone: "error" });
  });

  test("a rename shows it's being saved, then says why it stopped, and keeps what was typed", async () => {
    backend.mutation.mockImplementation(never);
    await show();
    const input = await type("Iris Atelier");
    await act(async () => button("Rename")!.click());
    expect(button("Renaming…")!.disabled).toBe(true);
    await wait(30_000);
    expect(button("Rename")!.disabled).toBe(false);
    expect(input.value).toBe("Iris Atelier");
    expect(toast.show).toHaveBeenCalledWith("Folevi didn't answer. Check your connection and try again.", { tone: "error" });
  });

  test("on the iPhone screen too, and Return then leaving the field renames once", async () => {
    look.iphone = true;
    backend.mutation.mockImplementation(never);
    await show();
    const input = await type("Iris Atelier");
    input.focus();
    await act(async () => void input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    await act(async () => input.blur());
    expect(backend.mutation).toHaveBeenCalledTimes(1);
    await wait(30_000);
    expect(toast.show).toHaveBeenCalledWith("Folevi didn't answer. Check your connection and try again.", { tone: "error" });
  });
});

test("a rename that works says so once", async () => {
  backend.mutation.mockResolvedValue(null);
  await show();
  await type("  Iris Atelier ");
  await act(async () => button("Rename")!.click());
  expect(backend.mutation.mock.calls[0]![1]).toEqual({ workspaceId: "ws_1", name: "Iris Atelier" });
  expect(toast.show.mock.calls).toEqual([["Renamed", { tone: "success" }]]);
});

describe("an upload that stalls", () => {
  test.each([
    ["a logo", (c: never) => setWorkspaceLogo(c, "ws_1", picture())],
    ["a profile picture", (c: never) => setProfilePicture(c, picture())],
  ])("%s is given up, and nothing is set", async (_name, run) => {
    backend.mutation.mockResolvedValue({ uploadUrl: "https://example.test/upload", intentId: "i_1" });
    const signals: AbortSignal[] = [];
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      signals.push(init.signal!);
      return new Promise((_ok, no) => init.signal?.addEventListener("abort", () => no(init.signal!.reason)));
    });
    const result = run(backend as never).then(() => "set", (e: { data?: { message: string } }) => e.data?.message);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(await Promise.race([result, Promise.resolve("still waiting")])).toBe("The upload took too long. Check your connection and try again.");
    expect(signals[0]!.aborted).toBe(true);
    expect(backend.action).not.toHaveBeenCalled();
    expect(backend.mutation).toHaveBeenCalledTimes(1);
  });
});
