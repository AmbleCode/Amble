import { beforeEach, expect, test, vi } from "vitest";

const openRelay = vi.hoisted(() => vi.fn());
const openPinned = vi.hoisted(() => vi.fn());
const exchange = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
const selectSource = vi.hoisted(() => vi.fn(() => "10.0.0.3"));

vi.mock("../../../daemon/encrypted-relay.js", () => ({
  openEncryptedRelayChannel: openRelay,
  openPinnedEncryptedChannel: openPinned,
  exchange,
}));
vi.mock("./route-discovery.js", () => ({ discoverRoutes: async () => [] }));
vi.mock("../../../daemon/lan-interface.js", () => ({ selectLanSourceAddress: selectSource }));

beforeEach(() => vi.clearAllMocks());

test("owner LAN channels bind the selected interface", async () => {
  const { openOwnerChannel } = await import("./owner-channel.js");
  const offer = {
    kind: "amble-owner-lan-v1" as const,
    serverId: "server",
    daemonPublicKeyB64: "key",
    endpoint: { address: "10.0.0.81", port: 6792 },
  };
  await openOwnerChannel(offer);
  expect(selectSource).toHaveBeenCalledWith("10.0.0.81");
  expect(openPinned).toHaveBeenCalledWith(
    offer,
    "ws://10.0.0.81:6792/api/owner-lan/connect",
    undefined,
    { localAddress: "10.0.0.3" },
  );
  expect(openRelay).not.toHaveBeenCalled();
});

test("relay owner channels preserve the relay call without LAN binding", async () => {
  const { openOwnerChannel } = await import("./owner-channel.js");
  const offer = {
    serverId: "server",
    daemonPublicKeyB64: "key",
    relayEndpoint: "wss://relay",
    relayUseTls: true,
  };
  await openOwnerChannel(offer);
  expect(openRelay).toHaveBeenCalledWith(offer, undefined);
  expect(selectSource).not.toHaveBeenCalled();
  expect(openPinned).not.toHaveBeenCalled();
});

const identity = { serverId: "server", daemonPublicKeyB64: "A".repeat(43) + "=" };
const relayPaired = { ...identity, relayEndpoint: "relay.example:443", relayUseTls: true };
const lanOffer = {
  kind: "amble-owner-lan-v1" as const,
  ...identity,
  endpoint: { address: "10.0.0.81", port: 6792 },
};
const overlayOffer = {
  kind: "amble-owner-overlay-v1" as const,
  ...identity,
  endpoint: { address: "100.101.102.103", port: 6793 },
};

test("a relay-paired computer is reached over its saved LAN address without the relay", async () => {
  const { ownerRequest } = await import("./owner-channel.js");
  openRelay.mockRejectedValue(new Error("PREVIEW_DISCONNECTED"));
  openPinned.mockResolvedValue({ close: vi.fn() });
  await expect(
    ownerRequest(relayPaired, { type: "probe" }, undefined, { routes: { lanOffer } }),
  ).resolves.toEqual({ ok: true });
  expect(openPinned.mock.calls[0]?.[1]).toBe("ws://10.0.0.81:6792/api/owner-lan/connect");
  expect(openRelay).not.toHaveBeenCalled();
});

test("routes are tried LAN first, then the overlay network, then the relay", async () => {
  const { ownerRequest } = await import("./owner-channel.js");
  const tried: string[] = [];
  openPinned.mockImplementation(async (_offer: unknown, url: string) => {
    tried.push(url.includes("10.0.0.81") ? "lan" : "overlay");
    throw new Error("PREVIEW_DISCONNECTED");
  });
  openRelay.mockImplementation(async () => {
    tried.push("relay");
    return { close: vi.fn() };
  });
  await ownerRequest(relayPaired, { type: "probe" }, undefined, {
    routes: { lanOffer, overlayOffer },
  });
  expect(tried).toEqual(["lan", "overlay", "relay"]);
});
