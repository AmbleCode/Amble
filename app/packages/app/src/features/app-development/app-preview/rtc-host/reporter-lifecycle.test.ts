import { expect, test, vi } from "vitest";
import { createPreviewRtcReporterLifecycle } from "./reporter-lifecycle";

test("restarts after an active Electron owner disappears and stops on effect cleanup", async () => {
  vi.useFakeTimers();
  try {
    const stopped: Array<() => void> = [];
    const stop = vi.fn(async () => undefined);
    const create = vi.fn(async (onStopped: () => void) => {
      stopped.push(onStopped);
      return { stop };
    });
    const onError = vi.fn();
    const release = createPreviewRtcReporterLifecycle(5).start(create, onError);
    await vi.advanceTimersByTimeAsync(0);
    expect(create).toHaveBeenCalledTimes(1);

    stopped[0]();
    await vi.advanceTimersByTimeAsync(5);
    expect(create).toHaveBeenCalledTimes(2);
    expect(onError).not.toHaveBeenCalled();

    release();
    await vi.advanceTimersByTimeAsync(10);
    expect(stop).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});
