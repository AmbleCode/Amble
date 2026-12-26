import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountHostRepairOffer } from "@/features/account-billing/account";
import { defaultHostAppearance } from "@/hosts/appearance";
import type { HostProfile } from "@/types/host-connection";
import type { HostRuntimeSnapshot } from "@/runtime/host-runtime";
import {
  HOST_REPAIR_COOLDOWN_MS,
  readHostRepairOutcome,
  remainingHostRepairCooldownMs,
  repairHostConnection,
} from "./host-repair";

const repairFixture = vi.hoisted(() => ({
  hosts: [] as HostProfile[],
  snapshot: null as HostRuntimeSnapshot | null,
  discover: vi.fn(async () => []),
  repairConnection: vi.fn(async (_serverId: string) => {}),
  repairAccountConnection: vi.fn(async (_input: unknown) => ({})),
  resolveOffer: vi.fn(async (_host: HostProfile): Promise<AccountHostRepairOffer | null> => null),
  accessToken: "account-token" as string | null,
}));

vi.mock("@/features/pairing/pair-device", () => ({ discoverNearbyHosts: repairFixture.discover }));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getHosts: () => repairFixture.hosts,
    getSnapshot: () => repairFixture.snapshot,
    repairConnection: repairFixture.repairConnection,
    repairAccountConnection: repairFixture.repairAccountConnection,
  }),
}));
vi.mock("@/features/account-billing/account", () => ({
  getAccountAccessToken: async () => repairFixture.accessToken,
  isAccountSessionCurrent: () => true,
  resolveAccountHostRepairOffer: repairFixture.resolveOffer,
}));

const OFFER = {
  serverId: "srv_repair",
  daemonPublicKeyB64: "A".repeat(42) + "E=",
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};

function host(overrides: Partial<HostProfile> = {}): HostProfile {
  return {
    accountPaired: false,
    serverId: "srv_repair",
    label: "Studio PC",
    hostname: null,
    platform: null,
    appearance: defaultHostAppearance(),
    lifecycle: {},
    connections: [
      {
        id: "relay:wss:relay.example.test:443",
        type: "relay",
        relayEndpoint: "relay.example.test:443",
        useTls: true,
        daemonPublicKeyB64: OFFER.daemonPublicKeyB64,
      },
    ],
    preferredConnectionId: "relay:wss:relay.example.test:443",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    ...overrides,
  };
}

beforeEach(() => {
  repairFixture.hosts = [];
  repairFixture.snapshot = null;
  repairFixture.accessToken = "account-token";
  repairFixture.discover.mockClear();
  repairFixture.repairConnection.mockReset().mockResolvedValue(undefined);
  repairFixture.repairAccountConnection.mockReset().mockResolvedValue({});
  repairFixture.resolveOffer.mockReset().mockResolvedValue(null);
});

function snapshot(overrides: Partial<HostRuntimeSnapshot>): HostRuntimeSnapshot {
  return {
    serverId: "srv_repair",
    activeConnectionId: null,
    activeConnection: null,
    connectionStatus: "offline",
    client: null,
    lastError: null,
    authFailureReason: null,
    lastOnlineAt: null,
    agentDirectoryStatus: "idle",
    agentDirectoryError: null,
    hasEverLoadedAgentDirectory: false,
    hasEverSettledConnection: false,
    probeByConnectionId: new Map(),
    clientGeneration: 0,
    connectionEpoch: 0,
    ...overrides,
  };
}

describe("host repair cooldown", () => {
  it("allows the first attempt and holds the next one for the cooldown window", () => {
    const startedAt = 1_000;
    expect(remainingHostRepairCooldownMs(null, startedAt)).toBe(0);
    expect(remainingHostRepairCooldownMs(startedAt, startedAt)).toBe(HOST_REPAIR_COOLDOWN_MS);
    expect(remainingHostRepairCooldownMs(startedAt, startedAt + HOST_REPAIR_COOLDOWN_MS - 1)).toBe(
      1,
    );
    expect(remainingHostRepairCooldownMs(startedAt, startedAt + HOST_REPAIR_COOLDOWN_MS)).toBe(0);
    expect(remainingHostRepairCooldownMs(startedAt, startedAt + HOST_REPAIR_COOLDOWN_MS + 5)).toBe(
      0,
    );
  });
});

describe("readHostRepairOutcome", () => {
  it("reports the route and latency after a successful repair", () => {
    const activeConnectionId = "direct:lan:6767";
    const outcome = readHostRepairOutcome(
      snapshot({
        connectionStatus: "online",
        activeConnectionId,
        activeConnection: {
          type: "directTcp",
          endpoint: "192.168.1.4:6767",
          display: "192.168.1.4:6767",
        },
        probeByConnectionId: new Map([
          [activeConnectionId, { status: "available", latencyMs: 18 }],
        ]),
      }),
    );

    expect(outcome).toMatchObject({
      connected: true,
      routeKind: "tcp",
      routeDisplay: "192.168.1.4:6767",
      latencyMs: 18,
      failureMessage: null,
    });
  });

  it("reports a relay connection without inventing latency", () => {
    const outcome = readHostRepairOutcome(
      snapshot({
        connectionStatus: "online",
        activeConnectionId: "relay:host:443",
        activeConnection: {
          type: "relay",
          endpoint: "relay.example.test:443",
          display: "relay",
        },
      }),
    );

    expect(outcome).toMatchObject({
      connected: true,
      routeKind: "relay",
      latencyMs: null,
    });
  });

  it("keeps the host failure and auth reason after an unsuccessful repair", () => {
    const outcome = readHostRepairOutcome(
      snapshot({
        connectionStatus: "error",
        lastError: "PREVIEW_TRANSPORT_DISCONNECTED",
        authFailureReason: "incorrect_password",
      }),
    );

    expect(outcome).toMatchObject({
      connected: false,
      authFailureReason: "incorrect_password",
      failureCode: "PREVIEW_TRANSPORT_DISCONNECTED",
    });
    expect(outcome.failureMessage).toContain("offline or the relay could not be reached");
  });
});

describe("repairHostConnection", () => {
  it("re-admits an account-paired host after its saved route fails", async () => {
    repairFixture.hosts = [host({ accountPaired: true })];
    repairFixture.resolveOffer.mockResolvedValue({
      offer: OFFER,
      expiresAt: new Date(Date.now() + 90_000).toISOString(),
      userId: "user-a",
      generation: 1,
      routeChanged: false,
    });
    repairFixture.repairConnection
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(async () => {
        repairFixture.snapshot = snapshot({
          connectionStatus: "online",
          activeConnection: {
            type: "relay",
            endpoint: "relay.example.test:443",
            display: "relay",
          },
        });
      });

    const outcome = await repairHostConnection("srv_repair");

    expect(repairFixture.repairAccountConnection).toHaveBeenCalledExactlyOnceWith({
      offer: OFFER,
      accessToken: "account-token",
      isCurrent: expect.any(Function),
    });
    expect(repairFixture.repairConnection).toHaveBeenCalledTimes(2);
    expect(outcome.connected).toBe(true);
  });

  it("repairs a moved account route before spending the probe deadline on it", async () => {
    const calls: string[] = [];
    repairFixture.hosts = [host({ accountPaired: true })];
    repairFixture.resolveOffer.mockResolvedValue({
      offer: { ...OFFER, relayEndpoint: "relay2.example.test:443" },
      expiresAt: new Date(Date.now() + 90_000).toISOString(),
      userId: "user-a",
      generation: 1,
      routeChanged: true,
    });
    repairFixture.repairAccountConnection.mockImplementation(async () => {
      calls.push("account");
      return {};
    });
    repairFixture.repairConnection.mockImplementation(async () => {
      calls.push("probe");
    });

    await repairHostConnection("srv_repair");

    expect(calls).toEqual(["account", "probe"]);
  });

  it("leaves a manual pairing on its saved routes without asking the account directory", async () => {
    repairFixture.hosts = [host({ accountPaired: false })];

    await repairHostConnection("srv_repair");

    expect(repairFixture.resolveOffer).not.toHaveBeenCalled();
    expect(repairFixture.repairAccountConnection).not.toHaveBeenCalled();
    expect(repairFixture.repairConnection).toHaveBeenCalledOnce();
  });

  it("reports the probe failure when the host still refuses the account repair", async () => {
    repairFixture.hosts = [host({ accountPaired: true })];
    repairFixture.resolveOffer.mockResolvedValue({
      offer: OFFER,
      expiresAt: new Date(Date.now() + 90_000).toISOString(),
      userId: "user-a",
      generation: 1,
      routeChanged: false,
    });
    repairFixture.repairAccountConnection.mockRejectedValue(
      new Error("ACCOUNT_ACCESS_UNAVAILABLE"),
    );
    repairFixture.snapshot = snapshot({
      connectionStatus: "error",
      lastError: "PREVIEW_TRANSPORT_DISCONNECTED",
    });

    const outcome = await repairHostConnection("srv_repair");

    expect(outcome.connected).toBe(false);
    expect(outcome.failureCode).toBe("PREVIEW_TRANSPORT_DISCONNECTED");
  });
});
