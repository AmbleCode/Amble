import { afterEach, expect, test, vi } from "vitest";
import { openDiscoveredOwnerChannel, sharedOwnerDiscovery } from "./index.js";
import type { OwnerConnectionOffer } from "@amble/protocol/owner-lan";

const offer = {
  serverId: "saved-host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};
const nearby = { address: "192.168.1.20", port: 6792, transport: "http" };
const overlay = {
  kind: "amble-owner-overlay-v1" as const,
  serverId: offer.serverId,
  daemonPublicKeyB64: offer.daemonPublicKeyB64,
  endpoint: { address: "100.101.102.103", port: 6792 },
};
const learnedLan = {
  kind: "amble-owner-lan-v1" as const,
  serverId: offer.serverId,
  daemonPublicKeyB64: offer.daemonPublicKeyB64,
  endpoint: { address: "192.168.1.44", port: 6792 },
};
const channel = () => ({ close: vi.fn() });
afterEach(() => vi.useRealTimers());

test("observes skipped learned routes, discovery, handshake and winner without changing selection", async () => {
  const events: Array<{ stage: string; outcome: string; durationMs: number }> = [];
  const opened = channel();
  const open = vi.fn(async () => opened);
  expect(
    await openDiscoveredOwnerChannel(
      { offer },
      open,
      async () => [nearby],
      undefined,
      undefined,
      (event) => events.push(event),
    ),
  ).toBe(opened);
  expect(events.map(({ stage, outcome }) => [stage, outcome])).toEqual([
    ["learned_lan", "skipped"],
    ["learned_overlay", "skipped"],
    ["discovery_scan", "success"],
    ["discovered_handshake", "success"],
    ["winner_selection", "success"],
  ]);
  expect(events.every((event) => event.durationMs >= 0)).toBe(true);
  expect(open).toHaveBeenCalledOnce();
});

test("a throwing timing observer cannot interrupt a pinned relay fallback", async () => {
  const opened = channel();
  expect(
    await openDiscoveredOwnerChannel(
      { offer },
      async () => opened,
      async () => [],
      undefined,
      undefined,
      () => {
        throw new Error("observer unavailable");
      },
    ),
  ).toBe(opened);
});

test("a learned overlay route is preferred before discovery and relay", async () => {
  const direct = channel(),
    selected = vi.fn();
  const open = vi.fn(async () => direct);
  const discover = vi.fn(async () => [nearby]);
  expect(
    await openDiscoveredOwnerChannel(
      { offer, overlayOffer: overlay },
      open,
      discover,
      undefined,
      selected,
    ),
  ).toBe(direct);
  expect(open).toHaveBeenCalledExactlyOnceWith(overlay, expect.any(AbortSignal));
  expect(discover).not.toHaveBeenCalled();
  expect(selected).toHaveBeenCalledExactlyOnceWith({
    type: "directTcp",
    endpoint: "100.101.102.103:6792",
  });
});

test("an authenticated LAN route is preferred without multicast discovery", async () => {
  const direct = channel(),
    selected = vi.fn();
  const open = vi.fn(async () => direct);
  const discover = vi.fn(async () => []);
  expect(
    await openDiscoveredOwnerChannel(
      { offer, lanOffer: learnedLan },
      open,
      discover,
      undefined,
      selected,
    ),
  ).toBe(direct);
  expect(open).toHaveBeenCalledExactlyOnceWith(learnedLan, expect.any(AbortSignal));
  expect(discover).not.toHaveBeenCalled();
  expect(selected).toHaveBeenCalledExactlyOnceWith({
    type: "directTcp",
    endpoint: "192.168.1.44:6792",
  });
});

test("a substituted overlay record fails closed before networking", async () => {
  const open = vi.fn(async () => channel());
  await expect(
    openDiscoveredOwnerChannel(
      { offer, overlayOffer: { ...overlay, serverId: "spoofed" } },
      open,
      async () => [nearby],
    ),
  ).rejects.toThrow("OWNER_IDENTITY_DENIED");
  expect(open).not.toHaveBeenCalled();
});

test("a stalled overlay route falls back to discovery and relay", async () => {
  vi.useFakeTimers();
  let finish!: (value: ReturnType<typeof channel>) => void;
  const late = channel(),
    remote = channel();
  const open = vi.fn(async (route: OwnerConnectionOffer) =>
    "kind" in route
      ? new Promise<ReturnType<typeof channel>>((resolve) => {
          finish = resolve;
        })
      : remote,
  );
  const pending = openDiscoveredOwnerChannel(
    { offer, overlayOffer: overlay },
    open,
    async () => [],
  );
  await vi.advanceTimersByTimeAsync(1500);
  expect(await pending).toBe(remote);
  expect(open.mock.calls[0]?.[1]?.aborted).toBe(true);
  finish(late);
  await vi.advanceTimersByTimeAsync(0);
  expect(late.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

test("relay pairing tries discovered addresses with its saved identity, never discovery identity", async () => {
  const direct = channel(),
    selected = vi.fn();
  const open = vi.fn(async () => direct);
  const discover = vi.fn(async () => [
    { ...nearby, serverId: "spoofed", daemonPublicKeyB64: "spoofed" },
  ]);
  expect(await openDiscoveredOwnerChannel({ offer }, open, discover, undefined, selected)).toBe(
    direct,
  );
  expect(open).toHaveBeenCalledExactlyOnceWith(
    {
      kind: "amble-owner-lan-v1",
      serverId: offer.serverId,
      daemonPublicKeyB64: offer.daemonPublicKeyB64,
      endpoint: { address: nearby.address, port: nearby.port },
    },
    expect.any(AbortSignal),
  );
  expect(selected).toHaveBeenCalledExactlyOnceWith({
    type: "directTcp",
    endpoint: "192.168.1.20:6792",
  });
  expect(direct.close).not.toHaveBeenCalled();
});

test("a rejected pin falls back to the saved relay without adopting discovery authority", async () => {
  const remote = channel(),
    selected = vi.fn();
  const open = vi.fn(async (route: OwnerConnectionOffer) => {
    if ("kind" in route) throw new Error("E2EE_IDENTITY_DENIED");
    return remote;
  });
  expect(
    await openDiscoveredOwnerChannel({ offer }, open, async () => [nearby], undefined, selected),
  ).toBe(remote);
  expect(open).toHaveBeenLastCalledWith(offer, expect.any(AbortSignal));
  expect(selected).toHaveBeenCalledExactlyOnceWith({
    type: "relay",
    endpoint: offer.relayEndpoint,
  });
});

test("ignores public, malformed, TLS and duplicate discovery endpoints", async () => {
  const open = vi.fn(async (_route: OwnerConnectionOffer) => channel());
  await openDiscoveredOwnerChannel({ offer }, open, async () => [
    { ...nearby, address: "8.8.8.8" },
    { ...nearby, address: "127.0.0.1" },
    { ...nearby, address: "host.example" },
    { ...nearby, port: 0 },
    { ...nearby, transport: "https" },
    nearby,
    nearby,
  ]);
  expect(open).toHaveBeenCalledOnce();
  expect(open.mock.calls[0]?.[0]).toMatchObject({ endpoint: { address: nearby.address } });
});

test("LAN deadline falls back and closes a late socket", async () => {
  vi.useFakeTimers();
  let finish!: (value: ReturnType<typeof channel>) => void;
  const late = channel(),
    remote = channel();
  const open = vi.fn(async (route: OwnerConnectionOffer, _signal?: AbortSignal) =>
    "kind" in route
      ? new Promise<ReturnType<typeof channel>>((resolve) => {
          finish = resolve;
        })
      : remote,
  );
  const pending = openDiscoveredOwnerChannel({ offer }, open, async () => [nearby]);
  await vi.advanceTimersByTimeAsync(1500);
  expect(await pending).toBe(remote);
  expect(open.mock.calls[0]?.[1]?.aborted).toBe(true);
  finish(late);
  await vi.advanceTimersByTimeAsync(0);
  expect(late.close).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

test("a winning LAN socket cancels other candidates, including late completions", async () => {
  let finish!: (value: ReturnType<typeof channel>) => void;
  const winner = channel(),
    late = channel();
  const open = vi.fn(async (route: OwnerConnectionOffer, _signal?: AbortSignal) => {
    if ("kind" in route && route.endpoint.address === nearby.address) return winner;
    return new Promise<ReturnType<typeof channel>>((resolve) => {
      finish = resolve;
    });
  });
  expect(
    await openDiscoveredOwnerChannel({ offer }, open, async () => [
      nearby,
      { ...nearby, address: "192.168.1.21" },
    ]),
  ).toBe(winner);
  expect(open.mock.calls[1]?.[1]?.aborted).toBe(true);
  finish(late);
  await vi.waitFor(() => expect(late.close).toHaveBeenCalledOnce());
  expect(winner.close).not.toHaveBeenCalled();
});

test("discovery failure and a stalled scanner retain bounded relay fallback", async () => {
  vi.useFakeTimers();
  const open = vi.fn(async () => channel());
  await openDiscoveredOwnerChannel({ offer }, open, async () => {
    throw new Error("NET_DISCOVERY_BLOCKED");
  });
  expect(open).toHaveBeenCalledExactlyOnceWith(offer, expect.any(AbortSignal));
  open.mockClear();
  const pending = openDiscoveredOwnerChannel({ offer }, open, () => new Promise(() => {}));
  await vi.advanceTimersByTimeAsync(6500);
  await pending;
  expect(open).toHaveBeenCalledExactlyOnceWith(offer, expect.any(AbortSignal));
  expect(vi.getTimerCount()).toBe(0);
});

test.each(["discovery", "handshake"])("cancellation during %s never opens relay", async (stage) => {
  const observed: string[] = [];
  const controller = new AbortController(),
    open = vi.fn(
      (_route: OwnerConnectionOffer) => new Promise<ReturnType<typeof channel>>(() => {}),
    );
  const discover = vi.fn(() =>
    stage === "discovery" ? new Promise<unknown>(() => {}) : Promise.resolve([nearby]),
  );
  const pending = openDiscoveredOwnerChannel(
    { offer },
    open,
    discover,
    controller.signal,
    undefined,
    (event) => observed.push(`${event.stage}:${event.outcome}`),
  );
  const rejected = expect(pending).rejects.toThrow("OWNER_CONNECTION_CLOSED");
  if (stage === "handshake") await vi.waitFor(() => expect(open).toHaveBeenCalledOnce());
  else await vi.waitFor(() => expect(discover).toHaveBeenCalledOnce());
  controller.abort();
  await rejected;
  expect(open.mock.calls.every(([route]) => "kind" in route)).toBe(true);
  expect(observed).toContain(
    `${stage === "discovery" ? "discovery_scan" : "discovered_handshake"}:cancelled`,
  );
});

test("mandatory encryption upgrade denial never retries through relay", async () => {
  const open = vi.fn(async () => {
    throw new Error("E2EE_UPDATE_REQUIRED");
  });
  await expect(openDiscoveredOwnerChannel({ offer }, open, async () => [nearby])).rejects.toThrow(
    "E2EE_UPDATE_REQUIRED",
  );
  expect(open).toHaveBeenCalledOnce();
});

test("an old Nearby address finds the host's current LAN address before relay", async () => {
  const lan = {
    kind: "amble-owner-lan-v1" as const,
    serverId: offer.serverId,
    daemonPublicKeyB64: offer.daemonPublicKeyB64,
    endpoint: { address: nearby.address, port: nearby.port },
  };
  const current = { ...nearby, address: "192.168.1.22" };
  const discover = vi.fn(async () => [current]),
    selected = vi.fn();
  const remote = channel();
  const open = vi.fn(async (route: OwnerConnectionOffer) => {
    if ("kind" in route && route.endpoint.address === nearby.address)
      throw new Error("PREVIEW_DISCONNECTED");
    return "kind" in route ? channel() : remote;
  });
  await openDiscoveredOwnerChannel(
    { offer: lan, relayOffer: offer },
    open,
    discover,
    undefined,
    selected,
  );
  expect(discover).toHaveBeenCalledOnce();
  expect(
    open.mock.calls.map(([route]) => ("kind" in route ? route.endpoint.address : "relay")),
  ).toEqual([nearby.address, "relay", current.address]);
  expect(selected).toHaveBeenCalledExactlyOnceWith({
    type: "directTcp",
    endpoint: "192.168.1.22:6792",
  });
  expect(remote.close).toHaveBeenCalledOnce();
});

test("Nearby fallback reports relay when no pinned LAN route responds", async () => {
  const lan = {
    kind: "amble-owner-lan-v1" as const,
    serverId: offer.serverId,
    daemonPublicKeyB64: offer.daemonPublicKeyB64,
    endpoint: { address: nearby.address, port: nearby.port },
  };
  const selected = vi.fn();
  const remote = channel();
  const open = vi.fn(async (route: OwnerConnectionOffer) => {
    if ("kind" in route) throw new Error("PREVIEW_DISCONNECTED");
    return remote;
  });
  expect(
    await openDiscoveredOwnerChannel(
      { offer: lan, relayOffer: offer },
      open,
      async () => [nearby],
      undefined,
      selected,
    ),
  ).toBe(remote);
  expect(selected).toHaveBeenCalledExactlyOnceWith({
    type: "relay",
    endpoint: offer.relayEndpoint,
  });
  expect(remote.close).not.toHaveBeenCalled();
});

test("an upgrade denial racing another candidate closes that candidate without admitting or falling back", async () => {
  const raced = channel(),
    selected = vi.fn();
  const open = vi.fn(async (route: OwnerConnectionOffer) => {
    if ("kind" in route && route.endpoint.address === nearby.address)
      throw new Error("E2EE_UPDATE_REQUIRED");
    return raced;
  });
  await expect(
    openDiscoveredOwnerChannel(
      { offer },
      open,
      async () => [nearby, { ...nearby, address: "192.168.1.21" }],
      undefined,
      selected,
    ),
  ).rejects.toThrow("E2EE_UPDATE_REQUIRED");
  expect(selected).not.toHaveBeenCalled();
  expect(raced.close).toHaveBeenCalled();
  expect(open.mock.calls.every(([route]) => "kind" in route)).toBe(true);
});

test("an already canceled request does not start discovery or networking", async () => {
  const controller = new AbortController(),
    open = vi.fn(),
    discover = vi.fn();
  controller.abort();
  await expect(
    openDiscoveredOwnerChannel({ offer }, open, discover, controller.signal),
  ).rejects.toThrow("OWNER_CONNECTION_CLOSED");
  expect(open).not.toHaveBeenCalled();
  expect(discover).not.toHaveBeenCalled();
});

test("concurrent hosts share a scan and the result expires without a background timer", async () => {
  vi.useFakeTimers();
  const scan = vi.fn(async () => [nearby]),
    discover = sharedOwnerDiscovery(scan);
  const first = discover(),
    second = discover();
  expect(first).toBe(second);
  await first;
  await discover();
  expect(scan).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(30001);
  await discover();
  expect(scan).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});
