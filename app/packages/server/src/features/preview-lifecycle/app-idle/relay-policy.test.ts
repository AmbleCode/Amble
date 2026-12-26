import { expect, test, vi } from "vitest";
import {
  APP_IDLE_TIMEOUT_MS,
  APP_RELAY_IDLE_TIMEOUT_MS,
  AppIdleRegistry,
  createAppIdleLifecycle,
} from "./index.js";

/** A computer whose owner chose two hours for Local previews. */
const TWO_HOURS_LOCAL = () => ({ localMinutes: 120, relayMinutes: 30 }) as const;

function clock() {
  let now = 1000;
  const tasks = new Set<{ at: number; run(): void }>();
  const stop = vi.fn(async () => {});
  let eligible = true;
  const idle = createAppIdleLifecycle({
    enabled: false,
    now: () => now,
    schedule(run, delay) {
      const task = { at: now + delay, run };
      tasks.add(task);
      return () => tasks.delete(task);
    },
    stop,
    canStop: () => eligible,
    changed: vi.fn(),
  });
  const advanceSync = (duration: number) => {
    const end = now + duration;
    while (true) {
      const task = [...tasks].sort((a, b) => a.at - b.at)[0];
      if (!task || task.at > end) break;
      tasks.delete(task);
      now = task.at;
      task.run();
    }
    now = end;
  };
  return {
    idle,
    stop,
    tasks,
    advanceSync,
    deny: () => {
      eligible = false;
    },
  };
}
const settle = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

test("explicitly disabled clocks remain disarmed until their owner enables them", async () => {
  const f = clock();
  f.idle.start();
  f.advanceSync(31 * 60_000);
  await settle();
  expect(f.idle.snapshot()).toBeUndefined();
  expect(f.stop).not.toHaveBeenCalled();
  f.idle.setEnabled(true);
  // Once armed the period counts from the last accepted input (the start), not from the
  // moment the owner enabled it; 31 minutes of disabled time have already elapsed.
  f.advanceSync(APP_IDLE_TIMEOUT_MS - 31 * 60_000 - 1);
  await settle();
  expect(f.stop).not.toHaveBeenCalled();
  f.advanceSync(1);
  await settle();
  expect(f.stop).toHaveBeenCalledOnce();
  expect(f.idle.snapshot()?.stoppedForIdle).toBe(true);
});

test.each(["activity", "dispose", "authority"])(
  "%s arriving after the timer but before the stop microtask prevents the side effect",
  async (change) => {
    const f = clock();
    f.idle.setEnabled(true);
    f.advanceSync(APP_IDLE_TIMEOUT_MS);
    expect(f.idle.snapshot()?.stopping).toBe(true);
    expect(f.stop).not.toHaveBeenCalled();
    if (change === "activity") f.idle.activity();
    else if (change === "dispose") f.idle.dispose();
    else f.deny();
    await settle();
    expect(f.stop).not.toHaveBeenCalled();
    expect(f.idle.snapshot()?.stoppedForIdle).not.toBe(true);
  },
);

test("a stop already committed cannot be canceled or revived by late input", async () => {
  const f = clock();
  f.idle.setEnabled(true);
  f.advanceSync(APP_IDLE_TIMEOUT_MS);
  await Promise.resolve();
  expect(f.stop).toHaveBeenCalledOnce();
  expect(f.idle.stopCommitted()).toBe(true);
  expect(f.idle.setEnabled(false)).toBe(false);
  expect(f.idle.activity()).toBe(false);
  await settle();
  expect(f.idle.snapshot()?.stoppedForIdle).toBe(true);
});

test("a Local viewer arriving before the queued Relay stop changes the period without new input", async () => {
  vi.useFakeTimers();
  try {
    let route: "local" | "relay" = "relay";
    const stop = vi.fn(async () => {});
    const target = { workspaceId: "w", scriptName: "app" };
    const registry = new AppIdleRegistry({
      stop,
      changed: vi.fn(),
      inactivityRoute: () => route,
      idleSettings: TWO_HOURS_LOCAL,
    });
    const startedAt = Date.now();
    registry.begin(target, "runtime");
    vi.advanceTimersByTime(APP_RELAY_IDLE_TIMEOUT_MS);
    route = "local"; // The final canStop check must notice this without a separate probe.
    await settle();
    expect(stop).not.toHaveBeenCalled();
    expect(registry.snapshot(target)?.deadlineAt).toBe(startedAt + APP_IDLE_TIMEOUT_MS);
    await vi.advanceTimersByTimeAsync(APP_IDLE_TIMEOUT_MS - APP_RELAY_IDLE_TIMEOUT_MS);
    expect(stop).toHaveBeenCalledExactlyOnceWith(target, "runtime");
    registry.close();
  } finally {
    vi.useRealTimers();
  }
});

test.each(["local", "relay", "unknown"] as const)(
  "a %s runtime stops at its route-specific inactivity deadline",
  async (initialRoute) => {
    let now = 1000;
    let route: "local" | "relay" | "unknown" = initialRoute;
    const callbacks = new Set<() => void>();
    const stop = vi.fn(async () => {});
    const target = { workspaceId: "w", scriptName: "app" };
    const registry = new AppIdleRegistry({
      stop,
      changed: vi.fn(),
      now: () => now,
      inactivityRoute: () => route,
      idleSettings: TWO_HOURS_LOCAL,
      schedule(run) {
        const callback = () => {
          callbacks.delete(callback);
          run();
        };
        callbacks.add(callback);
        return () => callbacks.delete(callback);
      },
    });
    registry.begin(target, "first");
    const first = registry.snapshot(target)!.deadlineAt;
    const timeout = initialRoute === "relay" ? APP_RELAY_IDLE_TIMEOUT_MS : APP_IDLE_TIMEOUT_MS;
    expect(first).toBe(now + timeout);
    now += timeout;
    for (let phase = 0; phase < 2; phase++)
      for (const callback of Array.from(callbacks)) callback();
    expect(registry.snapshot(target)?.stopping).toBe(true);
    route = "unknown";
    expect(registry.reconcile(target, "first")).toBe(true);
    await settle();
    expect(stop).toHaveBeenCalledExactlyOnceWith(target, "first");
    expect(registry.snapshot(target)?.stoppedForIdle).toBe(true);
    expect(registry.activity(target, "first")).toBe(false);
    registry.begin(target, "replacement");
    const deadline = registry.snapshot(target)!.deadlineAt;
    route = "unknown";
    registry.reconcile(target, "replacement");
    expect(registry.snapshot(target)?.deadlineAt).toBe(deadline);
    expect(registry.reconcile(target, "foreign")).toBe(false);
    registry.finish(target, "first"); // A stale exit cannot remove the replacement clock.
    expect(registry.snapshot(target)?.runtimeId).toBe("replacement");
    registry.finish(target, "replacement");
    expect(registry.snapshot(target)).toBeUndefined();
    registry.close();
  },
);

test("a second launch or Local actor retirement cannot extend the shared clock", () => {
  let local: "local" | "unknown" = "local";
  let now = 1000;
  const target = { workspaceId: "w", scriptName: "app" };
  const localOwner = {};
  const relayOwner = {};
  const registry = new AppIdleRegistry({
    stop: vi.fn(async () => {}),
    changed: vi.fn(),
    now: () => now,
    schedule: () => () => {},
  });
  registry.begin(target, "shared", { owner: localOwner, route: () => local });
  const deadline = registry.snapshot(target)?.deadlineAt;
  now += 60_000;
  registry.begin(target, "shared", { owner: relayOwner, route: () => "relay" });
  expect(registry.snapshot(target)?.deadlineAt).toBe(deadline);
  local = "unknown";
  registry.reconcile(target, "shared");
  expect(registry.snapshot(target)?.deadlineAt).toBe(1000 + APP_RELAY_IDLE_TIMEOUT_MS);
  registry.close();
});
