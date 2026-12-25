import { beforeEach, expect, it, vi } from "vitest";
import { indexedDB } from "fake-indexeddb";

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  capacity: vi.fn(),
  save: vi.fn(),
  read: vi.fn(),
  forget: vi.fn(),
  open: vi.fn(),
  exchange: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("expo/fetch", () => ({ fetch: mocks.fetch }));
// The Node runner cannot resolve Expo's CJS winter runtime, and this device has no
// native discovery module. Same boundary mock as native-discovery.test.ts.
vi.mock("expo", () => ({ requireOptionalNativeModule: () => null }));
vi.mock("@/utils/native-encrypted-relay", () => ({
  nativeRequest: mocks.request,
  openNativeChannel: mocks.open,
  exchange: async (channel: unknown, input: { type: string }, limit?: number) => {
    if (input.type === "amble.identity.challenge")
      return { ...input, host: "host", challenge: "B".repeat(42) + "A=" };
    if (input.type === "amble.owner.enroll") return mocks.request(offer, input, limit);
    return limit === undefined
      ? mocks.exchange(channel, input)
      : mocks.exchange(channel, input, limit);
  },
}));
vi.mock("./store.native", () => ({
  checkOwnerCapacity: mocks.capacity,
  saveOwnerRecord: mocks.save,
  saveOwnerRelayOffer: vi.fn(),
  saveOwnerLanOffer: vi.fn(),
  saveOwnerOverlayOffer: vi.fn(),
  readOwnerRecord: mocks.read,
  forgetOwnerRecord: mocks.forget,
}));
const offer = {
  serverId: "host",
  daemonPublicKeyB64: "key",
  relayEndpoint: "localhost:1234",
  relayUseTls: false,
};
const permissions = ["workspace.read" as const];
const invitation = { kind: "amble-owner-v1" as const, code: "single-use", offer, permissions };
const record = {
  principalId: "device",
  label: "Owner",
  credential: "private-secret",
  permissions,
  offer,
};
beforeEach(() => {
  vi.stubGlobal("indexedDB", indexedDB);
  vi.resetModules();
  vi.resetAllMocks();
  mocks.capacity.mockResolvedValue(undefined);
  mocks.save.mockResolvedValue(undefined);
  mocks.read.mockResolvedValue(record);
  mocks.open.mockResolvedValue({ close: vi.fn() });
  mocks.request.mockResolvedValue({
    principalId: record.principalId,
    label: record.label,
    credential: record.credential,
    permissions,
  });
});

it("sends an account-verified Owner invitation request through the native saved connection", async () => {
  const api = await import("./index.native");
  mocks.read.mockResolvedValue({ ...record, permissions: ["access.manage"] });
  const channel = { close: vi.fn() };
  mocks.open.mockResolvedValue(channel);
  mocks.exchange.mockResolvedValue({
    type: "amble.owner.managed",
    action: "approve",
    invitation: { ...invitation, permissions: ["access.manage"] },
  });
  const result = await api.manageOwnerHost(
    { serverId: "host", action: "approve", label: "Tablet" },
    async () => ({ accessToken: "owning-account-bearer", current: () => true }),
  );
  expect(result.action).toBe("approve");
  expect(mocks.open).toHaveBeenCalledWith(offer, expect.any(AbortSignal));
  expect(mocks.exchange).toHaveBeenCalledWith(
    channel,
    {
      type: "amble.owner.manage",
      action: "approve",
      label: "Tablet",
      credential: record.credential,
      accessToken: "owning-account-bearer",
    },
    65536,
  );
}, 60000);

it("returns only public host metadata after storing the exact approved offer", async () => {
  const { getOwnerEnrollmentClient } = await import("./index.native");
  const result = await getOwnerEnrollmentClient().enroll(invitation);
  expect(result).toEqual({ serverId: "host", label: "Owner", offer });
  expect(JSON.stringify(result)).not.toContain(record.credential);
  expect(mocks.save).toHaveBeenCalledWith({ ...record, accountPaired: false });
});

it("self-revokes this device on the host before forgetting the pairing locally", async () => {
  const api = await import("./index.native");
  const channel = { close: vi.fn() };
  mocks.open.mockResolvedValue(channel);
  await api.forgetNativeOwnerHost(offer.serverId);
  expect(mocks.exchange).toHaveBeenCalledWith(
    channel,
    { type: "amble.owner.revoke", credential: record.credential },
    4096,
  );
  expect(mocks.forget).toHaveBeenCalledWith(offer.serverId);
});

it("forgets the pairing locally when the host is unreachable for self-revocation", async () => {
  mocks.request.mockRejectedValue(new Error("PREVIEW_DISCONNECTED"));
  const api = await import("./index.native");
  await expect(api.forgetNativeOwnerHost(offer.serverId)).resolves.toBeUndefined();
  expect(mocks.forget).toHaveBeenCalledWith(offer.serverId);
});

it("refuses an enrollment response that broadens approved permissions", async () => {
  // Wire responses contain no offer: identity comes only from the reviewed invitation.
  mocks.request.mockResolvedValue({
    principalId: "device",
    label: "Owner",
    credential: "private-secret",
    permissions: ["daemon.manage"],
  });
  const { getOwnerEnrollmentClient } = await import("./index.native");
  await expect(getOwnerEnrollmentClient().enroll(invitation)).rejects.toThrow(
    "OWNER_PERMISSION_DENIED",
  );
  expect(mocks.save).not.toHaveBeenCalled();
});

it("rejects a developer-scoped grant wrapped in an owner invitation", async () => {
  mocks.request.mockResolvedValue({
    principalId: "device",
    label: "Developer",
    credential: "secret",
    permissions: ["workspace.read", "workspace.write", "daemon.read"],
    developer: { principalId: "device", projectIds: ["project-a"] },
  });
  const { getOwnerEnrollmentClient } = await import("./index.native");
  await expect(getOwnerEnrollmentClient().enroll(invitation)).rejects.toThrow(
    "OWNER_PERMISSION_DENIED",
  );
  expect(mocks.save).not.toHaveBeenCalled();
});

it("checks host capacity before consuming the single-use invitation", async () => {
  mocks.capacity.mockRejectedValue(new Error("OWNER_HOST_LIMIT"));
  const { getOwnerEnrollmentClient } = await import("./index.native");
  await expect(getOwnerEnrollmentClient().enroll(invitation)).rejects.toThrow("OWNER_HOST_LIMIT");
  expect(mocks.request).not.toHaveBeenCalled();
});

it("does not open RPC for an unrecognized admission response", async () => {
  const channel = { close: vi.fn(), message: vi.fn(), closed: vi.fn(), send: vi.fn() };
  mocks.open.mockResolvedValue(channel);
  mocks.exchange.mockResolvedValue({ type: "amble.preview.ready" });
  const { ownerTransport } = await import("./transport.native");
  const transport = ownerTransport("host");
  const open = vi.fn(),
    error = vi.fn();
  transport.onOpen(open);
  transport.onError(error);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect(open).not.toHaveBeenCalled();
  expect(channel.close).toHaveBeenCalledOnce();
  expect(mocks.open).toHaveBeenCalledWith(offer, expect.any(AbortSignal));
  expect(mocks.exchange).toHaveBeenCalledWith(channel, {
    type: "amble.owner.admit",
    credential: record.credential,
  });
  expect(() => transport.send("rpc")).toThrow("OWNER_CONNECTION_UNAVAILABLE");
});

it("never creates an unauthenticated transport when the saved credential is missing", async () => {
  mocks.read.mockRejectedValue(new Error("OWNER_REPAIR_REQUIRED"));
  const { ownerTransport } = await import("./transport.native");
  const transport = ownerTransport("unknown");
  const error = vi.fn();
  transport.onError(error);
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect(mocks.open).not.toHaveBeenCalled();
});

it("Nearby native requests include bounded device details without a code or credentials", async () => {
  const request = mocks.fetch.mockImplementation(async (url: unknown) => {
    if (typeof url !== "string") throw new TypeError("Native fetch requires a URL string");
    return new Response('{"requested":true}');
  });
  try {
    const api = await import("./index.native");
    await api.requestNearbyOwner({ baseUrl: "http://192.168.1.2:6792" });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]![1]?.signal?.aborted).toBe(true);
    expect(request.mock.calls[0]![1]).toMatchObject({
      body: "{}",
      headers: {
        "X-Amble-Client-Name": expect.any(String),
        "X-Amble-Client-Platform": expect.any(String),
      },
    });
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.request).not.toHaveBeenCalled();
  } finally {
    request.mockReset();
  }
});

it("direct notification passes a string URL to the native streaming bridge", async () => {
  mocks.fetch.mockImplementation(async (url: unknown) => {
    if (typeof url !== "string") throw new TypeError("Native fetch requires a URL string");
    return new Response('{"requested":true}', { status: 202 });
  });
  const api = await import("./index.native");
  await api.requestDirectOwner({ baseUrl: "http://192.168.1.2:6792" });
  expect(mocks.fetch).toHaveBeenCalledWith(
    "http://192.168.1.2:6792/api/direct-pairing/request",
    expect.objectContaining({ body: "{}", redirect: "error" }),
  );
  expect(mocks.save).not.toHaveBeenCalled();
});

it("code verification uses the native stream and rejects an unsupported host before enrollment", async () => {
  mocks.fetch.mockImplementation(async (url: unknown) => {
    if (typeof url !== "string") throw new TypeError("Native fetch requires a URL string");
    return new Response("", { status: 404 });
  });
  const api = await import("./index.native");
  await expect(
    api.verifyNearbyOwner({ baseUrl: "http://192.168.1.2:6792", code: "123456" }),
  ).rejects.toThrow("OWNER_REPAIR_REQUIRED");
  expect(mocks.fetch).toHaveBeenCalledOnce();
  expect(mocks.fetch.mock.calls[0]![1]?.signal?.aborted).toBe(true);
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.request).not.toHaveBeenCalled();
});
