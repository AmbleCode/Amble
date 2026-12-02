import { describe, expect, test, vi } from "vitest";
import { createStreamRelayReporterLifecycle } from "./reporter-lifecycle";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((ready) => {
    resolve = ready;
  });
  return { promise, resolve };
}

async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("stream relay reporter lifecycle", () => {
  test("retries a failed initial registration and cancels later retries on release", async () => {
    vi.useFakeTimers();
    try {
      const stop = vi.fn(async () => undefined);
      const create = vi
        .fn()
        .mockRejectedValueOnce(new Error("transient start failure"))
        .mockResolvedValue({ stop });
      const onError = vi.fn();
      const lifecycle = createStreamRelayReporterLifecycle(5);
      const release = lifecycle.start(create, onError);
      await vi.advanceTimersByTimeAsync(5);
      expect(create).toHaveBeenCalledTimes(2);
      expect(onError).toHaveBeenCalledTimes(1);
      release();
      await vi.advanceTimersByTimeAsync(10);
      expect(create).toHaveBeenCalledTimes(2);
      expect(stop).toHaveBeenCalledTimes(1);

      const failed = vi.fn().mockRejectedValue(new Error("still unavailable"));
      const releaseFailed = lifecycle.start(failed, onError);
      await vi.advanceTimersByTimeAsync(0);
      releaseFailed();
      await vi.advanceTimersByTimeAsync(10);
      expect(failed).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  test("stops a late old start before registering the replacement", async () => {
    const lifecycle = createStreamRelayReporterLifecycle();
    const oldStart = deferred<{ stop(): Promise<void> }>();
    const oldStop = deferred<void>();
    const events: string[] = [];
    const onError = vi.fn();
    const releaseOld = lifecycle.start(() => oldStart.promise, onError);
    await flush();
    releaseOld();
    const releaseNew = lifecycle.start(async () => {
      events.push("new start");
      return {
        stop: async () => {
          events.push("new stop");
        },
      };
    }, onError);
    await flush();
    expect(events).toEqual([]);
    oldStart.resolve({
      stop: () => {
        events.push("old stop");
        return oldStop.promise;
      },
    });
    await flush();
    expect(events).toEqual(["old stop"]);
    oldStop.resolve();
    await flush();
    expect(events).toEqual(["old stop", "new start"]);
    releaseNew();
    await flush();
    expect(events).toEqual(["old stop", "new start", "new stop"]);
    expect(onError).not.toHaveBeenCalled();
  });
});
