import { afterEach, expect, test, vi } from "vitest";
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { registerRemoteOwnerIpc, forgetAccountOwnerHosts } from "./index.js";
import { ownerConnections, saveOwner } from "./store.js";

const f = vi.hoisted(() => ({
  home: "",
  handlers: new Map<string, (event: unknown, value?: unknown) => unknown>(),
  request: vi.fn(),
}));
vi.mock("electron", () => ({
  app: { getPath: () => f.home },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "keychain",
    encryptString: (text: string) => Buffer.from(text),
    decryptString: (bytes: Buffer) => bytes.toString(),
  },
  ipcMain: {
    handle: (name: string, callback: (event: unknown, value?: unknown) => unknown) =>
      f.handlers.set(name, callback),
  },
}));
vi.mock("./owner-channel.js", () => ({ ownerRequest: f.request }));
vi.mock("./direct-notifications.js", () => ({ startDirectPairingNotifications: vi.fn() }));
vi.mock("./lan-discovery.js", () => ({
  discoverNearbyHosts: vi.fn(),
  stopNearbyDiscovery: vi.fn(),
  subscribeNearbyHosts: vi.fn(),
}));
vi.mock("./transport.js", () => ({ createOwnerRelaySocket: vi.fn() }));
vi.mock("./preview-connection.js", () => ({ remotePreviewConnection: vi.fn() }));
vi.mock("../../../daemon/local-owner-http.js", () => ({ requestLocalOwner: vi.fn() }));

afterEach(() => {
  if (f.home) {
    for (const name of readdirSync(f.home)) unlinkSync(path.join(f.home, name));
    rmdirSync(f.home);
    f.home = "";
  }
});

test("a manual IPC replacement survives old logout blocked on legacy pairing facts", async () => {
  f.home = mkdtempSync(path.join(tmpdir(), "amble-logout-replacement-"));
  const offer = {
    serverId: "same-host",
    daemonPublicKeyB64: "A".repeat(42) + "E=",
    relayEndpoint: "relay.example:443",
    relayUseTls: true,
  };
  const old = {
    principalId: "old-account",
    credential: "old-credential",
    label: "Old",
    permissions: ["daemon.read" as const],
    accountPaired: true,
    offer,
  };
  saveOwner(old);
  const legacyOffer = { ...offer, serverId: "legacy-host" };
  saveOwner({ ...old, principalId: "legacy", accountPaired: undefined, offer: legacyOffer });
  let resolve!: (value: unknown) => void;
  f.request.mockImplementation((_offer: unknown, input: { type: string }) => {
    if (input.type === "amble.owner.manage")
      return new Promise((done) => {
        resolve = done;
      });
    if (input.type === "amble.owner.enroll")
      return Promise.resolve({
        principalId: "new-manual",
        credential: "new-credential",
        label: "Manual",
        permissions: ["daemon.read"],
      });
    return Promise.resolve({});
  });
  const retired = vi.fn();
  registerRemoteOwnerIpc(() => true, retired);
  const cleanup = forgetAccountOwnerHosts(retired, "captured-account-bearer");
  await vi.waitFor(() =>
    expect(f.request).toHaveBeenCalledWith(
      legacyOffer,
      expect.objectContaining({ type: "amble.owner.manage" }),
      undefined,
      expect.anything(),
    ),
  );
  const mainFrame = {};
  await f.handlers.get("amble:remote-owner:enroll")!(
    { sender: { getType: () => "window", mainFrame }, senderFrame: mainFrame },
    { kind: "amble-owner-v1", code: "123456", permissions: ["daemon.read"], offer },
  );
  expect(
    ownerConnections().find((record) => record.offer.serverId === offer.serverId),
  ).toMatchObject({
    principalId: "new-manual",
    credential: "new-credential",
    accountPaired: false,
  });
  retired.mockClear();
  resolve({
    type: "amble.owner.managed",
    action: "list",
    serverId: legacyOffer.serverId,
    principals: [],
    users: [],
  });
  await cleanup;
  expect(
    ownerConnections().find((record) => record.offer.serverId === offer.serverId),
  ).toMatchObject({
    principalId: "new-manual",
    credential: "new-credential",
    accountPaired: false,
  });
  expect(retired).not.toHaveBeenCalledWith(offer.serverId);
  expect(
    f.request.mock.calls
      .filter(([, input]) => input.type === "amble.owner.revoke")
      .map(([, input]) => input.credential),
  ).toEqual([old.credential]);
});
