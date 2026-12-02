import { expect, test, vi } from "vitest";
import { startDiscoveryPolling, type DiscoveryPollEnvironment } from "./discovery-polling";

function fixture() {
  let clock = 0;
  let foreground = true;
  let pending: { callback: () => void; deadline: number; delay: number } | null = null;
  let wake: (() => void) | null = null;
  const unsubscribe = vi.fn(() => {
    wake = null;
  });
  const read = vi.fn();
  const environment: DiscoveryPollEnvironment = {
    now: () => clock,
    isForeground: () => foreground,
    schedule: (callback, delay) => {
      const timer = { callback, delay, deadline: clock + delay };
      pending = timer;
      return () => {
        if (pending === timer) pending = null;
      };
    },
    subscribeWake: (callback) => {
      wake = callback;
      return unsubscribe;
    },
  };
  const stop = startDiscoveryPolling(read, environment);
  return {
    read,
    stop,
    unsubscribe,
    get delay() {
      return pending?.delay;
    },
    tick(lag = 0) {
      if (!pending) throw new Error("Missing timer");
      const timer = pending;
      pending = null;
      clock = timer.deadline + lag;
      timer.callback();
    },
    foreground(value: boolean) {
      foreground = value;
    },
    wake() {
      wake?.();
    },
  };
}

function pressure(f: ReturnType<typeof fixture>) {
  for (let i = 0; i < 6; i++) f.tick();
  for (let i = 0; i < 3; i++) f.tick(300);
}

test("startup and capable devices retain immediate and five-second discovery", () => {
  const f = fixture();
  expect(f.read).toHaveBeenCalledOnce();
  for (let i = 0; i < 30; i++) {
    f.tick();
    expect(f.delay).toBe(5_000);
  }
  expect(f.read).toHaveBeenCalledTimes(31);
  f.stop();
});

test("sustained foreground scheduling delays reduce passive polling and recover", () => {
  const f = fixture();
  for (let i = 0; i < 6; i++) f.tick();
  f.tick(300);
  f.tick(300);
  expect(f.delay).toBe(5_000);
  f.tick(300);
  expect(f.delay).toBe(15_000);
  f.tick();
  f.tick();
  expect(f.delay).toBe(15_000);
  f.tick();
  expect(f.delay).toBe(5_000);
  f.stop();
});

test("cold startup, isolated delays and hidden timer throttling do not classify pressure", () => {
  const f = fixture();
  f.tick(300);
  f.tick(300);
  f.tick(300);
  expect(f.delay).toBe(5_000);
  for (let i = 0; i < 4; i++) f.tick();
  f.tick(300);
  f.tick();
  f.tick(300);
  expect(f.delay).toBe(5_000);
  f.stop();
});

test("a hidden client stops reading and re-arms only when it is foreground again", () => {
  const f = fixture();
  const before = f.read.mock.calls.length;
  f.foreground(false);
  // The timer armed while visible fires once, reads nothing and leaves none behind.
  f.tick(10_000);
  expect(f.read).toHaveBeenCalledTimes(before);
  expect(f.delay).toBeUndefined();
  f.foreground(true);
  f.wake();
  expect(f.read).toHaveBeenCalledTimes(before + 1);
  expect(f.delay).toBe(5_000);
  f.stop();
});

test("returning to the app immediately refreshes and restores fast cadence", () => {
  const f = fixture();
  pressure(f);
  expect(f.delay).toBe(15_000);
  const count = f.read.mock.calls.length;
  f.foreground(false);
  f.wake();
  expect(f.read).toHaveBeenCalledTimes(count);
  f.foreground(true);
  f.wake();
  expect(f.read).toHaveBeenCalledTimes(count + 1);
  expect(f.delay).toBe(5_000);
  f.wake();
  expect(f.read).toHaveBeenCalledTimes(count + 1);
  f.tick(300);
  f.tick(300);
  f.tick(300);
  expect(f.delay).toBe(5_000);
  f.stop();
});

test("disposal cancels the owned timer and wake subscription", () => {
  const f = fixture();
  f.stop();
  expect(f.delay).toBeUndefined();
  expect(f.unsubscribe).toHaveBeenCalledOnce();
  f.wake();
  expect(f.read).toHaveBeenCalledOnce();
});

test("a watcher can supply its own steady-state interval, re-read before each timer, never below the constrained rate", () => {
  let clock = 0;
  let pending: { callback: () => void; deadline: number; delay: number } | null = null;
  const environment: DiscoveryPollEnvironment = {
    now: () => clock,
    isForeground: () => true,
    schedule: (callback, delay) => {
      const timer = { callback, delay, deadline: clock + delay };
      pending = timer;
      return () => {
        if (pending === timer) pending = null;
      };
    },
    subscribeWake: () => () => undefined,
  };
  let interval = 300_000;
  const stop = startDiscoveryPolling(vi.fn(), environment, { intervalMs: () => interval });
  expect(pending!.delay).toBe(300_000);
  interval = 60_000;
  const timer = pending!;
  pending = null;
  clock = timer.deadline;
  timer.callback();
  expect(pending!.delay).toBe(60_000);
  stop();
});
