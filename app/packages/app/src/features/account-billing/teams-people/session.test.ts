import { afterEach, expect, test, vi } from "vitest";
import { createPeopleSession, PeopleUnavailable } from "./session";

const userId = "11111111-1111-4111-8111-111111111111";
const reply = { userId, teams: [], board: null, invite: null };
afterEach(() => vi.useRealTimers());

function fixture() {
  const lifetime = new AbortController();
  let identity = { userId, generation: 1 };
  const listeners = new Set<() => void>();
  const read = vi.fn(async () => identity);
  const exchange = vi.fn(async () => reply);
  const store = createPeopleSession({
    lifetime: lifetime.signal,
    read,
    exchange,
    current: (value) =>
      value.userId === identity.userId && value.generation === identity.generation,
    createId: () => "retry-id",
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  });
  const stop = store.start();
  store.setActive(true);
  return {
    store,
    stop,
    lifetime,
    read,
    exchange,
    listeners,
    retire: () => {
      identity = { userId: "22222222-2222-4222-8222-222222222222", generation: 2 };
      for (const listener of listeners) listener();
    },
  };
}
const settle = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

test("snapshot notifications retain starting listeners during reentrant subscription changes", async () => {
  const f = fixture();
  await settle();
  const calls: string[] = [];
  const later = () => calls.push("later");
  let unsubscribeLater: (() => void) | undefined;
  const unsubscribeFirst = f.store.subscribe(() => {
    calls.push("first");
    unsubscribeSecond();
    unsubscribeLater = f.store.subscribe(later);
  });
  const unsubscribeSecond = f.store.subscribe(() => calls.push("second"));
  try {
    f.store.setActive(false);
    expect(calls).toEqual(["first", "second"]);
    f.store.setActive(true);
    expect(calls).toEqual(["first", "second", "first", "later"]);
    await settle();
  } finally {
    unsubscribeFirst();
    unsubscribeSecond();
    unsubscribeLater?.();
    f.stop();
  }
});

test("keeps a stable snapshot across unchanged status polls, without credentials", async () => {
  vi.useFakeTimers();
  const f = fixture();
  await settle();
  const before = f.store.getSnapshot();
  expect(before.phase).toBe("ready");
  expect(Object.keys(before).sort()).toEqual([
    "active",
    "createId",
    "exchange",
    "phase",
    "reason",
    "scope",
    "userId",
  ]);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(f.store.getSnapshot()).toBe(before);
  f.stop();
  await settle();
  expect(vi.getTimerCount()).toBe(0);
});

test("retires captured API methods and late replies synchronously on account changes", async () => {
  const f = fixture();
  await settle();
  let finish!: (value: typeof reply) => void;
  f.exchange.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const old = f.store.getSnapshot();
  const inFlight = old.exchange({ kind: "list", teamId: null });
  const rejection = expect(inFlight).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  f.retire();
  expect(f.store.getSnapshot().scope).toBeNull();
  finish(reply);
  await rejection;
  await expect(old.exchange({ kind: "list", teamId: null })).rejects.toThrow(
    "ACCOUNT_AUTH_REQUIRED",
  );
  await settle();
  expect(f.store.getSnapshot().userId).not.toBe(userId);
  f.stop();
});

test("hidden surfaces stop polling but still receive account retirement", async () => {
  vi.useFakeTimers();
  const f = fixture();
  await settle();
  f.store.setActive(false);
  const calls = f.read.mock.calls.length;
  await vi.advanceTimersByTimeAsync(30_000);
  expect(f.read).toHaveBeenCalledTimes(calls);
  f.retire();
  expect(f.store.getSnapshot().scope).toBeNull();
  f.store.setActive(true);
  await settle();
  expect(f.store.getSnapshot().phase).toBe("ready");
  f.stop();
});

test("installation disposal removes listeners/timers and rejects retained methods", async () => {
  vi.useFakeTimers();
  const f = fixture();
  await settle();
  const before = f.store.getSnapshot();
  f.lifetime.abort();
  await settle();
  expect(f.store.getSnapshot().phase).toBe("unavailable");
  expect(f.listeners.size).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
  await expect(before.exchange({ kind: "list", teamId: null })).rejects.toThrow(
    "ACCOUNT_AUTH_REQUIRED",
  );
  f.stop();
});

test("times out stalled status reads and clears a pending deadline on disposal", async () => {
  vi.useFakeTimers();
  const f = fixture();
  await settle();
  f.read.mockImplementation(() => new Promise(() => {}));
  await vi.advanceTimersByTimeAsync(10_000);
  f.lifetime.abort();
  await settle();
  expect(vi.getTimerCount()).toBe(0);
  f.stop();
});

test("an unavailable account says why, and follows the reason as it changes", async () => {
  vi.useFakeTimers();
  const read = vi.fn<() => Promise<never>>(async () => {
    throw new PeopleUnavailable("signing-in");
  });
  const store = createPeopleSession({
    lifetime: new AbortController().signal,
    read,
    exchange: async () => reply,
    current: () => true,
    createId: () => "retry-id",
    subscribe: () => () => {},
  });
  const stop = store.start();
  store.setActive(true);
  await settle();
  expect(store.getSnapshot()).toMatchObject({ phase: "unavailable", reason: "signing-in" });
  read.mockRejectedValue(new Error("offline"));
  await vi.advanceTimersByTimeAsync(10_000);
  expect(store.getSnapshot()).toMatchObject({ phase: "unavailable", reason: "unreachable" });
  stop();
});
