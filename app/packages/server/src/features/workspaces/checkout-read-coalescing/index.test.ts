import { describe, expect, it, vi } from "vitest";
import { createCheckoutReadCoalescer } from "./index.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("checkout read coalescing", () => {
  it("runs one read for concurrent callers and answers all of them", async () => {
    const coalescer = createCheckoutReadCoalescer({ now: () => 0 });
    const gate = deferred<string>();
    const load = vi.fn(() => gate.promise);

    const reads = [
      coalescer.read("/work", load),
      coalescer.read("/work", load),
      coalescer.read("/work", load),
    ];
    expect(coalescer.pendingCount()).toBe(1);
    gate.resolve("status");

    await expect(Promise.all(reads)).resolves.toEqual(["status", "status", "status"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("serves a near-simultaneous read from the reuse window and reloads on force", async () => {
    let now = 0;
    const coalescer = createCheckoutReadCoalescer({ now: () => now, reuseMs: 1_000 });
    const load = vi.fn(async () => "first");

    await expect(coalescer.read("/work", load)).resolves.toBe("first");
    now = 500;
    await expect(coalescer.read("/work", load)).resolves.toBe("first");
    expect(load).toHaveBeenCalledTimes(1);

    now = 1_001;
    load.mockResolvedValue("second");
    await expect(coalescer.read("/work", load)).resolves.toBe("second");
    expect(load).toHaveBeenCalledTimes(2);

    await expect(coalescer.read("/work", load, { force: true })).resolves.toBe("second");
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("starts exactly one follow-up when a change arrives during a read", async () => {
    const coalescer = createCheckoutReadCoalescer({ now: () => 0 });
    const first = deferred<string>();
    const second = deferred<string>();
    const load = vi
      .fn<() => Promise<string>>()
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);

    const stale = coalescer.read("/work", load);
    coalescer.invalidate("/work");
    const freshA = coalescer.read("/work", load);
    const freshB = coalescer.read("/work", load);
    expect(load).toHaveBeenCalledTimes(1);

    first.resolve("stale");
    await expect(stale).resolves.toBe("stale");
    await tick();
    expect(load).toHaveBeenCalledTimes(2);

    second.resolve("fresh");
    await expect(Promise.all([freshA, freshB])).resolves.toEqual(["fresh", "fresh"]);
    expect(load).toHaveBeenCalledTimes(2);

    // The stale answer was not cached: the value the cache holds is the follow-up's.
    await expect(coalescer.read("/work", load)).resolves.toBe("fresh");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("delivers a failure to every waiter and retries on the next read", async () => {
    const coalescer = createCheckoutReadCoalescer({ now: () => 0 });
    const gate = deferred<string>();
    const load = vi
      .fn<() => Promise<string>>()
      .mockImplementationOnce(() => gate.promise)
      .mockResolvedValueOnce("recovered");

    const a = coalescer.read("/work", load);
    const b = coalescer.read("/work", load);
    gate.reject(new Error("git failed"));

    await expect(a).rejects.toThrow("git failed");
    await expect(b).rejects.toThrow("git failed");
    await expect(coalescer.read("/work", load)).resolves.toBe("recovered");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("rejects only the aborted waiter and keeps the shared read running", async () => {
    const coalescer = createCheckoutReadCoalescer({ now: () => 0 });
    const gate = deferred<string>();
    const load = vi.fn(() => gate.promise);
    const controller = new AbortController();

    const aborted = coalescer.read("/work", load, { signal: controller.signal });
    const kept = coalescer.read("/work", load);
    controller.abort();

    await expect(aborted).rejects.toMatchObject({ name: "AbortError" });
    gate.resolve("status");
    await expect(kept).resolves.toBe("status");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("invalidates every lane for one checkout and leaves other checkouts alone", async () => {
    let now = 0;
    const coalescer = createCheckoutReadCoalescer({ now: () => now, reuseMs: 1_000 });
    const load = vi.fn(async () => "value");

    await coalescer.read("/work\u0000normal", load);
    await coalescer.read("/work\u0000background", load);
    await coalescer.read("/other\u0000normal", load);
    expect(load).toHaveBeenCalledTimes(3);

    coalescer.invalidateWhere((key) => key.startsWith("/work\u0000"));
    now = 10;
    await coalescer.read("/work\u0000normal", load);
    await coalescer.read("/other\u0000normal", load);
    expect(load).toHaveBeenCalledTimes(4);
  });
});
