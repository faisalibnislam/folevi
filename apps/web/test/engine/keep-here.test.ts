// Settings > Import & export through the bridge: a takeout file, bringing the account down into a library here, and
// removing the library that went up. The copying has its own tests (test/migrate); here, what starts and what's refused.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BridgeHost } from "@/lib/engine/host";
import type { Reply } from "@/lib/engine/protocol";
import { Posts, rig, type Rig } from "./fakes";

const m = vi.hoisted(() => ({ host: null as unknown, saved: [] as string[], saves: true, moves: [] as unknown[], removed: 0, to: null as string | null, picked: true, kinds: [] as string[] }));
vi.mock("@/lib/shell", async (orig) => ({ ...(await orig<typeof import("@/lib/shell")>()), shell: () => m.host }));
vi.mock("@/lib/migrate/session", () => ({ setPendingMove: (x: unknown) => void m.moves.push(x), removeLocalCopy: async () => (m.removed++, (m.to = null), 3) }));
vi.mock("@/lib/migrate/uploadLibrary", () => ({ migratedTo: async () => m.to }));
vi.mock("@/lib/migrate/exportToLocal", () => ({ manageableWorkspaces: async () => [{ id: "ws1", name: "Studio" }, { id: "ws2", name: "Home" }] }));
vi.mock("@/lib/migrate/takeout", () => ({ importTakeout: async () => undefined, makeTakeout: async (o: { workspaces: unknown[] }) => ({ bytes: new Uint8Array([1]), manifest: { notes: 12 + o.workspaces.length } }) }));
vi.mock("@/lib/local/store/index", () => ({ setupLibraryLocation: async (k: string) => (m.kinds.push(k), m.picked ? { displayPath: k } : null) }));

const PLACE = "acct:user_1";
let host: BridgeHost;
let r: Rig;
const run = async (key: string, args: Record<string, unknown> = {}) => JSON.parse(await host.handle(JSON.stringify({ v: 1, id: "1", kind: "command", place: PLACE, name: "settings.run", args: { key, args } }))) as Reply;
const data = async (key: string, args?: Record<string, unknown>) => {
  const reply = await run(key, args);
  if (!reply.ok) throw new Error(`${reply.error.code}: ${reply.error.message}`);
  return (reply.value as { data: unknown }).data;
};

beforeEach(() => {
  Object.assign(m, { saved: [], saves: true, moves: [], removed: 0, to: null, picked: true, kinds: [] });
  m.host = { platform: "mac", files: { save: async (n: string) => (m.saved.push(n), m.saves) }, library: { info: async () => ({ displayPath: "iCloud Drive" }) } };
  host = new BridgeHost({ post: new Posts().post, schedule: () => undefined, marker: { platform: "macos", protocol: 1, place: PLACE }, queryTimeoutMs: 50 });
  r = rig(PLACE);
  host.attach(r.deps());
});
afterEach(() => host.dispose());

it("takeout.make saves everything, and says nothing when the save panel was closed", async () => {
  expect(await data("takeout.make")).toEqual({ status: expect.stringContaining("14 notes") });
  expect(m.saved[0]).toMatch(/^Folevi takeout f@example\.com \d{4}-\d\d-\d\d\.zip$/);
  m.saves = false;
  expect(await data("takeout.make")).toEqual({ status: null });
});

describe("library.keepHere", () => {
  it("sets the library's place up, then hands the move to its own screens", async () => {
    expect(await data("library.keepHere", { kind: "icloud", versions: false, workspaceIds: ["ws2", "not-mine"] })).toEqual({ started: true });
    expect(m.moves).toEqual([{ direction: "export", startedAt: expect.any(Number), versions: false, kind: "icloud", workspaces: [{ id: "ws2", name: "Home" }] }]);
  });

  it("starts nothing when the folder picker was closed, or in a library", async () => {
    m.picked = false;
    expect(await data("library.keepHere", { kind: "folder" })).toEqual({ started: false });
    host.attach(r.deps({ mode: "local" }));
    expect((await run("library.keepHere", { kind: "device" })).ok).toBe(false);
    expect(m.moves).toEqual([]);
  });
});

it("library.removeOldCopy removes only a library that went up to this account", async () => {
  for (const to of [null, "someone_else"]) {
    m.to = to;
    expect((await run("library.removeOldCopy")).ok).toBe(false);
  }
  expect(m.removed).toBe(0);
  m.to = "prof_1";
  expect(await data("library.removeOldCopy")).toMatchObject({ message: expect.stringContaining("removed") });
  expect(m.removed).toBe(1);
});
