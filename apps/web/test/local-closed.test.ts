// A closed local library rejects a mutation, it doesn't throw at the caller: the note page's "save a version when
// the tab is hidden" only handles the promise (FOLEVI-WEB-2 in Sentry).
import { expect, it } from "vitest";
import { LocalBackend, MemoryStore } from "@/lib/local";

it("a mutation on a closed library is a rejected promise", async () => {
  const backend = new LocalBackend(new MemoryStore(), { deviceId: "dev_closed" });
  await backend.close();
  let result: Promise<unknown> | undefined;
  expect(() => {
    result = backend.mutation("versions:createSnapshot", {});
    result.catch(() => undefined);
  }).not.toThrow();
  await expect(result).rejects.toThrow("The local library is closed.");
});
