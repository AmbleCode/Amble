import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { OwnerConnectionOffer } from "@getpaseo/protocol/owner-lan";
import { openDiscoveredOwnerChannel } from "./index.js";
import { DIRECT_PREFERENCE_MS, RELAY_HEAD_START_MS } from "./route-race.js";

const identity = { serverId: "host", daemonPublicKeyB64: "A".repeat(43) + "=" };
const offer = { ...identity, relayEndpoint: "relay.example.test:443", relayUseTls: true };
const lanOffer = {
  ...identity,
  kind: "lyre-owner-lan-v1" as const,
  endpoint: { address: "192.168.1.2", port: 6792 },
};
const overlayOffer = {
  ...identity,
  kind: "amble-owner-overlay-v1" as const,
  endpoint: { address: "100.101.102.103", port: 6792 },
};
const record = { offer, lanOffer, overlayOffer };
const channel = () => ({ close: vi.fn() });
type Channel = ReturnType<typeof channel>;
const stalled = () => new Promise<Channel>(() => {});
const noScan = () => new Promise<unknown>(() => {});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function track<T>(pending: Promise<T>) {
  const state: { value?: T; error?: unknown } = {};
  void pending.then(
    (value) => (state.value = value),
    (error: unknown) => (state.error = error),
  );
  return state;
}

test("stale nearby addresses and a long scan cannot starve the relay", async () => {
  const relay = channel();
  const open = vi.fn(async (route: OwnerConnectionOffer) => ("kind" in route ? stalled() : relay));
  const state = track(openDiscoveredOwnerChannel(record, open, noScan));
  await vi.advanceTimersByTimeAsync(RELAY_HEAD_START_MS - 1);
  expect(open.mock.calls.some(([route]) => !("kind" in route))).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(open.mock.calls.some(([route]) => !("kind" in route))).toBe(true);
  await vi.advanceTimersByTimeAsync(DIRECT_PREFERENCE_MS);
  expect(state.value).toBe(relay);
  expect(relay.close).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

test("a nearby route that answers while the relay waits is preferred, and the relay closes", async () => {
  const relay = channel(),
    nearby = channel(),
    selected = vi.fn();
  const open = vi.fn(async (route: OwnerConnectionOffer) => {
    if (!("kind" in route)) return relay;
    if (route.endpoint.address === lanOffer.endpoint.address) return stalled();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return nearby;
  });
  const state = track(openDiscoveredOwnerChannel(record, open, noScan, undefined, selected));
  // LAN gives up at 1.5 s; the overlay answers one second later.
  await vi.advanceTimersByTimeAsync(2600);
  expect(state.value).toBe(nearby);
  expect(relay.close).toHaveBeenCalledOnce();
  expect(selected).toHaveBeenCalledExactlyOnceWith({
    type: "directTcp",
    endpoint: "100.101.102.103:6792",
  });
});

test("a quick nearby route never contacts the relay", async () => {
  const nearby = channel();
  const open = vi.fn(async (_route: OwnerConnectionOffer) => nearby);
  const state = track(openDiscoveredOwnerChannel(record, open, noScan));
  await vi.advanceTimersByTimeAsync(RELAY_HEAD_START_MS * 2);
  expect(state.value).toBe(nearby);
  expect(open).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

test("an unreachable relay does not end a nearby attempt that is still running", async () => {
  const nearby = channel();
  const open = vi.fn(async (route: OwnerConnectionOffer) => {
    if (!("kind" in route)) throw new Error("PREVIEW_DISCONNECTED");
    if (route.endpoint.address === lanOffer.endpoint.address) return stalled();
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return nearby;
  });
  const state = track(openDiscoveredOwnerChannel(record, open, noScan));
  await vi.advanceTimersByTimeAsync(2800);
  expect(state.value).toBe(nearby);
});

test("with no route at all the relay's failure is reported", async () => {
  const open = vi.fn(async (route: OwnerConnectionOffer): Promise<Channel> => {
    throw new Error("kind" in route ? "NEARBY_FAILED" : "PREVIEW_DISCONNECTED");
  });
  const state = track(openDiscoveredOwnerChannel(record, open, async () => []));
  await vi.advanceTimersByTimeAsync(0);
  expect(state.error).toMatchObject({ message: "PREVIEW_DISCONNECTED" });
  expect(vi.getTimerCount()).toBe(0);
});

test.each(["cancel", "upgrade"])(
  "%s after the relay opened closes it and selects nothing",
  async (reason) => {
    const relay = channel(),
      selected = vi.fn(),
      controller = new AbortController();
    const open = vi.fn(async (route: OwnerConnectionOffer) => {
      if (!("kind" in route)) return relay;
      if (route.endpoint.address === lanOffer.endpoint.address) return stalled();
      await new Promise((resolve) => setTimeout(resolve, 1000));
      throw new Error("E2EE_UPDATE_REQUIRED");
    });
    const state = track(
      openDiscoveredOwnerChannel(record, open, noScan, controller.signal, selected),
    );
    await vi.advanceTimersByTimeAsync(RELAY_HEAD_START_MS);
    if (reason === "cancel") controller.abort();
    await vi.advanceTimersByTimeAsync(1100);
    expect(state.error).toMatchObject({
      message: reason === "cancel" ? "OWNER_CONNECTION_CLOSED" : "E2EE_UPDATE_REQUIRED",
    });
    expect(relay.close).toHaveBeenCalledOnce();
    expect(selected).not.toHaveBeenCalled();
  },
);
