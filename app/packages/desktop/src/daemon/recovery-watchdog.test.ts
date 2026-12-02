import { afterEach, describe, expect, it, vi } from "vitest";
import { createDaemonRecoveryWatchdog } from "./recovery-watchdog.js";

// Delegate Node timer calls to the currently installed test clock.
vi.mock("node:timers", () => ({
  setInterval: (callback: () => void, intervalMs: number) =>
    globalThis.setInterval(callback, intervalMs),
  clearInterval: (timer: ReturnType<typeof globalThis.setInterval>) =>
    globalThis.clearInterval(timer),
}));

afterEach(() => vi.useRealTimers());

describe("daemon recovery watchdog", () => {
  it("runs one recovery check at a time and stops checking on quit", async () => {
    vi.useFakeTimers();
    let finishCheck!: () => void;
    const checkAndRecover = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishCheck = resolve;
        }),
    );
    const watchdog = createDaemonRecoveryWatchdog({
      checkAndRecover,
      onError: vi.fn(),
      intervalMs: 1_000,
    });

    watchdog.start();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(checkAndRecover).toHaveBeenCalledTimes(1);

    const stopping = watchdog.stop();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(checkAndRecover).toHaveBeenCalledTimes(1);
    finishCheck();
    await stopping;
    watchdog.start();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(checkAndRecover).toHaveBeenCalledTimes(1);
  });

  it("reports a failed check and retries on the next interval", async () => {
    vi.useFakeTimers();
    const error = new Error("daemon missing");
    const onError = vi.fn();
    const checkAndRecover = vi.fn().mockRejectedValueOnce(error).mockResolvedValue(undefined);
    const watchdog = createDaemonRecoveryWatchdog({
      checkAndRecover,
      onError,
      intervalMs: 1_000,
    });

    watchdog.start();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(onError).toHaveBeenCalledWith(error);
    expect(checkAndRecover).toHaveBeenCalledTimes(2);
    await watchdog.stop();
  });
});
