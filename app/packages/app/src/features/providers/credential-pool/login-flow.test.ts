import { describe, expect, it, vi } from "vitest";
import {
  createDevicePoller,
  isExpiredDiagnostic,
  pollDelayMs,
  type DevicePollerTimers,
} from "./login-flow";
import type { PoolPayload } from "./pool-controller";

function payload(overrides: Partial<PoolPayload> = {}): PoolPayload {
  return {
    requestId: "r",
    entries: [],
    strategies: {},
    adoptExternalLogins: false,
    ...overrides,
  };
}

function fakeTimers() {
  const pending = new Map<number, { callback: () => void; ms: number }>();
  let next = 1;
  const timers: DevicePollerTimers = {
    set: (callback, ms) => {
      const id = next++;
      pending.set(id, { callback, ms });
      return id;
    },
    clear: (handle) => {
      pending.delete(handle as number);
    },
  };
  const fire = async () => {
    const [id, timer] = [...pending.entries()][0]!;
    pending.delete(id);
    timer.callback();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  };
  return { timers, pending, fire };
}

describe("pollDelayMs", () => {
  it("clamps to three seconds and defaults when missing", () => {
    expect(pollDelayMs(1)).toBe(3000);
    expect(pollDelayMs(10)).toBe(10000);
    expect(pollDelayMs(undefined)).toBe(5000);
    expect(pollDelayMs(Number.NaN)).toBe(5000);
  });
});

describe("isExpiredDiagnostic", () => {
  it("recognises expiry wording", () => {
    expect(isExpiredDiagnostic("The code expired.")).toBe(true);
    expect(isExpiredDiagnostic("Sign-in timed out")).toBe(true);
    expect(isExpiredDiagnostic("Denied")).toBe(false);
    expect(isExpiredDiagnostic(undefined)).toBe(false);
  });
});

describe("createDevicePoller", () => {
  it("polls until added, one timer at a time", async () => {
    const clock = fakeTimers();
    const finish = vi
      .fn()
      .mockResolvedValueOnce(payload({ loginStatus: "pending" }))
      .mockResolvedValueOnce(payload({ loginStatus: "added" }));
    const onAdded = vi.fn();
    const poller = createDevicePoller({
      flowId: "f",
      intervalSeconds: 1,
      finish,
      onAdded,
      onFailed: vi.fn(),
      timers: clock.timers,
    });
    poller.start();
    expect([...clock.pending.values()].map((timer) => timer.ms)).toEqual([3000]);
    await clock.fire();
    expect(clock.pending.size).toBe(1);
    await clock.fire();
    expect(finish).toHaveBeenCalledTimes(2);
    expect(finish).toHaveBeenCalledWith("f");
    expect(onAdded).toHaveBeenCalledTimes(1);
    expect(clock.pending.size).toBe(0);
    expect(poller.isRunning()).toBe(false);
  });

  it("ends with a retry on a diagnostic and flags expiry", async () => {
    const clock = fakeTimers();
    const onFailed = vi.fn();
    const poller = createDevicePoller({
      flowId: "f",
      finish: async () => payload({ diagnostic: "This sign-in expired." }),
      onAdded: vi.fn(),
      onFailed,
      timers: clock.timers,
    });
    poller.start();
    await clock.fire();
    expect(onFailed).toHaveBeenCalledWith("This sign-in expired.", true);
    expect(clock.pending.size).toBe(0);
  });

  it("fails when the request itself fails", async () => {
    const clock = fakeTimers();
    const onFailed = vi.fn();
    createDevicePoller({
      flowId: "f",
      finish: async () => null,
      onAdded: vi.fn(),
      onFailed,
      timers: clock.timers,
    }).start();
    await clock.fire();
    expect(onFailed).toHaveBeenCalledWith(null, false);
  });

  it("stop clears the timer and ignores an answer in flight", async () => {
    const clock = fakeTimers();
    let resolve: (value: PoolPayload) => void = () => {};
    const onAdded = vi.fn();
    const poller = createDevicePoller({
      flowId: "f",
      finish: () => new Promise<PoolPayload>((r) => (resolve = r)),
      onAdded,
      onFailed: vi.fn(),
      timers: clock.timers,
    });
    poller.start();
    poller.stop();
    expect(clock.pending.size).toBe(0);

    const second = createDevicePoller({
      flowId: "g",
      finish: () => new Promise<PoolPayload>((r) => (resolve = r)),
      onAdded,
      onFailed: vi.fn(),
      timers: clock.timers,
    });
    second.start();
    await clock.fire();
    second.stop();
    resolve(payload({ loginStatus: "added" }));
    await Promise.resolve();
    await Promise.resolve();
    expect(onAdded).not.toHaveBeenCalled();
    expect(clock.pending.size).toBe(0);
  });
});
