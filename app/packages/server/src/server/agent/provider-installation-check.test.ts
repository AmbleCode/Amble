import { describe, expect, test, vi } from "vitest";
import type { Logger } from "pino";
import { runInstallationCheck, STALL_LAG_MS } from "./provider-installation-check.js";

function createLogger() {
  const warn = vi.fn();
  return { logger: { warn } as unknown as Logger, warn };
}

describe("runInstallationCheck", () => {
  test("returns the check result without logging", async () => {
    const { logger, warn } = createLogger();
    await expect(
      runInstallationCheck(Promise.resolve(true), { logger, provider: "codex", timeoutMs: 20 }),
    ).resolves.toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  test("rejects with the unchanged code and logs a timeout that is not a loop stall", async () => {
    const { logger, warn } = createLogger();
    let clock = 0;
    const now = vi.fn(() => (clock += 20));
    await expect(
      runInstallationCheck(new Promise<boolean>(() => {}), {
        logger,
        provider: "codex",
        label: "Codex",
        timeoutMs: 20,
        now,
      }),
    ).rejects.toThrow("PROVIDER_SETUP_TIMEOUT");
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]![0]).toMatchObject({
      provider: "codex",
      label: "Codex",
      eventLoopStalled: false,
      willRetry: false,
    });
  });

  test("gives a check one more window when the timer fired late because the loop stalled", async () => {
    const { logger, warn } = createLogger();
    let clock = 0;
    // Each timer window appears to take 5 s instead of 20 ms: the loop was blocked.
    const now = () => (clock += 2_500);
    const slow = new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 35));
    await expect(
      runInstallationCheck(slow, { logger, provider: "codex", timeoutMs: 20, now }),
    ).resolves.toBe(true);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]![0]).toMatchObject({ eventLoopStalled: true, willRetry: true });
  });

  test("still fails after the one extra window when the check never completes", async () => {
    const { logger, warn } = createLogger();
    let clock = 0;
    const now = () => (clock += 2_500);
    await expect(
      runInstallationCheck(new Promise<boolean>(() => {}), {
        logger,
        provider: "codex",
        timeoutMs: 20,
        now,
      }),
    ).rejects.toThrow("PROVIDER_SETUP_TIMEOUT");
    expect(warn).toHaveBeenCalledTimes(2);
  });

  test("reports a sub-second timer lag (as seen in the field) as an event-loop stall", async () => {
    const { logger, warn } = createLogger();
    expect(STALL_LAG_MS).toBeLessThanOrEqual(250);
    let clock = 0;
    // Each window is observed about 940 ms late, as in the field log (939 ms).
    const now = () => (clock += 960);
    const slow = new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 35));
    await expect(
      runInstallationCheck(slow, { logger, provider: "codex", timeoutMs: 20, now }),
    ).resolves.toBe(true);
    expect(warn.mock.calls[0]![0]).toMatchObject({
      timerLagMs: 940,
      eventLoopStalled: true,
      willRetry: true,
    });
  });
});
