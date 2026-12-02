import { expect, test, vi } from "vitest";
import type { NetworkInterfaceInfo } from "node:os";
import { OWNER_NEARBY_START } from "@getpaseo/protocol/owner-nearby";
import {
  DEFAULT_OWNER_OVERLAY_PORT,
  allowsOwnerOverlayPeer,
  defaultOverlayNetwork,
  overlayNetworkCandidates,
  ownerOverlayAdapters,
  ownerOverlayOptIn,
  selectedOwnerOverlay,
} from "./overlay-network.js";
import { ownerListenerRoute } from "./owner-lan-listener.js";
import { defaultOwnerLanSelection, selectedOwnerLan } from "./owner-lan-network.js";
import { createOwnerOverlayHost } from "./owner-overlay-host.js";

const info = (address: string, internal = false) =>
  [{ address, netmask: "255.255.255.255", family: "IPv4", internal }] as NetworkInterfaceInfo[];

test("an overlay adapter in the shared address range is detected", () => {
  expect(defaultOverlayNetwork({ tailscale0: info("100.101.102.103") })).toEqual({
    interfaceName: "tailscale0",
    address: "100.101.102.103",
  });
  expect(defaultOverlayNetwork({ utun4: info("100.64.0.1") })).not.toBeNull();
  expect(defaultOverlayNetwork({ wg0: info("100.127.255.254") })).not.toBeNull();
});

test("name and range must both match, so unrelated shared-range addresses are ignored", () => {
  expect(defaultOverlayNetwork({ Ethernet: info("100.101.102.103") })).toBeNull();
  expect(defaultOverlayNetwork({ tailscale0: info("10.0.0.5") })).toBeNull();
  expect(defaultOverlayNetwork({ tailscale0: info("192.168.1.20") })).toBeNull();
});

test("shared-range boundaries outside 100.64.0.0/10 are rejected", () => {
  expect(defaultOverlayNetwork({ tailscale0: info("100.63.255.255") })).toBeNull();
  expect(defaultOverlayNetwork({ tailscale0: info("100.128.0.0") })).toBeNull();
  expect(defaultOverlayNetwork({ tailscale0: info("100.64.0.0") })).not.toBeNull();
});

test("internal, loopback and IPv6 addresses are never reported as overlays", () => {
  expect(defaultOverlayNetwork({ tailscale0: info("100.101.102.103", true) })).toBeNull();
  expect(defaultOverlayNetwork({ Loopback: info("127.0.0.1", true) })).toBeNull();
  expect(
    defaultOverlayNetwork({
      utun4: [
        {
          address: "fd7a:115c:a1e0::1",
          netmask: "ffff:ffff:ffff:ffff::",
          family: "IPv6",
          internal: false,
        },
      ] as NetworkInterfaceInfo[],
    }),
  ).toBeNull();
});

test("several candidates are ordered deterministically", () => {
  const candidates = overlayNetworkCandidates({
    wg0: info("100.70.0.2"),
    tailscale0: info("100.101.102.103"),
  });
  expect(candidates.map((item) => item.interfaceName)).toEqual(["tailscale0", "wg0"]);
  expect(overlayNetworkCandidates({})).toEqual([]);
});

test("an overlay address is never an eligible nearby LAN selection", () => {
  const interfaces = { tailscale0: info("100.101.102.103") };
  expect(defaultOwnerLanSelection(interfaces)).toBeNull();
  for (const address of ["100.64.0.0", "100.101.102.103", "100.127.255.255"])
    expect(() => selectedOwnerLan({ interfaceName: "tailscale0", address }, interfaces)).toThrow();
});

test("overlay listener eligibility requires the overlay adapter and the shared range", () => {
  const interfaces = { tailscale0: info("100.101.102.103") };
  expect(
    selectedOwnerOverlay({ interfaceName: "tailscale0", address: "100.101.102.103" }, interfaces),
  ).toEqual({ address: "100.101.102.103", port: DEFAULT_OWNER_OVERLAY_PORT });
  expect(
    selectedOwnerOverlay(
      { interfaceName: "tailscale0", address: "100.101.102.103", port: 7000 },
      interfaces,
    ).port,
  ).toBe(7000);
  for (const selection of [
    { interfaceName: "tailscale0", address: "192.168.1.20" },
    { interfaceName: "Ethernet", address: "100.101.102.103" },
    { interfaceName: "tailscale0", address: "100.63.255.255" },
    { interfaceName: "tailscale0", address: "8.8.8.8" },
    { interfaceName: "tailscale0", address: "127.0.0.1" },
  ])
    expect(() => selectedOwnerOverlay(selection, interfaces)).toThrow("OWNER_OVERLAY_UNAVAILABLE");
});

test("overlay peers must match the selected address and the shared range", () => {
  const interfaces = { tailscale0: info("100.101.102.103") };
  const selection = { interfaceName: "tailscale0", address: "100.101.102.103" };
  expect(allowsOwnerOverlayPeer(selection, "100.101.102.103", "100.101.102.104", interfaces)).toBe(
    true,
  );
  for (const peer of [undefined, "192.168.1.20", "8.8.8.8", "127.0.0.1", "::1", "0.0.0.0"])
    expect(allowsOwnerOverlayPeer(selection, "100.101.102.103", peer, interfaces)).toBe(false);
  expect(allowsOwnerOverlayPeer(selection, "100.101.102.104", "100.101.102.104", interfaces)).toBe(
    false,
  );
  expect(allowsOwnerOverlayPeer(selection, "100.101.102.103", "100.101.102.104", {})).toBe(false);
});

test("overlay reconnect is opt-in and off unless explicitly enabled", () => {
  expect(ownerOverlayOptIn({})).toBe(false);
  expect(ownerOverlayOptIn({ PASEO_OWNER_OVERLAY: "0" })).toBe(false);
  expect(ownerOverlayOptIn({ PASEO_OWNER_OVERLAY: "1" })).toBe(true);
});

test("the overlay listener serves only the pinned reconnect path", () => {
  for (const url of [
    "/api/direct-pairing/request",
    OWNER_NEARBY_START,
    "/api/nearby/finish",
    "/api/nearby/request",
    "/api/remote-access/lan",
  ])
    expect(ownerListenerRoute({ mode: "overlay", url, pairing: true })).toBe("denied");
  expect(
    ownerListenerRoute({ mode: "lan", url: "/api/direct-pairing/request", pairing: false }),
  ).toBe("request");
  expect(ownerListenerRoute({ mode: "lan", url: OWNER_NEARBY_START, pairing: true })).toBe("code");
  expect(ownerListenerRoute({ mode: "lan", url: OWNER_NEARBY_START, pairing: false })).toBe(
    "denied",
  );
});

const adapter = (address: string, netmask: string) =>
  [{ address, netmask, family: "IPv4", internal: false }] as NetworkInterfaceInfo[];
const chosen = (interfaceName: string, address: string) => ({
  interfaceName,
  address,
  chosen: true,
});

test("a chosen adapter with a subnet admits only that subnet", () => {
  const interfaces = { zt0: adapter("10.147.17.5", "255.255.255.0") };
  const selection = chosen("zt0", "10.147.17.5");
  const allows = (peer: string, local = "10.147.17.5") =>
    allowsOwnerOverlayPeer(selection, local, peer, interfaces);
  expect(allows("10.147.17.9")).toBe(true);
  for (const peer of ["10.147.18.9", "10.147.17.0", "10.147.17.255", "192.168.1.2", "8.8.8.8"])
    expect(allows(peer)).toBe(false);
  expect(allows("10.147.17.9", "0.0.0.0")).toBe(false);
});

test("a point-to-point adapter admits its private block, never other attached networks", () => {
  const interfaces = {
    wg0: adapter("10.8.0.2", "255.255.255.255"),
    Ethernet: adapter("10.1.1.20", "255.255.255.0"),
  };
  const selection = chosen("wg0", "10.8.0.2");
  const allows = (peer: string) => allowsOwnerOverlayPeer(selection, "10.8.0.2", peer, interfaces);
  expect(allows("10.8.0.1")).toBe(true);
  expect(allows("10.200.3.4")).toBe(true);
  for (const peer of ["10.1.1.5", "10.1.1.20", "192.168.1.5", "100.64.0.1", "8.8.8.8"])
    expect(allows(peer)).toBe(false);
});

test("a chosen adapter refuses public, wildcard, loopback and ambiguous addresses", () => {
  for (const [address, netmask] of [
    ["8.8.8.8", "255.255.255.0"],
    ["25.1.2.3", "255.0.0.0"],
    ["169.254.3.4", "255.255.0.0"],
    ["0.0.0.0", "0.0.0.0"],
    ["10.0.0.5", "0.0.0.0"],
    ["10.0.0.5", "254.0.0.0"],
    ["10.0.0.5", "255.0.255.0"],
  ])
    expect(() =>
      selectedOwnerOverlay(chosen("vpn", address!), { vpn: adapter(address!, netmask!) }),
    ).toThrow("OWNER_OVERLAY_UNAVAILABLE");
  expect(() =>
    selectedOwnerOverlay(chosen("wg0", "10.8.0.2"), {
      wg0: adapter("10.8.0.2", "255.255.255.255"),
      Ethernet: adapter("10.8.0.9", "255.255.255.0"),
    }),
  ).toThrow("OWNER_OVERLAY_NETWORK_OVERLAP");
  expect(
    ownerOverlayAdapters({
      Loopback: info("127.0.0.1", true),
      public: adapter("8.8.8.8", "255.255.255.0"),
      wt0: adapter("100.92.0.4", "255.255.0.0"),
    }),
  ).toEqual([{ interfaceName: "wt0", address: "100.92.0.4", peers: "100.92.0.0/16" }]);
});

function hostFixture(options: { consent: boolean; nearby?: string[] }) {
  let saved: { interfaceName: string; address: string } | null = null;
  const table: Record<string, NetworkInterfaceInfo[]> = {
    zt0: adapter("10.147.17.5", "255.255.255.0"),
  };
  const create = () =>
    createOwnerOverlayHost({
      store: {
        read: () => saved,
        write: async (value) => {
          saved = value;
        },
      },
      consent: () => options.consent,
      environment: {},
      identity: { serverId: "host", daemonPublicKeyB64: "A".repeat(43) + "=" },
      nearbyInterfaces: () => options.nearby ?? [],
      logger: { warn: () => {} },
      interfaces: () => table,
      rearmIntervalMs: 10,
    });
  const doors = () => {
    const close = vi.fn(async () => {});
    return {
      listen: vi.fn(async (selection: { address: string }, _onClose: () => void) => ({
        available: () => true,
        endpoint: { address: selection.address, port: 6792 },
        close,
      })),
      preview: vi.fn(async () => ({ available: () => true, endpoint: "preview", close })),
      changed: vi.fn(),
    };
  };
  return { create, doors, table, saved: () => saved };
}

test("choosing an adapter never turns overlay reconnect on", async () => {
  const fixture = hostFixture({ consent: false });
  const host = fixture.create();
  await host.request({ adapter: { interfaceName: "zt0", address: "10.147.17.5" } });
  const restarted = fixture.create();
  const doors = fixture.doors();
  await restarted.start(doors);
  expect(doors.listen).not.toHaveBeenCalled();
  expect(restarted.offer()).toBeNull();
  await restarted.close();
});

test("an adapter used by Nearby access or with a public address is not saved", async () => {
  const fixture = hostFixture({ consent: false, nearby: ["zt0"] });
  const host = fixture.create();
  const choice = { interfaceName: "zt0", address: "10.147.17.5" };
  expect((await host.request({ adapter: choice })).code).toBe(
    "OWNER_OVERLAY_ADAPTER_IN_NEARBY_USE",
  );
  expect((await host.request({ adapter: { interfaceName: "zt0", address: "8.8.8.8" } })).code).toBe(
    "OWNER_OVERLAY_UNAVAILABLE",
  );
  await expect(host.request({ adapter: choice, enabled: true })).rejects.toThrow();
  expect(fixture.saved()).toBeNull();
  await host.close();
});

test("a private route stays out of ready and a missing adapter is waited for, not replaced", async () => {
  vi.useFakeTimers();
  try {
    const fixture = hostFixture({ consent: true });
    await fixture.create().request({ adapter: { interfaceName: "zt0", address: "10.147.17.5" } });
    const vpn = fixture.table.zt0!;
    delete fixture.table.zt0;
    fixture.table.tailscale0 = info("100.101.102.103");
    const host = fixture.create();
    const doors = fixture.doors();
    await host.start(doors);
    await vi.advanceTimersByTimeAsync(50);
    expect(doors.listen).not.toHaveBeenCalled();
    expect(host.state().code).toBe("OWNER_OVERLAY_ADAPTER_UNAVAILABLE");
    fixture.table.zt0 = vpn;
    await vi.advanceTimersByTimeAsync(20);
    expect(doors.listen).toHaveBeenCalledOnce();
    expect(doors.listen.mock.calls[0]![0].address).toBe("10.147.17.5");
    expect(host.offer()?.endpoint.address).toBe("10.147.17.5");
    expect(host.readyOffer()).toBeUndefined();
    // The listener closed itself (sleep, VPN off): it is reopened on the same adapter.
    doors.listen.mock.calls[0]![1]();
    await vi.advanceTimersByTimeAsync(20);
    expect(doors.listen).toHaveBeenCalledTimes(2);
    await host.close();
  } finally {
    vi.useRealTimers();
  }
});
