import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOwnerLanRearm } from "./owner-lan-rearm.js";

describe("owner LAN rearm", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("waits while the address is absent, then binds once it returns", async () => {
    let present = false;
    const start = vi.fn(async () => true);
    const onRearmed = vi.fn();
    const rearm = createOwnerLanRearm({
      selection: () => {
        if (!present) throw new Error("OWNER_LAN_UNAVAILABLE");
        return { address: "10.0.0.190" };
      },
      start,
      onRearmed,
      intervalMs: 100,
    });
    rearm.schedule();
    await vi.advanceTimersByTimeAsync(350);
    expect(start).not.toHaveBeenCalled();
    present = true;
    await vi.advanceTimersByTimeAsync(100);
    expect(start).toHaveBeenCalledTimes(1);
    expect(onRearmed).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("stops when the owner withdrew or turned LAN off", async () => {
    const start = vi.fn(async () => true);
    const rearm = createOwnerLanRearm({ selection: () => null, start, intervalMs: 100 });
    rearm.schedule();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(start).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps trying after a failed bind", async () => {
    const start = vi
      .fn<() => Promise<boolean>>()
      .mockRejectedValueOnce(new Error("EADDRINUSE"))
      .mockResolvedValueOnce(false)
      .mockResolvedValue(true);
    const rearm = createOwnerLanRearm({ selection: () => ({}), start, intervalMs: 100 });
    rearm.schedule();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(start).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does nothing after dispose, and ignores repeated schedules", async () => {
    const start = vi.fn(async () => true);
    const rearm = createOwnerLanRearm({ selection: () => ({}), start, intervalMs: 100 });
    rearm.schedule();
    rearm.schedule();
    expect(vi.getTimerCount()).toBe(1);
    rearm.dispose();
    rearm.schedule();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(start).not.toHaveBeenCalled();
  });
});
