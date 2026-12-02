import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { startLagAwareDeadline } from "./workspace-git-watch-deadline.js";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function createDeadline(timeoutMs: number) {
  let clockMs = 0;
  const onExpire = vi.fn();
  const deadline = startLagAwareDeadline({
    timeoutMs,
    checkIntervalMs: 250,
    lagThresholdMs: 100,
    now: () => clockMs,
    onExpire,
  });
  const step = async (elapsedMs = 250): Promise<void> => {
    clockMs += elapsedMs;
    await vi.advanceTimersByTimeAsync(250);
  };
  return { deadline, onExpire, step, advanceClock: (ms: number) => (clockMs += ms) };
}

test("expires after the timeout on a healthy loop", async () => {
  const { onExpire, step } = createDeadline(10_000);
  for (let index = 0; index < 39; index += 1) await step();
  expect(onExpire).not.toHaveBeenCalled();
  await step();
  expect(onExpire).toHaveBeenCalledTimes(1);
  expect(onExpire).toHaveBeenCalledWith({ elapsedMs: 10_000, discountedLagMs: 0 });
});

test("does not count an event-loop stall against the deadline", async () => {
  const { onExpire, step, advanceClock } = createDeadline(10_000);
  for (let index = 0; index < 8; index += 1) await step();
  // A 161 s stall: the next timer callback runs only after the clock jumped.
  advanceClock(161_000);
  await vi.advanceTimersByTimeAsync(250);
  expect(onExpire).not.toHaveBeenCalled();

  // 2.25 s were spent healthy, so 7.75 s (31 ticks) remain.
  for (let index = 0; index < 30; index += 1) await step();
  expect(onExpire).not.toHaveBeenCalled();
  await step();
  expect(onExpire).toHaveBeenCalledTimes(1);
  const stats = onExpire.mock.calls[0]?.[0] as { discountedLagMs: number; elapsedMs: number };
  expect(stats.discountedLagMs).toBeGreaterThan(160_000);
  expect(stats.elapsedMs - stats.discountedLagMs).toBeGreaterThanOrEqual(10_000);
});

test("small timer jitter is not treated as a stall", async () => {
  const { onExpire, step } = createDeadline(1_000);
  for (let index = 0; index < 3; index += 1) await step(260);
  expect(onExpire).not.toHaveBeenCalled();
  await step(260);
  expect(onExpire).toHaveBeenCalledTimes(1);
  expect(onExpire.mock.calls[0]?.[0].discountedLagMs).toBe(0);
});

test("cancel prevents expiry and leaves no timers behind", async () => {
  const { deadline, onExpire, step } = createDeadline(1_000);
  await step();
  deadline.cancel();
  expect(vi.getTimerCount()).toBe(0);
  for (let index = 0; index < 8; index += 1) await step();
  expect(onExpire).not.toHaveBeenCalled();
});
