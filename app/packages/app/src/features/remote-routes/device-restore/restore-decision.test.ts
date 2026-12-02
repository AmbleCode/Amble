import { describe, expect, test } from "vitest";
import type { HostDirectoryStatus } from "@getpaseo/protocol/host-directory";
import type { HostProfile } from "@/types/host-connection";
import {
  DIRECTORY_UNAVAILABLE_CODE,
  decideRestore,
  type SavedHostIdentity,
} from "./restore-decision";

const account = "11111111-1111-4111-8111-111111111111";
const otherAccount = "22222222-2222-4222-8222-222222222222";
const key = "A".repeat(43) + "=";
const otherKey = "B".repeat(42) + "A=";
const offer = {
  serverId: "fixture-computer",
  daemonPublicKeyB64: key,
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
  hostname: "Fixture Computer",
};
const future = new Date(Date.now() + 90_000).toISOString();
const past = new Date(Date.now() - 1_000).toISOString();

function status(overrides: Partial<HostDirectoryStatus> = {}): HostDirectoryStatus {
  return {
    phase: "available",
    userId: account,
    code: null,
    entries: [{ offer, expiresAt: future }],
    ...overrides,
  };
}

function saved(overrides: Partial<HostProfile> = {}): SavedHostIdentity {
  return {
    serverId: offer.serverId,
    label: "My saved computer",
    connections: [
      {
        id: "relay",
        type: "relay",
        relayEndpoint: "saved.example.test:443",
        daemonPublicKeyB64: key,
      },
    ],
    ...overrides,
  };
}

describe("decideRestore", () => {
  test("restores an account-owned host this device has not saved, with bounded routing only", () => {
    const decision = decideRestore({ status: status(), savedHosts: [], accountUserId: account });
    expect(decision.phase).toBe("available");
    expect(decision.restore).toHaveLength(1);
    expect(decision.restore[0]!.offer).toEqual({
      serverId: offer.serverId,
      daemonPublicKeyB64: key,
      relayEndpoint: offer.relayEndpoint,
      relayUseTls: true,
    });
    // The offer carries routing metadata only, never the display-only hostname.
    expect(Object.keys(decision.restore[0]!.offer).sort()).toEqual([
      "daemonPublicKeyB64",
      "relayEndpoint",
      "relayUseTls",
      "serverId",
    ]);
    expect(decision.restore[0]!.displayName).toBe("Fixture Computer");
    expect(decision.withhold).toEqual([]);
  });

  test("reports an already-saved host with a matching pinned key as linked, not restored", () => {
    const decision = decideRestore({
      status: status(),
      savedHosts: [saved()],
      accountUserId: account,
    });
    expect(decision.restore).toEqual([]);
    expect(decision.alreadyLinked).toEqual([offer.serverId]);
    expect(decision.withhold).toEqual([]);
  });

  test("withholds a changed key instead of silently replacing saved authority", () => {
    const decision = decideRestore({
      status: status(),
      savedHosts: [
        saved({
          connections: [
            {
              id: "relay",
              type: "relay",
              relayEndpoint: "saved.example.test:443",
              daemonPublicKeyB64: otherKey,
            },
          ],
        }),
      ],
      accountUserId: account,
    });
    expect(decision.restore).toEqual([]);
    expect(decision.withhold).toEqual([
      { serverId: offer.serverId, displayName: "My saved computer", reason: "key-changed" },
    ]);
  });

  test("withholds a saved host with no relay key to verify against", () => {
    const decision = decideRestore({
      status: status(),
      savedHosts: [
        saved({
          connections: [{ id: "direct", type: "directTcp", endpoint: "127.0.0.1:6768" }],
        }),
      ],
      accountUserId: account,
    });
    expect(decision.restore).toEqual([]);
    expect(decision.withhold[0]!.reason).toBe("unverified-identity");
  });

  test("withholds an expired lease and drops nothing from another fresh entry", () => {
    const decision = decideRestore({
      status: status({ entries: [{ offer, expiresAt: past }] }),
      savedHosts: [],
      accountUserId: account,
    });
    expect(decision.restore).toEqual([]);
    expect(decision.withhold).toEqual([
      { serverId: offer.serverId, displayName: "Fixture Computer", reason: "expired" },
    ]);
  });

  test("never restores a directory answered for a different account", () => {
    const decision = decideRestore({
      status: status({ userId: otherAccount }),
      savedHosts: [],
      accountUserId: account,
    });
    expect(decision.restore).toEqual([]);
    expect(decision.withhold).toEqual([
      { serverId: offer.serverId, displayName: "Fixture Computer", reason: "different-account" },
    ]);
  });

  test("treats an unreadable directory as unavailable and restores nothing", () => {
    const decision = decideRestore({ status: null, savedHosts: [], accountUserId: account });
    expect(decision.phase).toBe("unavailable");
    expect(decision.code).toBe(DIRECTORY_UNAVAILABLE_CODE);
    expect(decision.restore).toEqual([]);
    expect(decision.withhold).toEqual([]);
  });

  test("passes through signed-out and unconfigured phases without attempting restoration", () => {
    const signedOut = decideRestore({
      status: { phase: "signed-out", userId: null, code: "ACCOUNT_AUTH_REQUIRED", entries: [] },
      savedHosts: [],
      accountUserId: null,
    });
    expect(signedOut.phase).toBe("signed-out");
    expect(signedOut.code).toBe("ACCOUNT_AUTH_REQUIRED");
    expect(signedOut.restore).toEqual([]);
    const unconfigured = decideRestore({
      status: {
        phase: "unconfigured",
        userId: null,
        code: "ACCOUNT_ACCESS_SETUP_REQUIRED",
        entries: [],
      },
      savedHosts: [],
      accountUserId: null,
    });
    expect(unconfigured.phase).toBe("unconfigured");
    expect(unconfigured.restore).toEqual([]);
  });

  test("announces a duplicated identity once", () => {
    const decision = decideRestore({
      status: status({
        entries: [
          { offer, expiresAt: future },
          { offer, expiresAt: future },
        ],
      }),
      savedHosts: [],
      accountUserId: account,
    });
    expect(decision.restore).toHaveLength(1);
  });
});
