import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ACCOUNT_STATUS_POLL_INTERVAL_MS, createAccountStatusPoller } from "./status-poll";

vi.mock("../runtime", () => ({
  getAccountBridge: () => undefined,
  getAccountSessionGeneration: () => 0,
}));
vi.mock("../discovery-poll-environment", () => ({ createDiscoveryPollEnvironment: () => ({}) }));

const fixture = {
  foreground: true,
  generation: 0,
  wake: new Set<() => void>(),
  session: new Set<() => void>(),
  request: vi.fn(),
};
function make() {
  return createAccountStatusPoller({
    environment: {
      now: () => Date.now(),
      schedule: (callback, delayMs) => {
        const timer = setTimeout(callback, delayMs);
        return () => clearTimeout(timer);
      },
      isForeground: () => fixture.foreground,
      subscribeWake: (callback) => {
        fixture.wake.add(callback);
        return () => fixture.wake.delete(callback);
      },
    },
    request: fixture.request,
    generation: () => fixture.generation,
    subscribeSession: (listener) => {
      fixture.session.add(listener);
      return () => fixture.session.delete(listener);
    },
  });
}
beforeEach(() => {
  vi.useFakeTimers();
  fixture.foreground = true;
  fixture.generation = 0;
  fixture.wake.clear();
  fixture.session.clear();
  fixture.request.mockReset().mockResolvedValue({ phase: "signed-out" });
});
afterEach(() => vi.useRealTimers());

test("three subscribers share one timer and one request per tick", async () => {
  const poller = make();
  const ticks = [vi.fn(), vi.fn(), vi.fn()];
  const stops = ticks.map((tick) => poller.subscribe(tick));
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(ACCOUNT_STATUS_POLL_INTERVAL_MS);
  for (const tick of ticks) expect(tick).toHaveBeenCalledTimes(1);
  await Promise.all(ticks.map(() => poller.request()));
  expect(fixture.request).toHaveBeenCalledTimes(1);
  stops.forEach((stop) => stop());
});

test("pauses while hidden and refreshes immediately on foreground", () => {
  const poller = make();
  const tick = vi.fn();
  const stop = poller.subscribe(tick);
  fixture.foreground = false;
  vi.advanceTimersByTime(ACCOUNT_STATUS_POLL_INTERVAL_MS);
  expect(tick).toHaveBeenCalledTimes(1); // the timer already armed fires once, then does not re-arm
  vi.advanceTimersByTime(ACCOUNT_STATUS_POLL_INTERVAL_MS * 5);
  expect(tick).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
  fixture.foreground = true;
  fixture.wake.forEach((wake) => wake());
  expect(tick).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(ACCOUNT_STATUS_POLL_INTERVAL_MS);
  expect(tick).toHaveBeenCalledTimes(3);
  stop();
});

test("hidden wake does not tick", () => {
  const poller = make();
  const tick = vi.fn();
  const stop = poller.subscribe(tick);
  fixture.foreground = false;
  fixture.wake.forEach((wake) => wake());
  expect(tick).not.toHaveBeenCalled();
  stop();
});

test("sign-in and sign-out ticks immediately", () => {
  const poller = make();
  const tick = vi.fn();
  const stop = poller.subscribe(tick);
  fixture.session.forEach((listener) => listener());
  expect(tick).toHaveBeenCalledTimes(1);
  stop();
});

test("a new account generation never reuses an in-flight request", async () => {
  const poller = make();
  let resolveFirst: (value: unknown) => void = () => {};
  fixture.request.mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve)));
  fixture.request.mockResolvedValueOnce({ phase: "connected", userId: "b" });
  const first = poller.request();
  expect(poller.request()).toBe(first);
  fixture.generation = 1;
  await expect(poller.request()).resolves.toEqual({ phase: "connected", userId: "b" });
  expect(fixture.request).toHaveBeenCalledTimes(2);
  resolveFirst({ phase: "connected", userId: "a" });
  await first;
});

test("cleanup stops the timer and listeners; the last unsubscribe is idempotent", () => {
  const poller = make();
  const stopA = poller.subscribe(vi.fn());
  const stopB = poller.subscribe(vi.fn());
  stopA();
  expect(vi.getTimerCount()).toBe(1);
  stopB();
  stopB();
  expect(vi.getTimerCount()).toBe(0);
  expect(fixture.wake.size).toBe(0);
  expect(fixture.session.size).toBe(0);
  const again = poller.subscribe(vi.fn());
  expect(vi.getTimerCount()).toBe(1);
  again();
});

test("a throwing subscriber does not stop the others", () => {
  const poller = make();
  const healthy = vi.fn();
  const stops = [
    poller.subscribe(() => {
      throw new Error("x");
    }),
    poller.subscribe(healthy),
  ];
  vi.advanceTimersByTime(ACCOUNT_STATUS_POLL_INTERVAL_MS);
  expect(healthy).toHaveBeenCalledTimes(1);
  stops.forEach((stop) => stop());
});
