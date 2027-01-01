import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { EnrollmentRecord } from "./enrollment-client";
import type { OwnerConnectionOffer } from "@getpaseo/protocol/owner-lan";

const fixture = vi.hoisted(() => ({
  discoverHosts: vi.fn(),
  listeners: new Set<(payload: unknown) => void>(),
  read: vi.fn(),
  open: vi.fn(),
  exchange: vi.fn(),
}));
vi.mock("expo", () => ({
  requireOptionalNativeModule: () => ({
    discoverHosts: fixture.discoverHosts,
    addListener: (_event: string, listener: (payload: unknown) => void) => {
      fixture.listeners.add(listener);
      return { remove: () => fixture.listeners.delete(listener) };
    },
  }),
}));
vi.mock("./owner-channel", () => ({ openOwnerChannel: fixture.open }));
vi.mock("./store.native", () => ({
  readOwnerRecord: fixture.read,
  saveOwnerLanOffer: vi.fn(),
  saveOwnerOverlayOffer: vi.fn(),
  saveOwnerRelayOffer: vi.fn(),
}));
vi.mock("@/utils/native-encrypted-relay", () => ({ exchange: fixture.exchange }));
vi.mock("@/performance/connect-budget", () => ({
  beginConnectBudget: vi.fn(),
  disposeConnectBudget: vi.fn(),
  endConnectStage: vi.fn(),
  startConnectStage: vi.fn(),
  markDiscoveryState: vi.fn(),
  routeTimingObserver: () => vi.fn(),
}));

const identity = { serverId: "host", daemonPublicKeyB64: "A".repeat(43) + "=" };
const record: EnrollmentRecord = {
  principalId: "owner",
  label: "Phone",
  credential: "saved-credential",
  permissions: ["workspace.read"],
  offer: { ...identity, relayEndpoint: "relay.example.test:443", relayUseTls: true },
};
const host = { address: "192.168.1.20", port: 6792, transport: "http" };
const channel = () => ({
  close: vi.fn(),
  send: vi.fn(),
  message: vi.fn(() => vi.fn()),
  closed: vi.fn(() => vi.fn()),
});
// Compiled once here, outside any test's time limit. A cold import that outlives the limit leaves
// its test running, and that attempt then dials during the next one.
await import("./transport.native");
await import("./native-discovery");

function emit(hosts: unknown) {
  expect(fixture.listeners.size).toBe(1);
  for (const listener of fixture.listeners) listener({ hosts });
}
function pendingScan() {
  let finish!: (hosts: unknown) => void;
  fixture.discoverHosts.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  return { finish };
}
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.resetAllMocks();
  fixture.listeners.clear();
  fixture.read.mockResolvedValue(record);
  fixture.exchange.mockResolvedValue({ type: "lyre.owner.ready" });
});
afterEach(() => vi.useRealTimers());

it("the native transport admits a streamed pinned host before scan completion", async () => {
  const scan = pendingScan(),
    direct = channel(),
    opened = vi.fn(),
    failed = vi.fn();
  fixture.open.mockImplementation(async (offer: OwnerConnectionOffer) => {
    if ("kind" in offer && offer.endpoint.address === "192.168.1.19")
      throw new Error("E2EE_IDENTITY_DENIED");
    return direct;
  });
  const { ownerTransport } = await import("./transport.native");
  const transport = ownerTransport(record.offer.serverId);
  transport.onOpen(opened);
  transport.onError(failed);
  await vi.advanceTimersByTimeAsync(100);
  emit([{ ...host, address: "192.168.1.19" }]);
  await vi.advanceTimersByTimeAsync(0);
  expect(fixture.exchange).not.toHaveBeenCalled();
  expect(opened).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(100);
  emit([{ ...host, serverId: "spoofed", daemonPublicKeyB64: "spoofed" }]);
  await vi.advanceTimersByTimeAsync(0);
  expect(opened).toHaveBeenCalledOnce();
  expect(failed).not.toHaveBeenCalled();
  expect(fixture.open).toHaveBeenLastCalledWith(
    {
      kind: "amble-owner-lan-v1",
      ...identity,
      endpoint: { address: host.address, port: host.port },
    },
    expect.any(AbortSignal),
  );
  expect(fixture.open.mock.calls.every(([offer]) => "kind" in offer)).toBe(true);
  expect(fixture.exchange).toHaveBeenCalledExactlyOnceWith(direct, {
    type: "lyre.owner.admit",
    credential: record.credential,
  });
  expect(transport.getConnectionRoute?.()).toEqual({
    type: "directTcp",
    endpoint: `${host.address}:${host.port}`,
  });
  // The scanner can finish and fill the shared cache after this route has won.
  emit([{ ...host, address: "192.168.1.21" }]);
  expect(fixture.open).toHaveBeenCalledTimes(2);
  scan.finish([host]);
  await vi.advanceTimersByTimeAsync(0);
  expect(fixture.listeners.size).toBe(0);
  transport.close();
  expect(direct.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it("closing a native streamed attempt retires admission while preserving the shared scan", async () => {
  const scan = pendingScan(),
    late = channel(),
    opened = vi.fn();
  let finishOpen!: (value: ReturnType<typeof channel>) => void;
  fixture.open.mockReturnValue(
    new Promise((resolve) => {
      finishOpen = resolve;
    }),
  );
  const { ownerTransport } = await import("./transport.native");
  const { discoverNearbyOwnerHosts } = await import("./native-discovery");
  const other = vi.fn();
  const shared = discoverNearbyOwnerHosts({ onUpdate: other });
  const transport = ownerTransport(record.offer.serverId);
  transport.onOpen(opened);
  await vi.advanceTimersByTimeAsync(100);
  emit([host]);
  await vi.advanceTimersByTimeAsync(0);
  expect(fixture.open).toHaveBeenCalledOnce();
  const signal = fixture.open.mock.calls[0]?.[1] as AbortSignal;
  transport.close();
  expect(signal.aborted).toBe(true);
  finishOpen(late);
  await vi.advanceTimersByTimeAsync(0);
  expect(late.close).toHaveBeenCalledOnce();
  expect(fixture.exchange).not.toHaveBeenCalled();
  expect(opened).not.toHaveBeenCalled();
  emit([{ ...host, address: "192.168.1.21" }]);
  expect(other).toHaveBeenCalledTimes(2);
  expect(fixture.open).toHaveBeenCalledOnce();
  scan.finish([host]);
  await shared;
  await expect(discoverNearbyOwnerHosts()).resolves.toEqual([host]);
  expect(fixture.discoverHosts).toHaveBeenCalledOnce();
  expect(fixture.listeners.size).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});
