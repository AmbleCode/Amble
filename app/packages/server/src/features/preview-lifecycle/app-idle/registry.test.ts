import { expect, test, vi } from "vitest";
import { APP_IDLE_TIMEOUT_MS, APP_RELAY_IDLE_TIMEOUT_MS, AppIdleRegistry } from "./index.js";

/** A computer whose owner chose two hours for Local previews. */
const TWO_HOURS_LOCAL = () => ({ localMinutes: 120, relayMinutes: 30 }) as const;

test("live Never and finite policy changes retain last input without renewing it on reads", () => {
  let now = 1000;
  let settings = {
    localMinutes: 0,
    relayMinutes: 30,
  } as import("@getpaseo/protocol/preview-idle").PreviewIdleSettings;
  const tasks = new Set<() => void>();
  const target = { workspaceId: "workspace", scriptName: "app" };
  const registry = new AppIdleRegistry({
    stop: vi.fn(async () => {}),
    changed: vi.fn(),
    idleSettings: () => settings,
    inactivityRoute: () => "local",
    now: () => now,
    schedule(callback) {
      tasks.add(callback);
      return () => tasks.delete(callback);
    },
  });
  registry.begin(target, "runtime");
  expect(registry.snapshot(target)).toBeUndefined();
  expect(tasks.size).toBe(0);
  now += 10 * 60_000;
  expect(registry.activity(target, "runtime")).toBe(true);
  const lastInput = now;
  now += 60_000;
  settings = { ...settings, localMinutes: 20 };
  registry.reconcileAll();
  expect(registry.snapshot(target)?.deadlineAt).toBe(lastInput + 20 * 60_000);
  now += 60_000;
  registry.reconcileAll();
  expect(registry.snapshot(target)?.deadlineAt).toBe(lastInput + 20 * 60_000);
  settings = { ...settings, localMinutes: 0 };
  registry.reconcileAll();
  expect(tasks.size).toBe(0);
  registry.close();
});

test("one clock aggregates viewers, ignores reads, and stops only its runtime", async () => {
  let now = 1000;
  const tasks = new Set<{ at: number; callback(): void }>();
  const stop = vi.fn(async () => {});
  const target = { workspaceId: "workspace", scriptName: "app" };
  const registry = new AppIdleRegistry({
    idleSettings: TWO_HOURS_LOCAL,
    stop,
    inactivityRoute: () => "local",
    changed: vi.fn(),
    now: () => now,
    schedule(callback, delayMs) {
      const task = { at: now + delayMs, callback };
      tasks.add(task);
      return () => tasks.delete(task);
    },
  });
  const advance = async (time: number) => {
    while (true) {
      const task = [...tasks].sort((a, b) => a.at - b.at)[0];
      if (!task || task.at > time) break;
      tasks.delete(task);
      now = task.at;
      task.callback();
      await Promise.resolve();
    }
    now = time;
  };
  registry.begin(target, "runtime-1");
  const initialDeadline = registry.snapshot(target)?.deadlineAt;
  registry.snapshot(target);
  registry.snapshot(target);
  expect(registry.snapshot(target)?.deadlineAt).toBe(initialDeadline);
  await advance(1000 + APP_IDLE_TIMEOUT_MS - 1000);
  expect(registry.activity(target, "runtime-1")).toBe(true);
  expect(registry.activity(target, "stale-runtime")).toBe(false);
  await advance(1000 + APP_IDLE_TIMEOUT_MS);
  expect(stop).not.toHaveBeenCalled();
  await advance(registry.snapshot(target)!.deadlineAt);
  expect(stop).toHaveBeenCalledExactlyOnceWith(target, "runtime-1");
  await vi.waitFor(() => expect(registry.snapshot(target)?.stoppedForIdle).toBe(true));
  registry.begin(target, "runtime-2");
  expect(registry.snapshot(target, "runtime-1")).toBeUndefined();
  registry.close();
  expect(tasks.size).toBe(0);
});

test("Local actor retirement shortens a shared clock to Relay using the last interaction", async () => {
  let now = 1000;
  const tasks = new Set<{ at: number; callback(): void }>();
  const stop = vi.fn(async () => {});
  const target = { workspaceId: "workspace", scriptName: "app" };
  const localOwner = {},
    relayOwner = {},
    foreignOwner = {};
  let local: "local" | "unknown" = "local";
  const changed = vi.fn();
  const registry = new AppIdleRegistry({
    idleSettings: TWO_HOURS_LOCAL,
    stop,
    changed,
    now: () => now,
    schedule(callback, delayMs) {
      const task = { at: now + delayMs, callback };
      tasks.add(task);
      return () => tasks.delete(task);
    },
  });
  registry.begin(target, "runtime", { owner: localOwner, route: () => local });
  const startedAt = now;
  registry.begin(target, "runtime", { owner: relayOwner, route: () => "relay" });
  expect(tasks.size).toBe(1);
  now += 10 * 60_000;
  local = "unknown";
  registry.reconcileActor(foreignOwner);
  expect(tasks.size).toBe(1);
  registry.reconcileActor(localOwner);
  expect(tasks.size).toBe(1);
  // Advance scheduler only: no snapshot/activity is used to make reconciliation happen.
  const advance = async (end: number) => {
    while (true) {
      const task = [...tasks].sort((a, b) => a.at - b.at)[0];
      if (!task || task.at > end) break;
      tasks.delete(task);
      now = task.at;
      task.callback();
      for (let turn = 0; turn < 6; turn++) await Promise.resolve();
    }
    now = end;
  };
  await advance(startedAt + APP_RELAY_IDLE_TIMEOUT_MS - 1);
  expect(stop).not.toHaveBeenCalled();
  await advance(startedAt + APP_RELAY_IDLE_TIMEOUT_MS);
  expect(stop).toHaveBeenCalledExactlyOnceWith(target, "runtime");
  registry.close();
  registry.reconcileActor(localOwner);
  expect(tasks.size).toBe(0);
});
