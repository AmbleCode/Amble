import { beforeEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  available: true,
  events: "available" as "available" | "missing" | "throwing",
  discoverHosts: vi.fn(),
  listeners: new Set<(payload: unknown) => void>(),
  removes: vi.fn(),
}));
vi.mock("expo", () => ({
  requireOptionalNativeModule: () =>
    fixture.available
      ? {
          discoverHosts: fixture.discoverHosts,
          addListener:
            fixture.events === "missing"
              ? undefined
              : (_event: string, listener: (payload: unknown) => void) => {
                  if (fixture.events === "throwing") throw new Error("events unavailable");
                  fixture.listeners.add(listener);
                  return {
                    remove: () => {
                      fixture.listeners.delete(listener);
                      fixture.removes();
                    },
                  };
                },
        }
      : null,
}));

beforeEach(() => {
  vi.resetModules();
  vi.useRealTimers();
  fixture.available = true;
  fixture.events = "available";
  fixture.discoverHosts.mockReset();
  fixture.listeners.clear();
  fixture.removes.mockReset();
});

const host = { address: "192.168.1.20", port: 6792 };

it("does not cache an empty or cancelled scan over a newly available computer", async () => {
  const { discoverNearbyOwnerHosts } = await import("./native-discovery");
  fixture.discoverHosts.mockResolvedValueOnce([]).mockResolvedValueOnce([host]);
  await expect(discoverNearbyOwnerHosts()).resolves.toEqual([]);
  await expect(discoverNearbyOwnerHosts()).resolves.toEqual([host]);
  expect(fixture.discoverHosts).toHaveBeenCalledTimes(2);
});

it("lets the pairing picker require fresher results while saved reconnection retains its cache", async () => {
  vi.useFakeTimers();
  const { discoverNearbyOwnerHosts } = await import("./native-discovery");
  const joined = { address: "192.168.1.21", port: 6792 };
  fixture.discoverHosts.mockResolvedValueOnce([host]).mockResolvedValueOnce([host, joined]);
  await discoverNearbyOwnerHosts();
  await vi.advanceTimersByTimeAsync(2000);
  await expect(discoverNearbyOwnerHosts()).resolves.toEqual([host]);
  await expect(discoverNearbyOwnerHosts({ maxAgeMs: 1000 })).resolves.toEqual([host, joined]);
  expect(fixture.discoverHosts).toHaveBeenCalledTimes(2);
});

it("shares one 30-second result between callers and rescans only when forced", async () => {
  vi.useFakeTimers();
  const { discoverNearbyOwnerHosts } = await import("./native-discovery");
  fixture.discoverHosts.mockResolvedValue([host]);
  const first = await discoverNearbyOwnerHosts();
  await expect(discoverNearbyOwnerHosts()).resolves.toEqual(first);
  expect(fixture.discoverHosts).toHaveBeenCalledTimes(1);
  await expect(discoverNearbyOwnerHosts({ force: true })).resolves.toEqual([host]);
  expect(fixture.discoverHosts).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(30_001);
  await discoverNearbyOwnerHosts();
  expect(fixture.discoverHosts).toHaveBeenCalledTimes(3);
});

it("reports new, cached, forced and expired results without changing cache behavior", async () => {
  vi.useFakeTimers();
  const { discoverNearbyOwnerHosts } = await import("./native-discovery");
  fixture.discoverHosts.mockResolvedValue([host]);
  const states: string[] = [];
  const onState = (state: string) => states.push(state);
  await discoverNearbyOwnerHosts({ onState });
  await discoverNearbyOwnerHosts({ onState });
  await discoverNearbyOwnerHosts({ force: true, onState });
  await vi.advanceTimersByTimeAsync(30_001);
  await discoverNearbyOwnerHosts({ onState });
  expect(states).toEqual(["new", "cached", "forced", "expired"]);
  expect(fixture.discoverHosts).toHaveBeenCalledTimes(3);
});

it("reports a shared in-flight scan and ignores observer failures", async () => {
  const { discoverNearbyOwnerHosts } = await import("./native-discovery");
  let finish!: (hosts: unknown[]) => void;
  fixture.discoverHosts.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const first = discoverNearbyOwnerHosts({
    onState: () => {
      throw new Error("profiler");
    },
  });
  const states: string[] = [];
  const second = discoverNearbyOwnerHosts({ onState: (state) => states.push(state) });
  expect(first).toBe(second);
  finish([host]);
  await first;
  expect(states).toEqual(["shared"]);
});

it("bounds a native result to 32 hosts", async () => {
  const { discoverNearbyOwnerHosts } = await import("./native-discovery");
  fixture.discoverHosts.mockResolvedValue(
    Array.from({ length: 40 }, (_, index) => ({ address: `192.168.1.${index}`, port: 6792 })),
  );
  const hosts = (await discoverNearbyOwnerHosts()) as unknown[];
  expect(hosts).toHaveLength(32);
});

it("shares one in-flight scan across concurrent callers", async () => {
  const { discoverNearbyOwnerHosts } = await import("./native-discovery");
  let finish!: (hosts: unknown[]) => void;
  fixture.discoverHosts.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const first = discoverNearbyOwnerHosts();
  const second = discoverNearbyOwnerHosts();
  expect(first).toBe(second);
  finish([host]);
  await expect(first).resolves.toEqual([host]);
  expect(fixture.discoverHosts).toHaveBeenCalledTimes(1);
});

it("reports a blocked scan when the native module is unavailable", async () => {
  fixture.available = false;
  const { discoverNearbyOwnerHosts } = await import("./native-discovery");
  await expect(discoverNearbyOwnerHosts()).rejects.toThrow("NET_DISCOVERY_BLOCKED");
});

it("streams resolved hosts and replays in-flight results to a second caller", async () => {
  const { discoverNearbyOwnerHosts } = await import("./native-discovery");
  let finish!: (hosts: unknown[]) => void;
  fixture.discoverHosts.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const firstUpdate = vi.fn(),
    secondUpdate = vi.fn();
  const first = discoverNearbyOwnerHosts({ onUpdate: firstUpdate });
  for (const listener of fixture.listeners) listener({ hosts: [host] });
  expect(firstUpdate).toHaveBeenCalledExactlyOnceWith([host]);
  const second = discoverNearbyOwnerHosts({ onUpdate: secondUpdate });
  expect(second).toBe(first);
  expect(secondUpdate).toHaveBeenCalledExactlyOnceWith([host]);
  finish([host]);
  await first;
  expect(fixture.discoverHosts).toHaveBeenCalledOnce();
  expect(fixture.listeners.size).toBe(0);
  expect(fixture.removes).toHaveBeenCalledOnce();
});

it("canceling one observer preserves the shared scan and its cache", async () => {
  const { discoverNearbyOwnerHosts } = await import("./native-discovery");
  let finish!: (hosts: unknown[]) => void;
  fixture.discoverHosts.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const controller = new AbortController(),
    update = vi.fn(),
    other = vi.fn();
  const pending = discoverNearbyOwnerHosts({ onUpdate: update, signal: controller.signal });
  const shared = discoverNearbyOwnerHosts({ onUpdate: other });
  controller.abort();
  for (const listener of fixture.listeners) listener({ hosts: [host] });
  expect(update).not.toHaveBeenCalled();
  expect(other).toHaveBeenCalledExactlyOnceWith([host]);
  finish([host]);
  await Promise.all([pending, shared]);
  await expect(discoverNearbyOwnerHosts()).resolves.toEqual([host]);
  expect(fixture.discoverHosts).toHaveBeenCalledOnce();
  expect(fixture.listeners.size).toBe(0);
});

it("a forced scan fences the preceding stream and retains only its newer cache", async () => {
  const { discoverNearbyOwnerHosts } = await import("./native-discovery");
  const finishes: Array<(hosts: unknown[]) => void> = [];
  fixture.discoverHosts.mockImplementation(
    () =>
      new Promise((resolve) => {
        finishes.push(resolve);
      }),
  );
  const older = vi.fn(),
    newer = vi.fn();
  const first = discoverNearbyOwnerHosts({ onUpdate: older });
  const oldListeners = [...fixture.listeners];
  const next = discoverNearbyOwnerHosts({ force: true, onUpdate: newer });
  for (const listener of oldListeners) listener({ hosts: [host] });
  expect(older).not.toHaveBeenCalled();
  for (const listener of fixture.listeners)
    listener({ hosts: [{ ...host, address: "192.168.1.21" }] });
  expect(newer).toHaveBeenCalledOnce();
  finishes[1]!([{ ...host, address: "192.168.1.21" }]);
  await next;
  finishes[0]!([host]);
  await first;
  await expect(discoverNearbyOwnerHosts()).resolves.toEqual([{ ...host, address: "192.168.1.21" }]);
  expect(fixture.listeners.size).toBe(0);
});

it("bounds stream updates and removes subscriptions after failure", async () => {
  const { discoverNearbyOwnerHosts } = await import("./native-discovery");
  let fail!: (error: Error) => void;
  fixture.discoverHosts.mockReturnValue(
    new Promise((_resolve, reject) => {
      fail = reject;
    }),
  );
  const update = vi.fn();
  const pending = discoverNearbyOwnerHosts({ onUpdate: update });
  const rejected = expect(pending).rejects.toThrow("NET_DISCOVERY_BLOCKED");
  for (const listener of fixture.listeners)
    listener({ hosts: Array.from({ length: 40 }, () => host) });
  expect(update.mock.calls[0]?.[0]).toHaveLength(32);
  fail(new Error("NET_DISCOVERY_BLOCKED"));
  await rejected;
  expect(fixture.listeners.size).toBe(0);
});

it.each(["missing", "throwing"] as const)(
  "retains final discovery and caching when native events are %s",
  async (events) => {
    fixture.events = events;
    fixture.discoverHosts.mockResolvedValue([host]);
    const { discoverNearbyOwnerHosts } = await import("./native-discovery");
    const update = vi.fn();
    await expect(discoverNearbyOwnerHosts({ onUpdate: update })).resolves.toEqual([host]);
    await expect(discoverNearbyOwnerHosts()).resolves.toEqual([host]);
    expect(update).not.toHaveBeenCalled();
    expect(fixture.discoverHosts).toHaveBeenCalledOnce();
  },
);

it("separately cancels callers even when they share the same update callback", async () => {
  const { discoverNearbyOwnerHosts } = await import("./native-discovery");
  let finish!: (hosts: unknown[]) => void;
  fixture.discoverHosts.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const update = vi.fn(),
    controller = new AbortController();
  const first = discoverNearbyOwnerHosts({ onUpdate: update, signal: controller.signal });
  const second = discoverNearbyOwnerHosts({ onUpdate: update });
  controller.abort();
  for (const listener of fixture.listeners) listener({ hosts: [host] });
  expect(update).toHaveBeenCalledExactlyOnceWith([host]);
  finish([host]);
  await Promise.all([first, second]);
  expect(fixture.listeners.size).toBe(0);
});
