// The worker that makes pictures smaller can stop (a script that didn't load, not enough memory). Every picture after
// that gets a new worker, rather than waiting out the time limit on one that will never answer.
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

test("a picture after a worker stopped doesn't wait on it", async () => {
  vi.useFakeTimers();
  const made: FakeWorker[] = [];
  class FakeWorker {
    onmessage: ((e: { data: unknown }) => void) | null = null;
    onerror: (() => void) | null = null;
    terminate = vi.fn();
    n = made.push(this);
    postMessage(m: { id: number }) {
      if (this.n === 1 && !this.stopped) {
        this.stopped = true;
        queueMicrotask(() => this.onerror?.());
      } else if (this.n > 1) queueMicrotask(() => this.onmessage?.({ data: { id: m.id, bytes: new ArrayBuffer(10) } }));
    }
    stopped = false;
  }
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("OffscreenCanvas", class {});
  const { workerRunner } = await import("@/lib/images/compress");
  expect(await workerRunner(new ArrayBuffer(8), "image/png")).toBeNull();
  const second = workerRunner(new ArrayBuffer(8), "image/png").then((b) => b?.byteLength);
  await vi.advanceTimersByTimeAsync(1000);
  expect(await Promise.race([second, Promise.resolve("still waiting")])).toBe(10);
  expect(made[0]!.terminate).toHaveBeenCalled();
});
