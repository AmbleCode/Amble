import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HostDirectoryStatus } from "@getpaseo/protocol/host-directory";
import { defaultHostAppearance } from "@/hosts/appearance";
import type { HostProfile } from "@/types/host-connection";
import { matchAccountHostRepairOffer, resolveAccountHostRepairOffer } from "./host-repair";

const accountRuntime = vi.hoisted(() => ({
  bridge: undefined as
    | {
        directory?: (input: { action: "status" | "refresh" }) => Promise<unknown>;
        request: (input: { action: "status" }) => Promise<{ userId: string | null }>;
      }
    | undefined,
  generation: 3,
  liveUserId: "11111111-1111-4111-8111-111111111111" as string | null,
}));

vi.mock("./runtime", () => ({
  getAccountBridge: () => accountRuntime.bridge,
  getAccountSessionGeneration: () => accountRuntime.generation,
  isAccountSessionCurrent: (userId: string, generation: number) =>
    generation === accountRuntime.generation && accountRuntime.liveUserId === userId,
}));

// `resolveAccountHostRepairOffer` reads the real clock, so the fixture leases
// must be relative to it. A frozen past date silently expires them.
const NOW = Date.now();
const KEY = "A".repeat(42) + "E=";

function offer(overrides: Partial<HostDirectoryStatus["entries"][number]["offer"]> = {}) {
  return {
    serverId: "srv_owner",
    daemonPublicKeyB64: KEY,
    relayEndpoint: "relay.example.test:443",
    relayUseTls: true,
    ...overrides,
  };
}

function directory(
  entries: HostDirectoryStatus["entries"] = [
    { offer: offer(), expiresAt: new Date(NOW + 90_000).toISOString() },
  ],
  overrides: Partial<HostDirectoryStatus> = {},
): HostDirectoryStatus {
  return {
    phase: "available",
    userId: "11111111-1111-4111-8111-111111111111",
    code: null,
    entries,
    ...overrides,
  };
}

function host(overrides: Partial<HostProfile> = {}): HostProfile {
  return {
    accountPaired: true,
    serverId: "srv_owner",
    label: "Studio PC",
    hostname: "studio",
    platform: "macos",
    appearance: defaultHostAppearance(),
    lifecycle: {},
    connections: [
      {
        id: "relay:wss:relay.example.test:443",
        type: "relay",
        relayEndpoint: "relay.example.test:443",
        useTls: true,
        daemonPublicKeyB64: KEY,
      },
    ],
    preferredConnectionId: "relay:wss:relay.example.test:443",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    ...overrides,
  };
}

beforeEach(() => {
  accountRuntime.bridge = undefined;
  accountRuntime.generation = 3;
  accountRuntime.liveUserId = "11111111-1111-4111-8111-111111111111";
});

describe("matchAccountHostRepairOffer", () => {
  it("returns the current account route for the pinned host identity", () => {
    expect(matchAccountHostRepairOffer(host(), directory(), NOW)).toMatchObject({
      offer: offer(),
      routeChanged: false,
    });
  });

  it("marks a moved relay route so it is repaired before probing the old one", () => {
    const moved = directory([
      {
        offer: offer({ relayEndpoint: "relay2.example.test:443" }),
        expiresAt: new Date(NOW + 90_000).toISOString(),
      },
    ]);
    expect(matchAccountHostRepairOffer(host(), moved, NOW)).toMatchObject({
      routeChanged: true,
      offer: { relayEndpoint: "relay2.example.test:443" },
    });
  });

  it("refuses a changed daemon key until the user pairs the host again", () => {
    const rotated = directory([
      {
        offer: offer({ daemonPublicKeyB64: "B".repeat(42) + "A=" }),
        expiresAt: new Date(NOW + 90_000).toISOString(),
      },
    ]);
    expect(matchAccountHostRepairOffer(host(), rotated, NOW)).toBeNull();
  });

  it("never repairs a manual pairing through the account directory", () => {
    expect(
      matchAccountHostRepairOffer(host({ accountPaired: false }), directory(), NOW),
    ).toBeNull();
  });

  it("ignores an expired lease and a different computer", () => {
    expect(
      matchAccountHostRepairOffer(
        host(),
        directory([
          {
            offer: offer(),
            expiresAt: new Date(NOW - 1).toISOString(),
          },
        ]),
        NOW,
      ),
    ).toBeNull();
    expect(
      matchAccountHostRepairOffer(
        host(),
        directory([
          {
            offer: offer({ serverId: "srv_other" }),
            expiresAt: new Date(NOW + 90_000).toISOString(),
          },
        ]),
        NOW,
      ),
    ).toBeNull();
  });

  it("does not treat an unavailable directory as a repair candidate", () => {
    expect(
      matchAccountHostRepairOffer(
        host(),
        directory([], {
          phase: "unavailable",
          userId: "11111111-1111-4111-8111-111111111111",
          code: "ACCOUNT_ACCESS_UNAVAILABLE",
        }),
        NOW,
      ),
    ).toBeNull();
  });
});

describe("resolveAccountHostRepairOffer", () => {
  it("requires the directory and the live account session to name the same account", async () => {
    accountRuntime.bridge = {
      directory: async () => directory(),
      request: async () => ({ userId: "11111111-1111-4111-8111-111111111111" }),
    };
    await expect(resolveAccountHostRepairOffer(host())).resolves.toMatchObject({
      offer: offer(),
    });

    accountRuntime.bridge = {
      directory: async () => directory(),
      request: async () => ({ userId: "22222222-2222-4222-8222-222222222222" }),
    };
    await expect(resolveAccountHostRepairOffer(host())).resolves.toBeNull();
  });

  it("rejects a directory snapshot that belongs to a superseded session", async () => {
    accountRuntime.bridge = {
      // The account can change while the directory read is in flight.
      directory: async () => {
        accountRuntime.generation = 4;
        return directory();
      },
      request: async () => ({ userId: "11111111-1111-4111-8111-111111111111" }),
    };
    await expect(resolveAccountHostRepairOffer(host())).resolves.toBeNull();
  });

  it("is inert without an account bridge or an account pairing", async () => {
    await expect(resolveAccountHostRepairOffer(host())).resolves.toBeNull();
    accountRuntime.bridge = {
      directory: async () => directory(),
      request: async () => ({ userId: "11111111-1111-4111-8111-111111111111" }),
    };
    await expect(resolveAccountHostRepairOffer(host({ accountPaired: false }))).resolves.toBeNull();
  });
});
