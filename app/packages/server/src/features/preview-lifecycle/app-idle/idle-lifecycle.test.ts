import { expect, test, vi } from "vitest";
import { APP_IDLE_TIMEOUT_MS, APP_RELAY_IDLE_TIMEOUT_MS, createAppIdleLifecycle } from "./index.js";

test("Never keeps the last interaction and re-enabling does not create a fresh idle period", async () => {
  const f = clock();
  f.idle.start();
  await f.advance(60_000);
  f.idle.setEnabled(false);
  expect(f.pending.size).toBe(0);
  await f.advance(60_000);
  f.idle.activity();
  await f.advance(60_000);
  f.idle.setTimeoutMs(5 * 60_000);
  f.idle.setEnabled(true);
  expect(f.idle.snapshot()?.deadlineAt).toBe(1000 + 2 * 60_000 + 5 * 60_000);
  await f.advance(4 * 60_000);
  expect(f.stop).toHaveBeenCalledOnce();
  f.idle.dispose();
});

function clock(stop = vi.fn(async () => {})) {
  let now = 1000;
  const pending = new Set<{ at: number; callback(): void }>();
  const changed = vi.fn();
  const idle = createAppIdleLifecycle({
    now: () => now,
    schedule(callback, delayMs) {
      const task = { at: now + delayMs, callback };
      pending.add(task);
      return () => pending.delete(task);
    },
    stop,
    changed,
  });
  const advance = async (duration: number) => {
    const end = now + duration;
    while (true) {
      const task = [...pending].sort((a, b) => a.at - b.at)[0];
      if (!task || task.at > end) break;
      pending.delete(task);
      now = task.at;
      task.callback();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    }
    now = end;
  };
  return { idle, advance, stop, changed, pending };
}

test("warns and stops after two hours despite a connected idle viewer", async () => {
  const fixture = clock();
  fixture.idle.start();
  expect(fixture.idle.snapshot()?.deadlineAt).toBe(1000 + 2 * 60 * 60_000);
  await fixture.advance(5 * 60_000);
  expect(fixture.stop).not.toHaveBeenCalled();
  expect(fixture.idle.snapshot()?.warning).toBe(false);
  await fixture.advance(115 * 60_000 - 30_000);
  expect(fixture.idle.snapshot()).toMatchObject({ warning: true, stoppedForIdle: false });
  await fixture.advance(30_000);
  expect(fixture.stop).toHaveBeenCalledOnce();
  expect(fixture.idle.snapshot()).toMatchObject({ stoppedForIdle: true, stopping: false });
  expect(fixture.idle.activity()).toBe(false);
});

test("accepted activity from any viewer and Keep running reset the common deadline", async () => {
  const fixture = clock();
  fixture.idle.start();
  await fixture.advance(APP_IDLE_TIMEOUT_MS - 10_000);
  expect(fixture.idle.snapshot()?.warning).toBe(true);
  const firstDeadline = fixture.idle.snapshot()!.deadlineAt;
  expect(fixture.idle.activity()).toBe(true);
  expect(fixture.idle.snapshot()!.deadlineAt).toBeGreaterThan(firstDeadline);
  expect(fixture.idle.snapshot()?.warning).toBe(false);
  await fixture.advance(10_000);
  expect(fixture.stop).not.toHaveBeenCalled();
  fixture.idle.dispose();
  expect(fixture.pending.size).toBe(0);
});

test("route period changes keep the last interaction time and retained warning", async () => {
  const fixture = clock();
  fixture.idle.start();
  await fixture.advance(10 * 60_000);
  expect(fixture.idle.setTimeoutMs(APP_RELAY_IDLE_TIMEOUT_MS)).toBe(true);
  expect(fixture.idle.snapshot()?.deadlineAt).toBe(1000 + 30 * 60_000);
  await fixture.advance(19 * 60_000 + 45_000);
  expect(fixture.idle.snapshot()?.warning).toBe(true);
  expect(fixture.idle.setTimeoutMs(APP_IDLE_TIMEOUT_MS)).toBe(true);
  expect(fixture.idle.snapshot()?.deadlineAt).toBe(1000 + 2 * 60 * 60_000);
  expect(fixture.idle.snapshot()?.warning).toBe(false);
  await fixture.advance(90 * 60_000 + 14_999);
  expect(fixture.stop).not.toHaveBeenCalled();
  await fixture.advance(1);
  expect(fixture.stop).toHaveBeenCalledOnce();
});

test("a failed stop remains visible and a stale timer cannot stop a replacement", async () => {
  const failed = clock(
    vi.fn(async () => {
      throw new Error("private failure");
    }),
  );
  failed.idle.start();
  await failed.advance(APP_IDLE_TIMEOUT_MS);
  expect(failed.idle.snapshot()).toMatchObject({ stopFailed: true, stoppedForIdle: false });
  failed.idle.dispose();
  await failed.advance(APP_IDLE_TIMEOUT_MS);
  expect(failed.stop).toHaveBeenCalledOnce();
});

test("a synchronous stop failure is reported without escaping the timer", async () => {
  const failed = clock(
    vi.fn(() => {
      throw new Error("stop failed");
    }),
  );
  failed.idle.start();
  await failed.advance(APP_IDLE_TIMEOUT_MS);
  expect(failed.idle.snapshot()).toMatchObject({ stopFailed: true, stoppedForIdle: false });
  expect(failed.stop).toHaveBeenCalledOnce();
});
