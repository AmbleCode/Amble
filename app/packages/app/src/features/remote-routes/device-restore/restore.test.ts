import { describe, expect, test, vi } from "vitest";
import type { HostDirectoryStatus } from "@getpaseo/protocol/host-directory";
import type { RemoteOffer } from "@getpaseo/protocol/remote-access";
import type { SavedHostIdentity } from "./restore-decision";
import {
  ACCOUNT_ACCESS_SETUP_REQUIRED_CODE,
  ACCOUNT_AUTH_REQUIRED_CODE,
  DIRECTORY_UNAVAILABLE_CODE,
} from "./restore-decision";
import { describeDeviceRestore, runDeviceRestore, type DeviceRestoreDependencies } from "./restore";

const account = "11111111-1111-4111-8111-111111111111";
const key = "A".repeat(43) + "=";
const offer = {
  serverId: "fixture-computer",
  daemonPublicKeyB64: key,
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};
const status: HostDirectoryStatus = {
  phase: "available",
  userId: account,
  code: null,
  entries: [{ offer, expiresAt: new Date(Date.now() + 90_000).toISOString() }],
};

function deps(overrides: Partial<DeviceRestoreDependencies> = {}): DeviceRestoreDependencies {
  return {
    readDirectory: vi.fn(async () => status),
    savedHosts: () => [],
    accountUserId: account,
    getAccessToken: vi.fn(async () => "access-token"),
    enroll: vi.fn(async () => ({ serverId: offer.serverId })),
    ...overrides,
  };
}

describe("runDeviceRestore", () => {
  test("uses Main-owned admission without reading or forwarding a renderer bearer", async () => {
    const getAccessToken = vi.fn(async () => {
      throw new Error("renderer must not read tokens");
    });
    const enroll = vi.fn();
    const enrollAuthenticated = vi.fn(async () => ({ serverId: offer.serverId }));
    const run = await runDeviceRestore(deps({ getAccessToken, enroll, enrollAuthenticated }));
    expect(enrollAuthenticated).toHaveBeenCalledExactlyOnceWith(offer);
    expect(getAccessToken).not.toHaveBeenCalled();
    expect(enroll).not.toHaveBeenCalled();
    expect(run.restored).toEqual([offer.serverId]);
    expect(JSON.stringify(run)).not.toContain("access-token");
  });

  test("signed-out restoration never reads the directory or invokes Main admission", async () => {
    const input = deps({ accountUserId: null, enrollAuthenticated: vi.fn() });
    expect((await runDeviceRestore(input)).code).toBe(ACCOUNT_AUTH_REQUIRED_CODE);
    expect(input.readDirectory).not.toHaveBeenCalled();
    expect(input.enrollAuthenticated).not.toHaveBeenCalled();
  });

  test("a switched account cannot enroll a directory response arriving late", async () => {
    let current = true;
    let finish!: (value: HostDirectoryStatus) => void;
    const input = deps({
      readDirectory: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
      isCurrent: () => current,
      enrollAuthenticated: vi.fn(),
    });
    const pending = runDeviceRestore(input);
    current = false;
    finish(status);
    expect((await pending).code).toBe(ACCOUNT_AUTH_REQUIRED_CODE);
    expect(input.enrollAuthenticated).not.toHaveBeenCalled();
  });

  test("retired runs neither report stale admission success nor start another host", async () => {
    let current = true;
    const enrollAuthenticated = vi.fn(async () => {
      current = false;
    });
    const result = await runDeviceRestore(
      deps({
        readDirectory: async () => ({
          ...status,
          entries: [
            ...status.entries,
            {
              ...status.entries[0]!,
              offer: { ...offer, serverId: "second-host" },
            },
          ],
        }),
        isCurrent: () => current,
        enrollAuthenticated,
      }),
    );
    expect(result.code).toBe(ACCOUNT_AUTH_REQUIRED_CODE);
    expect(result.restored).toEqual([]);
    expect(enrollAuthenticated).toHaveBeenCalledOnce();
  });

  test("admits each restorable host through the existing owner admission", async () => {
    const enroll = vi.fn(async () => ({ serverId: offer.serverId }));
    const run = await runDeviceRestore(deps({ enroll }));
    expect(enroll).toHaveBeenCalledTimes(1);
    expect(enroll).toHaveBeenCalledWith({
      offer: {
        serverId: offer.serverId,
        daemonPublicKeyB64: key,
        relayEndpoint: offer.relayEndpoint,
        relayUseTls: true,
      },
      accessToken: "access-token",
    });
    expect(run.restored).toEqual([offer.serverId]);
    expect(run.failures).toEqual([]);
    expect(run.code).toBeNull();
  });

  test("does not touch a withheld changed key and never enrolls it", async () => {
    const enroll = vi.fn(async () => ({ serverId: offer.serverId }));
    const savedHosts: SavedHostIdentity[] = [
      {
        serverId: offer.serverId,
        connections: [
          {
            id: "relay",
            type: "relay",
            relayEndpoint: "saved.example.test:443",
            daemonPublicKeyB64: "B".repeat(42) + "A=",
          },
        ],
      },
    ];
    const run = await runDeviceRestore(deps({ enroll, savedHosts: () => savedHosts }));
    expect(enroll).not.toHaveBeenCalled();
    expect(run.restored).toEqual([]);
    expect(run.decision.withhold[0]!.reason).toBe("key-changed");
  });

  test("reports an unreadable directory honestly and attempts no enrollment", async () => {
    const enroll = vi.fn(async () => ({ serverId: offer.serverId }));
    const readDirectory = vi.fn(async () => {
      throw new Error("private transport detail");
    });
    const run = await runDeviceRestore(deps({ readDirectory, enroll, accountUserId: account }));
    expect(run.decision.phase).toBe("unavailable");
    expect(run.code).toBe(DIRECTORY_UNAVAILABLE_CODE);
    expect(enroll).not.toHaveBeenCalled();
    const notice = describeDeviceRestore(run);
    expect(notice.code).toBe(DIRECTORY_UNAVAILABLE_CODE);
    expect(notice.message).not.toContain("private transport detail");
  });

  test("stops at sign-in when this platform cannot present the account bearer", async () => {
    const enroll = vi.fn(async () => ({ serverId: offer.serverId }));
    const signedOut = await runDeviceRestore(
      deps({ enroll, getAccessToken: async () => null, accountUserId: null }),
    );
    expect(signedOut.code).toBe(ACCOUNT_AUTH_REQUIRED_CODE);
    const noRendererToken = await runDeviceRestore(
      deps({ enroll, getAccessToken: async () => null, accountUserId: account }),
    );
    expect(noRendererToken.code).toBe(ACCOUNT_ACCESS_SETUP_REQUIRED_CODE);
    expect(enroll).not.toHaveBeenCalled();
  });

  test("bounds a failing admission to a diagnostic code and keeps going", async () => {
    const enroll = vi.fn(async (input: { offer: RemoteOffer }) => {
      throw new Error(input.offer.serverId === offer.serverId ? "OWNER_ENROLLMENT_BUSY" : "raw");
    });
    const run = await runDeviceRestore(deps({ enroll }));
    expect(run.code).toBeNull();
    expect(run.restored).toEqual([]);
    expect(run.failures).toEqual([{ serverId: offer.serverId, code: "OWNER_ENROLLMENT_BUSY" }]);
  });

  test("collapses a non-code failure so raw text never reaches a surface", async () => {
    const enroll = vi.fn(async () => {
      throw new Error("secret provider body and a token");
    });
    const run = await runDeviceRestore(deps({ enroll }));
    expect(run.failures[0]!.code).toBe("DEVICE_RESTORE_FAILED");
    expect(JSON.stringify(run)).not.toContain("secret provider body");
  });
});

describe("describeDeviceRestore", () => {
  test("summarizes restored and withheld hosts with reasons, not keys", async () => {
    const run = await runDeviceRestore(
      deps({
        savedHosts: () => [
          {
            serverId: offer.serverId,
            connections: [
              {
                id: "relay",
                type: "relay",
                relayEndpoint: "saved.example.test:443",
                daemonPublicKeyB64: "B".repeat(42) + "A=",
              },
            ],
          },
        ],
      }),
    );
    const notice = describeDeviceRestore(run);
    expect(notice.message).toContain("withheld");
    expect(notice.message).not.toContain(key);
    expect(notice.message).not.toContain("relay.example.test");
  });
});
