import { describe, expect, test, vi } from "vitest";
import { CloudRuntimeAdmission } from "./index.js";

describe("cloud runtime admission", () => {
  test("deadline and stale authority fence new work while retaining reads", () => {
    let now = Date.parse("2026-10-22T12:00:00Z");
    const gate = new CloudRuntimeAdmission(() => now);
    expect(() => gate.assertNewWork()).toThrow("NOT_READY");
    gate.setRunDeadline(new Date(now + 1000).toISOString());
    gate.assertNewWork();
    now += 1000;
    expect(() => gate.assertNewWork()).toThrow("DEADLINE_REACHED");
    gate.enter()();
    gate.setRunDeadline(null);
    now += 30000;
    expect(() => gate.assertNewWork()).toThrow("LIMITS_STALE");
    gate.enter()();
    gate.setRunDeadline(null);
    gate.setNewWorkAllowed(false);
    expect(() => gate.assertNewWork()).toThrow("EXECUTION_DISABLED");
    gate.enter()();
    gate.setNewWorkAllowed(true);
    gate.assertNewWork();
  });
  test("drains admitted requests and reopens after an unconfirmed busy stop", async () => {
    const gate = new CloudRuntimeAdmission();
    const release = gate.enter();
    const inspect = vi.fn(async () => ({ activeTasks: 1, trustworthy: true }));
    const stop = gate.quiesce({
      allowActiveTasks: false,
      signal: new AbortController().signal,
      inspect,
      flush: async () => {},
      stopActive: async () => {},
    });
    expect(gate.state).toBe("tentative");
    expect(inspect).not.toHaveBeenCalled();
    expect(() => gate.enter()).toThrow("QUIESCING");
    release();
    await expect(stop).rejects.toThrow("ACTIVE_TASKS");
    expect(gate.state).toBe("open");
    gate.enter()();
  });
  test("confirmed work is stopped and flushed; successful fence stays committed", async () => {
    const gate = new CloudRuntimeAdmission();
    let activeTasks = 2;
    const order: string[] = [];
    await gate.quiesce({
      allowActiveTasks: true,
      signal: new AbortController().signal,
      inspect: async () => ({ activeTasks, trustworthy: true }),
      stopActive: async () => {
        order.push("stop");
        activeTasks = 0;
      },
      flush: async () => {
        order.push("flush");
      },
    });
    expect(order).toEqual(["stop", "flush"]);
    expect(gate.state).toBe("quiesced");
    expect(() => gate.enter()).toThrow();
  });
  test("cancellation during flush or failed persistence never acknowledges a fenced failure", async () => {
    for (const cancel of [false, true]) {
      const gate = new CloudRuntimeAdmission();
      const lifetime = new AbortController();
      await expect(
        gate.quiesce({
          allowActiveTasks: true,
          signal: lifetime.signal,
          inspect: async () => ({ activeTasks: 0, trustworthy: true }),
          stopActive: async () => {},
          flush: async () => {
            if (cancel) lifetime.abort();
            else throw new Error("disk unavailable");
          },
        }),
      ).rejects.toThrow();
      expect(gate.state).toBe("open");
      gate.enter()();
    }
  });
  test("materialization leases retain owner epochs across deny and allow ABA", () => {
    const gate = new CloudRuntimeAdmission();
    gate.setRunDeadline(null);
    const before = gate.acquireMaterializationAuthority();
    expect(before.current()).toBe(true);
    expect(before.signal.aborted).toBe(false);
    gate.setNewWorkAllowed(false);
    gate.setNewWorkAllowed(true);
    expect(before.signal.aborted).toBe(true);
    expect(before.current()).toBe(false);
    const after = gate.acquireMaterializationAuthority();
    expect(after.current()).toBe(true);
    before.dispose();
    before.dispose();
    expect(after.current()).toBe(true);
    gate.close();
    expect(after.signal.aborted).toBe(true);
    expect(after.current()).toBe(false);
    expect(() => gate.acquireMaterializationAuthority()).toThrow("CLOSED");
  });
  test("deadline and freshness expiry abort held leases without another async check", () => {
    vi.useFakeTimers();
    try {
      for (const deadline of [true, false]) {
        let now = Date.parse("2026-10-22T12:00:00Z");
        const gate = new CloudRuntimeAdmission(() => now);
        gate.setRunDeadline(deadline ? new Date(now + 1000).toISOString() : null);
        const lease = gate.acquireMaterializationAuthority();
        const elapsed = deadline ? 1000 : 30000;
        now += elapsed;
        vi.advanceTimersByTime(elapsed);
        expect(lease.signal.aborted).toBe(true);
        expect(lease.current()).toBe(false);
        gate.setRunDeadline(null);
        gate.assertNewWork();
        expect(lease.current()).toBe(false);
        gate.close();
      }
    } finally {
      vi.useRealTimers();
    }
  });
  test("same-policy refresh cannot extend an issued observation while its timer is pending", async () => {
    vi.useFakeTimers();
    let now = 0;
    const gate = new CloudRuntimeAdmission(() => now);
    try {
      gate.setRunDeadline(null);
      const old = gate.acquireMaterializationAuthority();
      now = 29000;
      gate.setRunDeadline(null);
      expect(old.current()).toBe(true);
      // Do not advance timers: the final synchronous mutation fence must reject
      // the issued observation even before the overdue timeout callback runs.
      now = 31000;
      expect(old.current()).toBe(false);
      expect(old.signal.aborted).toBe(true);
      const fresh = gate.acquireMaterializationAuthority();
      expect(fresh.current()).toBe(true);
      fresh.dispose();
      const inspect = vi.fn(async () => ({ activeTasks: 0, trustworthy: true }));
      const stopped = gate.quiesce({
        allowActiveTasks: false,
        signal: new AbortController().signal,
        inspect,
        stopActive: async () => {},
        flush: async () => {},
      });
      expect(inspect).toHaveBeenCalledTimes(1);
      await stopped;
      expect(old.current()).toBe(false);
    } finally {
      gate.close();
      vi.useRealTimers();
    }
  });
  test("quiesce retires a materialization hold before drain and failed flush never revives it", async () => {
    const gate = new CloudRuntimeAdmission();
    gate.setRunDeadline(null);
    const lease = gate.acquireMaterializationAuthority();
    const inspect = vi.fn(async () => ({ activeTasks: 0, trustworthy: true }));
    const stopped = gate.quiesce({
      allowActiveTasks: false,
      signal: new AbortController().signal,
      inspect,
      stopActive: async () => {},
      flush: async () => {
        throw new Error("held import retired");
      },
    });
    expect(lease.signal.aborted).toBe(true);
    expect(inspect).toHaveBeenCalledTimes(1);
    await expect(stopped).rejects.toThrow("held import retired");
    expect(gate.state).toBe("open");
    expect(lease.current()).toBe(false);
    const next = gate.acquireMaterializationAuthority();
    expect(next.current()).toBe(true);
    next.dispose();
    gate.close();
  });
});
