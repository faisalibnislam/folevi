// Importing Apple Notes again into a library on the Mac (local mode), end to end: the web importer
// (lib/import/appleNotes.ts) against the local backend's imports.importText and importedState
// (lib/local/functions/imports.ts). A second import makes no second page; it reads only notes that changed,
// updates them in place (the old text kept in history), keeps edits made in Folevi and adds only what's missing.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ulid } from "@folevi/editor-schema";
import { MemoryFs } from "@folevi/local-store";
import { api } from "@/lib/convex/api";
import { LocalBackend } from "@/lib/local/backend";
import { LocalClient } from "@/lib/local/client";
import { LibraryStore, MemoryLibraryHost, MemoryReplicaDb } from "@/lib/local/store/index";
import { appleNotesSummary, importAppleNotes, type AppleNoteBody, type AppleNoteRef, type AppleNotesBridge } from "@/lib/import/appleNotes";

let uploaded = 0;
vi.mock("@/lib/sync/uploads", () => ({ uploadFileNow: vi.fn(async () => `FILE${++uploaded}`) }));
beforeEach(() => void (uploaded = 0));
const remembered = new Map<string, string>();
afterEach(() => {
  MemoryReplicaDb.wipe();
  remembered.clear();
});

async function launch() {
  const host = new MemoryLibraryHost({ fs: new MemoryFs() });
  const store = await LibraryStore.open({
    host,
    deviceId: "macbookA",
    openDb: async (libraryId) => MemoryReplicaDb.open(`mac:${libraryId}`),
    page: null,
    scanMs: 0,
    libraryIds: { recall: () => remembered.get("mac") ?? null, remember: (id) => void remembered.set("mac", id) },
    device: { name: "Test Mac" },
  });
  const backend = new LocalBackend(store, { deviceId: "macbookA" });
  const client = new LocalClient(backend);
  await store.idle();
  await client.local.setup({ timeZone: "UTC", locale: "en", displayName: "Test", seed: false });
  return { store, backend, client };
}

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

/** A Notes library that can change between imports. */
function library() {
  const notes = new Map<string, AppleNoteRef & AppleNoteBody>();
  const reads: string[] = [];
  const bridge: AppleNotesBridge = {
    access: async () => "granted",
    scan: async () => ({ notes: [...notes.values()].map(({ id, title, folder, created, modified }) => ({ id, title, folder, created, modified })), locked: 0, folders: [["Travel"]] }),
    read: async (ids) => {
      reads.push(...ids);
      return { notes: ids.map((id) => notes.get(id)!).map(({ id, html, attachments }) => ({ id, html, attachments: attachments.map((a) => ({ ...a })) })), missing: [] };
    },
  };
  return { notes, reads, bridge };
}

describe("Apple Notes imported again into a library", () => {
  test("creates, skips, updates and keeps Folevi's edits, never a second page", async () => {
    const { client, backend } = await launch();
    const lib = library();
    lib.notes.set("n1", { id: "n1", title: "Trip", folder: ["Travel"], modified: 1000, html: "<div>Trip</div><div>Day one</div>", attachments: [{ id: "A1", name: "Photo.png", mime: "image/png", data: PNG }] });
    lib.notes.set("n2", { id: "n2", title: "Packing", folder: ["Travel"], modified: 1000, html: "<div>Packing</div><div>Socks</div>", attachments: [] });
    const run = () =>
      importAppleNotes(client as never, { kind: "personal" }, lib.bridge, {
        importText: (x) => client.mutation(api.imports.importText, x) as never,
        createFolder: (x) => client.mutation(api.organization.createFolder, x),
      });
    const notesNow = async () => (await backend.store.list("documents")).filter((d) => !d.inTrash && ["Trip", "Packing"].includes(d.title));
    const blocksOf = async (id: string) => ((await client.query(api.blocks.list, { documentId: id })) as { blocks: { id: string; type: string; text: { text?: string }[]; revision?: number }[] }).blocks;

    const first = await run();
    expect(appleNotesSummary(first)).toBe("Apple Notes: 2 new, 0 updated, 0 unchanged");
    expect(await notesNow()).toHaveLength(2);
    const trip = (await notesNow()).find((d) => d.title === "Trip")!;
    expect((await blocksOf(trip.id)).map((b) => b.type)).toEqual(["paragraph", "image"]);

    // Nothing changed in Notes: nothing is read again, nothing changes.
    lib.reads.length = 0;
    const second = await run();
    expect(lib.reads).toEqual([]);
    expect(appleNotesSummary(second)).toBe("Apple Notes: 0 new, 0 updated, 2 unchanged");
    expect(await notesNow()).toHaveLength(2);

    // Changed in Notes, and a new note: only those are read; the changed one is updated in place.
    lib.notes.set("n1", { ...lib.notes.get("n1")!, modified: 2000, html: "<div>Trip</div><div>Day one and two</div>" });
    lib.notes.set("n3", { id: "n3", title: "Hotels", folder: ["Travel"], modified: 1000, html: "<div>Hotels</div><div>Kyoto</div>", attachments: [] });
    lib.reads.length = 0;
    const third = await run();
    expect(lib.reads.sort()).toEqual(["n1", "n3"]);
    expect(appleNotesSummary(third)).toBe("Apple Notes: 1 new, 1 updated, 1 unchanged");
    const after = (await backend.store.list("documents")).filter((d) => !d.inTrash && d.title === "Trip");
    expect(after.map((d) => d.id)).toEqual([trip.id]);
    expect(JSON.stringify(await blocksOf(trip.id))).toContain("Day one and two");
    const versions = (await client.query(api.documents.versions, { documentId: trip.id } as never)) as unknown[] | { versions: unknown[] };
    expect(Array.isArray(versions) ? versions.length : versions.versions.length).toBeGreaterThanOrEqual(1);

    // Edited in Folevi, then changed in Notes with a new picture: Folevi's text stays, the picture comes in.
    const para = (await blocksOf(trip.id)).find((b) => b.type === "paragraph")!;
    await client.mutation(api.sync.push, {
      scope: { kind: "personal" },
      deviceId: "macbookA",
      ops: [{ opId: ulid(), kind: "block.upsert", documentId: trip.id, block: { id: para.id, type: "paragraph", parentId: null, rank: (para as unknown as { rank: string }).rank, schemaVersion: 1, text: [{ type: "text", text: "My own words" }], props: {} }, baseRevision: para.revision ?? null, fields: ["content"] }],
    } as never);
    lib.notes.set("n1", { ...lib.notes.get("n1")!, modified: 3000, html: "<div>Trip</div><div>Day three</div>", attachments: [...lib.notes.get("n1")!.attachments, { id: "A2", name: "Map.png", mime: "image/png", data: PNG }] });
    const fourth = await run();
    expect(appleNotesSummary(fourth)).toBe("Apple Notes: 0 new, 1 updated, 2 unchanged");
    const merged = await blocksOf(trip.id);
    expect(JSON.stringify(merged)).toContain("My own words");
    expect(JSON.stringify(merged)).not.toContain("Day three");
    expect(merged.filter((b) => b.type === "image")).toHaveLength(2);
    expect((await notesNow()).filter((d) => d.title === "Trip")).toHaveLength(1);

    await client.close();
    await backend.close();
  });
});
