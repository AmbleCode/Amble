import { beforeEach, expect, test, vi } from "vitest";
const fixture = vi.hoisted(() => ({ records: vi.fn(), request: vi.fn() }));
vi.mock("./store.js", () => ({ ownerConnections: fixture.records }));
vi.mock("./owner-channel.js", () => ({ ownerRequest: fixture.request }));
import { noteOwnerServerInfo, remotePreviewConnection } from "./preview-connection.js";
const identity = { serverId: "host", daemonPublicKeyB64: "key" };
const permissions = ["daemon.manage", "workspace.read", "workspace.write"];
const record = {
  permissions,
  credential: "credential",
  offer: {
    kind: "amble-owner-lan-v1",
    ...identity,
    endpoint: { address: "192.168.1.2", port: 6792 },
  },
};
const offer = {
  version: 2,
  ...identity,
  direct: { kind: "lan-e2ee-v1", address: "192.168.1.2", port: 6791 },
};
beforeEach(() => {
  fixture.records.mockReset().mockReturnValue([record]);
  fixture.request.mockReset().mockResolvedValue({ type: "amble.owner.preview-offer", offer });
});
test("resolved metadata retains synchronous authority check without further network exchanges", async () => {
  const connection = await remotePreviewConnection("host");
  expect(connection?.offer).toEqual(offer);
  expect(connection?.isCurrent()).toBe(true);
  fixture.records.mockReturnValue([]);
  expect(connection?.isCurrent()).toBe(false);
  expect(fixture.request).toHaveBeenCalledTimes(1);
});
test("asks for the overlay preview address only while the host advertises it", async () => {
  const serverInfo = (features: Record<string, boolean>) =>
    JSON.stringify({
      type: "session",
      message: { type: "status", payload: { status: "server_info", serverId: "host", features } },
    });
  const requested = async () => {
    await remotePreviewConnection("host");
    return fixture.request.mock.calls.at(-1)![1];
  };
  const plain = { type: "amble.owner.preview-offer", credential: "credential" };
  expect(await requested()).toEqual(plain);
  noteOwnerServerInfo("host", serverInfo({ previewOverlayDirect: true }));
  expect(await requested()).toEqual({ ...plain, overlayDirect: true });
  // Other traffic, including text that only mentions server_info, changes nothing.
  noteOwnerServerInfo(
    "host",
    JSON.stringify({ type: "session", message: { text: "server_info" } }),
  );
  noteOwnerServerInfo("host", '"server_info" not json');
  noteOwnerServerInfo("other", serverInfo({}));
  expect(await requested()).toEqual({ ...plain, overlayDirect: true });
  // A host that stops advertising it, such as after a downgrade, gets the original request.
  noteOwnerServerInfo("host", serverInfo({}));
  expect(await requested()).toEqual(plain);
});
test("a relay-paired host refreshes to the current LAN-preferred offer", async () => {
  const relayRecord = {
    permissions,
    credential: "credential",
    offer: { ...identity, relayEndpoint: "relay.example:443", relayUseTls: true },
  };
  fixture.records.mockReturnValue([relayRecord]);
  const connection = await remotePreviewConnection("host");
  expect(connection?.offer).toEqual(offer);
  expect(connection?.isCurrent()).toBe(true);
  expect(fixture.request).toHaveBeenCalledWith(
    relayRecord.offer,
    { type: "amble.owner.preview-offer", credential: relayRecord.credential },
    undefined,
    { maxResponseChars: 4096, routes: relayRecord },
  );
});
test("replacing authority while metadata is pending cannot return a usable preview connection", async () => {
  let finish!: (response: unknown) => void;
  fixture.request.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const pending = remotePreviewConnection("host");
  fixture.records.mockReturnValue([{ ...record, credential: "replacement" }]);
  finish({ type: "amble.owner.preview-offer", offer });
  await expect(pending).rejects.toThrow("PREVIEW_REMOTE_AUTHORITY_REPLACED");
});
test.each(["serverId", "daemonPublicKeyB64"])("metadata cannot replace saved %s", async (key) => {
  fixture.request.mockResolvedValue({
    type: "amble.owner.preview-offer",
    offer: { ...offer, [key]: "substituted" },
  });
  await expect(remotePreviewConnection("host")).rejects.toThrow("OWNER_IDENTITY_DENIED");
});
test("a computer without a saved pairing has no preview connection", async () => {
  fixture.records.mockReturnValue([]);
  await expect(remotePreviewConnection("host")).resolves.toBeUndefined();
  expect(fixture.request).not.toHaveBeenCalled();
});
test("a Viewer pairing is named without asking the host for preview details", async () => {
  fixture.records.mockReturnValue([{ ...record, permissions: ["daemon.read"] }]);
  await expect(remotePreviewConnection("host")).rejects.toThrow("PREVIEW_FULL_ACCESS_REQUIRED");
  expect(fixture.request).not.toHaveBeenCalled();
});
test("a host that refuses the saved credential asks for a new pairing", async () => {
  fixture.request.mockResolvedValue({
    type: "amble.identity.denied",
    code: "OWNER_ADMISSION_DENIED",
  });
  await expect(remotePreviewConnection("host")).rejects.toThrow("PREVIEW_PAIRING_REFUSED");
});
test("a transient host refusal does not ask for a new pairing", async () => {
  fixture.request.mockResolvedValue({
    type: "amble.identity.denied",
    code: "OWNER_ADMISSION_UNAVAILABLE",
  });
  await expect(remotePreviewConnection("host")).rejects.toThrow("OWNER_IDENTITY_DENIED");
});
