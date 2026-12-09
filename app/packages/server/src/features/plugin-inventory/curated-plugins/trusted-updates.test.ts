import { afterEach, describe, expect, test, vi } from "vitest";
import { startTrustedPluginUpdates } from "./trusted-updates.js";

const logger = { warn: vi.fn() };

afterEach(() => {
  vi.useRealTimers();
  logger.warn.mockClear();
});

describe("trusted plugin update schedule", () => {
  test("checks once at start and then on each interval", async () => {
    vi.useFakeTimers();
    const apply = vi.fn(async () => []);
    const stop = startTrustedPluginUpdates({ apply, intervalMs: 1000, logger });
    await vi.advanceTimersByTimeAsync(0);
    expect(apply).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(apply).toHaveBeenCalledTimes(3);
    stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(apply).toHaveBeenCalledTimes(3);
  });

  test("never overlaps a slow check", async () => {
    vi.useFakeTimers();
    let release: () => void = () => {};
    const apply = vi.fn(() => new Promise<void>((resolve) => (release = resolve)));
    const stop = startTrustedPluginUpdates({ apply, intervalMs: 1000, logger });
    await vi.advanceTimersByTimeAsync(3500);
    expect(apply).toHaveBeenCalledTimes(1);
    release();
    await vi.advanceTimersByTimeAsync(1000);
    expect(apply).toHaveBeenCalledTimes(2);
    stop();
  });

  test("a failed check is logged and the schedule continues", async () => {
    vi.useFakeTimers();
    const apply = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue([]);
    const stop = startTrustedPluginUpdates({ apply, intervalMs: 1000, logger });
    await vi.advanceTimersByTimeAsync(1000);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ code: "PLUGIN_AUTO_UPDATE_CHECK_FAILED" }),
      expect.any(String),
    );
    expect(apply).toHaveBeenCalledTimes(2);
    stop();
  });
});
