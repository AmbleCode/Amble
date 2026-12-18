import { beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  directory: vi.fn(),
  token: vi.fn(),
  pairings: vi.fn(),
  repair: vi.fn(),
  hosts: [] as unknown[],
  desktop: true,
}));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () =>
    fixture.desktop ? { remoteOwner: { enrollAccount: async () => ({}) } } : null,
}));
vi.mock("@/features/account-billing/account", () => ({
  getAccountBridge: () => ({ directory: fixture.directory }),
  getAccountAccessToken: fixture.token,
  getAccountSessionGeneration: () => 1,
  isAccountSessionCurrent: () => true,
}));
vi.mock("@/features/remote-routes/remote-access/client", () => ({
  listSavedOwnerConnections: fixture.pairings,
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getHosts: () => fixture.hosts,
    repairAccountConnection: fixture.repair,
  }),
}));

import { findAccountPairing, pairSavedComputer } from "./saved-computer-pairing";

const key = "A".repeat(43) + "=";
const offer = {
  serverId: "srv_mac",
  daemonPublicKeyB64: key,
  relayEndpoint: "relay.example:443",
  relayUseTls: true,
};
const ssh = { id: "ssh:office", type: "remoteSsh", host: "office" };
const listed = () => ({
  phase: "available",
  userId: "123e4567-e89b-42d3-a456-426614174000",
  code: null,
  entries: [
    {
      offer: { ...offer, hostname: "MacBook" },
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    },
  ],
});

beforeEach(() => {
  fixture.desktop = true;
  fixture.hosts = [{ serverId: offer.serverId, accountPaired: false, connections: [ssh] }];
  fixture.directory.mockReset().mockResolvedValue(listed());
  fixture.token.mockReset().mockResolvedValue(null);
  fixture.pairings.mockReset().mockResolvedValue([]);
  fixture.repair.mockReset().mockResolvedValue({});
});

describe("a computer reached only over Remote SSH", () => {
  it("is offered account pairing, and pairs on desktop without a screen token", async () => {
    await expect(findAccountPairing(offer.serverId)).resolves.toEqual(offer);
    await pairSavedComputer(offer);
    expect(fixture.repair).toHaveBeenCalledWith({ offer, accessToken: "" });
    expect(fixture.token).not.toHaveBeenCalled();
  });

  it("is not offered when this device already has a pairing for it", async () => {
    fixture.pairings.mockResolvedValue([{ serverId: offer.serverId }]);
    await expect(findAccountPairing(offer.serverId)).resolves.toBeNull();
  });

  it("is not offered when signed out", async () => {
    fixture.directory.mockResolvedValue({
      phase: "signed-out",
      userId: null,
      code: "ACCOUNT_AUTH_REQUIRED",
      entries: [],
    });
    await expect(findAccountPairing(offer.serverId)).resolves.toBeNull();
  });

  it("is not offered when a saved relay route pins a different key", async () => {
    fixture.hosts = [
      {
        serverId: offer.serverId,
        accountPaired: false,
        connections: [ssh, { type: "relay", daemonPublicKeyB64: "B".repeat(43) + "=" }],
      },
    ];
    await expect(findAccountPairing(offer.serverId)).resolves.toBeNull();
  });

  it("needs the live account token where there is no desktop main process", async () => {
    fixture.desktop = false;
    await expect(pairSavedComputer(offer)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
    expect(fixture.repair).not.toHaveBeenCalled();
  });
});
