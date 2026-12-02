import { describe, expect, it, vi } from "vitest";
import {
  WATCH_REFRESH_HOLD_MS,
  createWatchBackgroundRefresh,
  type WatchRefreshPorts,
} from "./background-refresh";
import { WATCH_BACKGROUND_ACCESS_MS, createWatchPresence } from "./presence";

function presence() {
  const state = { front: true, admitted: true, refused: false, now: 0 };
  const probe = vi.fn(async () => true);
  const value = createWatchPresence({
    appActive: () => state.front,
    admitted: () => state.admitted,
    refused: () => state.refused,
    probe,
    now: () => state.now,
  });
  return { state, probe, value };
}

describe("watch presence", () => {
  it("follows the app's own access gate while in front", async () => {
    const { state, probe, value } = presence();
    expect(value.phoneActive()).toBe(true);
    expect(await value.admit()).toBe(true);
    // A recheck pauses everything without asking from the background.
    state.admitted = false;
    expect(value.phoneActive()).toBe(false);
    expect(value.permitted()).toBe(false);
    expect(value.blocked()).toBe(false);
    expect(await value.admit()).toBe(false);
    expect(probe).not.toHaveBeenCalled();
  });

  it("asks again away from the front, and only trusts the answer briefly", async () => {
    const { state, probe, value } = presence();
    state.front = false;
    // The gate pauses in the background, so nothing is permitted before the answer.
    state.admitted = false;
    expect(value.permitted()).toBe(false);
    expect(await value.admit()).toBe(true);
    expect(value.permitted()).toBe(true);
    expect(value.phoneActive()).toBe(false);
    await value.admit();
    expect(probe).toHaveBeenCalledTimes(1);
    state.now = WATCH_BACKGROUND_ACCESS_MS;
    probe.mockResolvedValueOnce(false);
    expect(await value.admit()).toBe(false);
    expect(value.permitted()).toBe(false);
    expect(value.blocked()).toBe(true);
  });

  it("shares one check between concurrent asks and refuses a failed one", async () => {
    const { state, probe, value } = presence();
    state.front = false;
    probe.mockRejectedValueOnce(new Error("unavailable"));
    expect(await Promise.all([value.admit(), value.admit()])).toEqual([false, false]);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it("never asks after a foreground refusal", async () => {
    const { state, probe, value } = presence();
    state.front = false;
    state.refused = true;
    expect(await value.admit()).toBe(false);
    expect(value.blocked()).toBe(true);
    expect(probe).not.toHaveBeenCalled();
  });

  it("discards an answer that arrives after returning to the front", async () => {
    const { state, probe, value } = presence();
    state.front = false;
    let answer!: (allowed: boolean) => void;
    probe.mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    );
    const late = value.admit();
    await Promise.resolve();
    value.reset();
    answer(true);
    expect(await late).toBe(false);
    expect(value.permitted()).toBe(false);
  });
});

function computers(ids = ["a", "b"]) {
  const state = {
    now: 0,
    connected: new Set<string>(),
    current: new Set<string>(),
    released: [] as string[],
  };
  const pending = new Map<string, () => void>();
  const ports: WatchRefreshPorts = {
    serverIds: () => ids,
    connect: (serverId) =>
      new Promise<void>((resolve) => {
        pending.set(serverId, resolve);
      }),
    demand: (serverId) => () => {
      state.released.push(serverId);
    },
    current: (serverId) => state.current.has(serverId),
    now: () => state.now,
    wait: vi.fn(async (ms: number) => {
      // The hold runs after the answer, so it must not move the time the answer is measured by.
      if (ms !== WATCH_REFRESH_HOLD_MS) state.now += ms;
      await Promise.resolve();
    }),
  };
  return { state, ports, verify: (serverId: string) => pending.get(serverId)?.() };
}

describe("watch background refresh", () => {
  it("does not trust a list until its connection has been checked", async () => {
    const { state, ports } = computers(["a"]);
    // The list looks current, but the socket has not answered yet.
    state.current.add("a");
    expect(await createWatchBackgroundRefresh(ports)()).toBe(false);
    expect(state.now).toBeGreaterThanOrEqual(12_000);
  });

  it("answers as soon as every computer is current, then releases the lists", async () => {
    const { state, ports, verify } = computers(["a"]);
    const prepare = createWatchBackgroundRefresh(ports);
    const result = prepare();
    await Promise.resolve();
    verify("a");
    state.current.add("a");
    expect(await result).toBe(true);
    expect(state.now).toBeLessThan(2_000);
    expect(ports.wait).toHaveBeenLastCalledWith(WATCH_REFRESH_HOLD_MS);
    await vi.waitFor(() => expect(state.released).toEqual(["a"]));
  });

  it("does not hold the answer for a computer that is offline", async () => {
    const { state, ports, verify } = computers();
    const result = createWatchBackgroundRefresh(ports)();
    await Promise.resolve();
    verify("a");
    state.current.add("a");
    expect(await result).toBe(true);
    expect(state.now).toBeGreaterThanOrEqual(4_000);
    expect(state.now).toBeLessThan(12_000);
  });

  it("shares one run between concurrent asks and has nothing to do without computers", async () => {
    const { ports } = computers(["a"]);
    const demand = vi.spyOn(ports, "demand");
    const prepare = createWatchBackgroundRefresh(ports);
    await Promise.all([prepare(), prepare()]);
    expect(demand).toHaveBeenCalledTimes(1);
    expect(await createWatchBackgroundRefresh(computers([]).ports)()).toBe(false);
  });
});
