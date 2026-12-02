import { afterEach, expect, it, vi } from "vitest";
import { mountWatchCompanion } from "./lifetime";
import type { WatchTarget } from "./controller";
import type { WatchBridge } from "./bridge";
import type { WatchSnapshot } from "./contract";

afterEach(() => vi.useRealTimers());
it("coalesces reply updates, publishes removal immediately, and disposes owned work", async () => {
  vi.useFakeTimers();
  let next = 0;
  let targets: WatchTarget[] = [
    {
      serverId: "h",
      agentId: "a",
      identity: "connection",
      title: "Build",
      project: "Garden",
      computer: "Mac",
      status: "working",
      latestReply: "One",
      updatedAt: 1,
    },
  ];
  let changed: (authorityChanged?: boolean) => void = () => {};
  const unsubscribe = vi.fn();
  const publish = vi.fn(async (_snapshot: WatchSnapshot) => {});
  const bridge: WatchBridge = { start: vi.fn(async () => {}), publish, stop: vi.fn() };
  const dispose = mountWatchCompanion(bridge, {
    readTargets: () => targets.slice(),
    send: vi.fn(),
    canSend: () => true,
    now: Date.now,
    uuid: () => `00000000-0000-4000-8000-${String(++next).padStart(12, "0")}`,
    subscribe: (listener) => {
      changed = listener;
      return unsubscribe;
    },
  });
  await Promise.resolve();
  expect(publish).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 10; i++) {
    targets = [{ ...targets[0], latestReply: String(i) }];
    changed(false);
  }
  expect(publish).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1500);
  expect(publish).toHaveBeenCalledTimes(2);
  targets = [];
  changed();
  expect(publish.mock.calls.at(-1)?.[0].agents).toEqual([]);
  const count = publish.mock.calls.length;
  dispose();
  changed();
  await vi.advanceTimersByTimeAsync(5000);
  expect(publish).toHaveBeenCalledTimes(count);
  expect(unsubscribe).toHaveBeenCalledTimes(1);
  expect(bridge.stop).toHaveBeenCalledTimes(1);
});

it("does not publish a late startup after unmount", async () => {
  let started!: () => void;
  const publish = vi.fn(async () => {});
  const bridge: WatchBridge = {
    start: () =>
      new Promise<void>((resolve) => {
        started = resolve;
      }),
    publish,
    stop: vi.fn(),
  };
  const dispose = mountWatchCompanion(bridge, {
    readTargets: () => [],
    send: vi.fn(),
    canSend: () => true,
    now: Date.now,
    uuid: () => "00000000-0000-4000-8000-000000000001",
    subscribe: () => () => {},
  });
  dispose();
  started();
  await Promise.resolve();
  expect(publish).not.toHaveBeenCalled();
});
