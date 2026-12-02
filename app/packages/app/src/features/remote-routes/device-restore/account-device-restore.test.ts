import { beforeEach, expect, test, vi } from "vitest";
import type { AccountBridge } from "@/desktop/host";

const f = vi.hoisted(() => ({
  directory: vi.fn(),
  enroll: vi.fn(),
  getToken: vi.fn(),
  desktop: null as { remoteOwner: { enrollAccount?: () => Promise<unknown> } } | null,
  current: true,
}));
vi.mock("@/features/account-billing/account", () => ({
  getAccountBridge: () => ({ directory: f.directory }),
  getAccountAccessToken: f.getToken,
  getAccountSessionGeneration: () => 3,
  isAccountSessionCurrent: () => f.current,
}));
vi.mock("@/desktop/host", () => ({ getDesktopHost: () => f.desktop }));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ getHosts: () => [], enrollAccountHost: f.enroll }),
}));
import { restoreAccountHosts } from "./account-device-restore";

const account = "11111111-1111-4111-8111-111111111111";
const offer = {
  serverId: "fixture-host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};
beforeEach(() => {
  vi.clearAllMocks();
  f.current = true;
  f.desktop = null;
  f.getToken.mockResolvedValue(null);
  f.enroll.mockResolvedValue({ serverId: offer.serverId });
  f.directory.mockResolvedValue({
    phase: "available",
    userId: account,
    code: null,
    entries: [{ offer, expiresAt: new Date(Date.now() + 90_000).toISOString() }],
  });
});
test("Electron restores through HostRuntime's existing Main adapter without reading a bearer", async () => {
  f.desktop = { remoteOwner: { enrollAccount: async () => ({}) } };
  const result = await restoreAccountHosts({ accountUserId: account });
  expect(result.restored).toEqual([offer.serverId]);
  expect(f.enroll).toHaveBeenCalledExactlyOnceWith({ offer, accessToken: "" });
  expect(f.getToken).not.toHaveBeenCalled();
});
test("an older preload remains unavailable instead of attempting tokenless native enrollment", async () => {
  f.desktop = { remoteOwner: {} };
  const result = await restoreAccountHosts({ accountUserId: account });
  expect(result.code).toBe("ACCOUNT_ACCESS_SETUP_REQUIRED");
  expect(f.enroll).not.toHaveBeenCalled();
});
test("native retains the existing bearer enrollment contract", async () => {
  f.getToken.mockResolvedValue("native-owned-fixture-token");
  expect((await restoreAccountHosts({ accountUserId: account })).restored).toEqual([
    offer.serverId,
  ]);
  expect(f.enroll).toHaveBeenCalledExactlyOnceWith({
    offer,
    accessToken: "native-owned-fixture-token",
  });
});
test("an account replacement after a directory read cannot start enrollment", async () => {
  f.desktop = { remoteOwner: { enrollAccount: async () => ({}) } };
  f.directory.mockImplementation(async () => {
    f.current = false;
    return { phase: "available", userId: account, code: null, entries: [] };
  });
  const result = await restoreAccountHosts({
    accountUserId: account,
    bridge: { directory: f.directory } as unknown as AccountBridge,
  });
  expect(result.code).toBe("ACCOUNT_AUTH_REQUIRED");
  expect(f.enroll).not.toHaveBeenCalled();
});
