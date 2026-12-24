import { beforeEach, expect, test, vi } from "vitest";
const fixture = vi.hoisted(() => ({ read: vi.fn(), request: vi.fn() }));
vi.mock("expo/fetch", () => ({ fetch: vi.fn() }));
// The Node runner cannot resolve Expo's CJS winter runtime, and this device has no
// native discovery module. Same boundary mock as native-discovery.test.ts.
vi.mock("expo", () => ({ requireOptionalNativeModule: () => null }));
vi.mock("./store.native", () => ({
  readOwnerRecord: fixture.read,
  checkOwnerCapacity: vi.fn(),
  saveOwnerRecord: vi.fn(),
  forgetOwnerRecord: vi.fn(),
}));
vi.mock("./owner-channel", () => ({ ownerRequest: fixture.request }));
vi.mock("./transport.native", () => ({ ownerTransport: vi.fn() }));
import { resolveNativeRemotePreview } from "./index.native";
const identity = { serverId: "host", daemonPublicKeyB64: "A".repeat(43) + "=" };
const record = {
  principalId: "owner",
  credential: "credential",
  label: "Host",
  permissions: ["workspace.read", "workspace.write"],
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
  fixture.read.mockReset().mockResolvedValue(record);
  fixture.request.mockReset().mockResolvedValue({ type: "amble.owner.preview-offer", offer });
});
test("owner LAN resolves authenticated pinned preview metadata without creating a viewer credential", async () => {
  expect(await resolveNativeRemotePreview("host")).toEqual({ ...record, offer });
  expect(fixture.request).toHaveBeenCalledWith(
    record.offer,
    { type: "amble.owner.preview-offer", credential: record.credential },
    4096,
    record,
  );
});
test("an overlay-capable host is asked for the tailnet direct endpoint explicitly", async () => {
  const overlayOffer = {
    version: 2,
    ...identity,
    direct: { kind: "lan-e2ee-v1", address: "100.101.102.103", port: 6791 },
  };
  fixture.request.mockResolvedValueOnce({ type: "amble.owner.preview-offer", offer: overlayOffer });
  expect(await resolveNativeRemotePreview("host", { overlayDirect: true })).toEqual({
    ...record,
    offer: overlayOffer,
  });
  expect(fixture.request).toHaveBeenCalledWith(
    record.offer,
    {
      type: "amble.owner.preview-offer",
      credential: record.credential,
      overlayDirect: true,
    },
    4096,
    record,
  );
});
test("a relay-paired host refreshes to the current LAN-preferred offer", async () => {
  const relayRecord = {
    ...record,
    offer: { ...identity, relayEndpoint: "relay.example:443", relayUseTls: true },
  };
  fixture.read.mockResolvedValue(relayRecord);
  expect(await resolveNativeRemotePreview("host")).toEqual({ ...relayRecord, offer });
  expect(fixture.request).toHaveBeenCalledWith(
    relayRecord.offer,
    { type: "amble.owner.preview-offer", credential: relayRecord.credential },
    4096,
    relayRecord,
  );
});
test.each(["serverId", "daemonPublicKeyB64"])("rejects substituted %s", async (field) => {
  fixture.request.mockResolvedValue({
    type: "amble.owner.preview-offer",
    offer: { ...offer, [field]: "different" },
  });
  await expect(resolveNativeRemotePreview("host")).rejects.toThrow("OWNER_IDENTITY_DENIED");
});
test("retired authority during metadata exchange cannot proceed to preview admission", async () => {
  let finish!: (response: unknown) => void;
  fixture.request.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const pending = resolveNativeRemotePreview("host");
  await vi.waitFor(() => expect(fixture.request).toHaveBeenCalled());
  fixture.read.mockResolvedValue({ ...record, credential: "replacement" });
  finish({ type: "amble.owner.preview-offer", offer });
  await expect(pending).rejects.toThrow("PREVIEW_REMOTE_AUTHORITY_REPLACED");
});
