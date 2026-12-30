import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { IdleUpdateQueue, mustWaitForAgents, waitForIdleAgents } from "./index.js";

function fakeHost(busy = 1, enabled = true) {
  const state = { busy, enabled };
  return {
    state,
    host: { enabled: () => state.enabled, busyAgentCount: () => state.busy },
  };
}

describe("update when idle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("only holds an update when the setting is on and an agent is working", () => {
    expect(mustWaitForAgents(undefined)).toBe(false);
    expect(mustWaitForAgents(fakeHost(1, false).host)).toBe(false);
    expect(mustWaitForAgents(fakeHost(0).host)).toBe(false);
    expect(mustWaitForAgents(fakeHost(1).host)).toBe(true);
  });

  test("does not take a short gap between two turns for idle", async () => {
    const { host, state } = fakeHost(1);
    let outcome: string | null = null;
    void waitForIdleAgents(host).then((value) => (outcome = value));

    state.busy = 0;
    await vi.advanceTimersByTimeAsync(2_000);
    state.busy = 1;
    await vi.advanceTimersByTimeAsync(2_000);
    state.busy = 0;
    await vi.advanceTimersByTimeAsync(2_000);
    expect(outcome).toBeNull();

    await vi.advanceTimersByTimeAsync(2_000);
    expect(outcome).toBe("idle");
  });

  test("runs one waiting update however often it is asked", async () => {
    const { host, state } = fakeHost(1);
    const queue = new IdleUpdateQueue();
    const update = vi.fn(async () => {});
    void queue.schedule(host, update);
    void queue.schedule(host, update);

    state.busy = 0;
    await vi.advanceTimersByTimeAsync(5_000);

    expect(update).toHaveBeenCalledTimes(1);
    expect(queue.isWaiting).toBe(false);
  });

  test("switching the setting off drops the waiting update", async () => {
    const { host, state } = fakeHost(1);
    const queue = new IdleUpdateQueue();
    const update = vi.fn(async () => {});
    void queue.schedule(host, update);

    state.enabled = false;
    await vi.advanceTimersByTimeAsync(1_000);

    expect(update).not.toHaveBeenCalled();
    expect(queue.isWaiting).toBe(false);
  });
});
