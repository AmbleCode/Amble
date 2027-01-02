import { describe, expect, it, vi } from "vitest";
import { createHostLockStateReporter, type HostLockStatePayload } from "./reporter.js";

type LockEvent = "lock-screen" | "unlock-screen";

function createFakePowerMonitor() {
  const listeners = new Map<LockEvent, Set<() => void>>();
  return {
    on: vi.fn((event: LockEvent, listener: () => void) => {
      const set = listeners.get(event) ?? new Set<() => void>();
      set.add(listener);
      listeners.set(event, set);
    }),
    off: vi.fn((event: LockEvent, listener: () => void) => {
      listeners.get(event)?.delete(listener);
    }),
    emit(event: LockEvent) {
      for (const listener of listeners.get(event) ?? []) {
        listener();
      }
    },
    listenerCount(event: LockEvent) {
      return listeners.get(event)?.size ?? 0;
    },
  };
}

function setup(now: () => number = () => 1000) {
  const powerMonitor = createFakePowerMonitor();
  const emitted: HostLockStatePayload[] = [];
  const reporter = createHostLockStateReporter({
    powerMonitor,
    emit: (state) => emitted.push(state),
    now,
  });
  return { powerMonitor, emitted, reporter };
}

describe("createHostLockStateReporter", () => {
  it("starts unlocked and reports every lock/unlock transition", () => {
    let clock = 1000;
    const { powerMonitor, emitted, reporter } = setup(() => clock);

    reporter.start();
    expect(reporter.getState()).toEqual({ locked: false, observedAt: 1000 });

    clock = 2000;
    powerMonitor.emit("lock-screen");
    expect(emitted).toEqual([{ locked: true, observedAt: 2000 }]);
    expect(reporter.getState()).toEqual({ locked: true, observedAt: 2000 });

    clock = 3000;
    powerMonitor.emit("unlock-screen");
    expect(emitted).toEqual([
      { locked: true, observedAt: 2000 },
      { locked: false, observedAt: 3000 },
    ]);
    expect(reporter.getState()).toEqual({ locked: false, observedAt: 3000 });
  });

  it("does not duplicate listeners when started more than once", () => {
    const { powerMonitor, emitted, reporter } = setup();

    reporter.start();
    reporter.start();
    expect(powerMonitor.listenerCount("lock-screen")).toBe(1);
    expect(powerMonitor.listenerCount("unlock-screen")).toBe(1);

    powerMonitor.emit("lock-screen");
    expect(emitted).toHaveLength(1);
  });

  it("stops reporting after dispose and can be started again", () => {
    const { powerMonitor, emitted, reporter } = setup();

    reporter.start();
    reporter.dispose();
    expect(powerMonitor.listenerCount("lock-screen")).toBe(0);
    expect(powerMonitor.listenerCount("unlock-screen")).toBe(0);

    powerMonitor.emit("lock-screen");
    expect(emitted).toHaveLength(0);

    reporter.start();
    powerMonitor.emit("unlock-screen");
    expect(emitted).toEqual([{ locked: false, observedAt: 1000 }]);
  });
});

describe("createHostLockStateReporter on an already locked screen", () => {
  it("reports the lock and clears it when the idle state stops reading locked", () => {
    vi.useFakeTimers();
    let idle = "locked";
    const powerMonitor = { ...createFakePowerMonitor(), getSystemIdleState: () => idle };
    const emitted: HostLockStatePayload[] = [];
    const reporter = createHostLockStateReporter({
      powerMonitor,
      emit: (state) => emitted.push(state),
      now: () => 1000,
      recheckMs: 10,
    });

    reporter.start();
    vi.advanceTimersByTime(30);
    expect(reporter.getState().locked).toBe(true);
    idle = "active";
    vi.advanceTimersByTime(30);

    expect(emitted.map((state) => state.locked)).toEqual([true, false]);
    reporter.dispose();
    vi.useRealTimers();
  });
});
