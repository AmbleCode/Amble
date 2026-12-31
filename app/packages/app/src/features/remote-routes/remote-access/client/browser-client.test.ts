/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { indexedDB } from "fake-indexeddb";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";

// These tests load WebCrypto and the relay stack; a loaded runner needs more than 5 s.
vi.setConfig({ testTimeout: 30_000 });

const mocks = vi.hoisted(() => ({
  desktop: vi.fn(),
  open: vi.fn(),
  direct: vi.fn(),
  proof: vi.fn(),
  exchange: vi.fn(),
}));
vi.mock("@/desktop/host", () => ({ getDesktopHost: mocks.desktop }));
vi.mock("@/utils/native-encrypted-relay", () => ({
  openRelayChannel: mocks.open,
  openPinnedEncryptedChannel: mocks.direct,
  exchange: async (...args: [unknown, { type: string }, number?]) =>
    args[1].type === "lyre.identity.challenge"
      ? { ...args[1], host: "browser-host", challenge: "B".repeat(42) + "A=" }
      : mocks.exchange(...args),
}));
vi.mock("./browser-lan-proof", () => ({ browserLanProof: mocks.proof }));
const offer = {
  serverId: "browser-host",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  relayEndpoint: "relay.example:443",
  relayUseTls: true,
};
const learnedLanOffer = {
  kind: "amble-owner-lan-v1" as const,
  serverId: offer.serverId,
  daemonPublicKeyB64: offer.daemonPublicKeyB64,
  endpoint: { address: "192.168.1.2", port: 6792 },
};
const lanStatus = (lan = learnedLanOffer) =>
  JSON.stringify({
    type: "session",
    message: {
      type: "status",
      payload: { status: "server_info", serverId: offer.serverId, authenticatedLanOffer: lan },
    },
  });
const invitation = {
  kind: "amble-owner-v1" as const,
  code: "123456",
  offer,
  permissions: ["workspace.read" as const],
};
const enrolled = {
  principalId: "browser-device",
  label: "Web browser",
  credential: "private-device-credential",
  permissions: invitation.permissions,
};
const channel = () => ({
  close: vi.fn(),
  send: vi.fn().mockResolvedValue(undefined),
  message: vi.fn((_listener: (data: string | ArrayBuffer) => void) => () => {}),
  closed: vi.fn(() => () => {}),
});

beforeEach(() => {
  vi.stubGlobal("indexedDB", indexedDB);
  vi.resetModules();
  vi.resetAllMocks();
  window.localStorage.clear();
  mocks.desktop.mockReturnValue(null);
  mocks.open.mockResolvedValue(channel());
  mocks.direct.mockResolvedValue(channel());
  mocks.proof.mockResolvedValue("browser-proof");
  mocks.exchange.mockResolvedValue(enrolled);
});
afterEach(() => vi.restoreAllMocks());

it("a captured account forget cannot revoke or close a newer manual browser pairing", async () => {
  const store = await import("./store.browser");
  const old = { ...enrolled, offer, accountPaired: true };
  await store.saveBrowserOwnerRecord(old);
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const api = await import("./index");
  const close = vi.fn(async () => {});
  const stop = api.registerRemotePreviewCleanup(close);
  const cleanup = blocked.then(() =>
    api.forgetNativeOwnerHost(offer.serverId, {
      principalId: old.principalId,
      offer: old.offer,
      accountPaired: old.accountPaired,
    }),
  );
  const manual = {
    ...old,
    principalId: "manual-browser",
    credential: "new-manual-credential",
    accountPaired: false,
  };
  await store.saveBrowserOwnerRecord(manual);
  release();
  try {
    await cleanup;
    expect(await store.readBrowserOwnerRecord(offer.serverId)).toEqual(manual);
    expect(close).not.toHaveBeenCalled();
    expect(mocks.exchange).not.toHaveBeenCalled();
  } finally {
    stop();
  }
});

it("conditional browser forgetting revokes the captured old credential after local deletion", async () => {
  const store = await import("./store.browser");
  const old = { ...enrolled, offer, accountPaired: true };
  await store.saveBrowserOwnerRecord(old);
  const api = await import("./index");
  mocks.exchange.mockImplementation(
    async (_channel: unknown, input: { type: string; credential: string }) => {
      if (input.type === "lyre.owner.revoke") {
        expect(store.records()).toEqual([]);
        await store.saveBrowserOwnerRecord({
          ...old,
          principalId: "manual-browser",
          credential: "new-manual-credential",
          accountPaired: false,
        });
      }
      return {};
    },
  );
  await api.forgetNativeOwnerHost(offer.serverId, {
    principalId: old.principalId,
    offer,
    accountPaired: true,
  });
  expect(await store.readBrowserOwnerRecord(offer.serverId)).toMatchObject({
    credential: "new-manual-credential",
    accountPaired: false,
  });
  expect(mocks.exchange).toHaveBeenCalledWith(
    expect.anything(),
    { type: "lyre.owner.revoke", credential: old.credential },
    4096,
  );
});

it("manages Owner invitations through the browser's pinned channel and closes it", async () => {
  const { saveBrowserOwnerRecord } = await import("./store.browser");
  await saveBrowserOwnerRecord({ ...enrolled, permissions: ["access.manage"], offer });
  const api = await import("./index");
  const connection = channel();
  mocks.open.mockResolvedValue(connection);
  mocks.exchange.mockResolvedValue({
    type: "lyre.owner.managed",
    action: "approve",
    invitation: { ...invitation, permissions: ["access.manage"] },
  });
  const result = await api.manageOwnerHost(
    { serverId: offer.serverId, action: "approve", label: "Phone" },
    async () => ({ accessToken: "owning-account-bearer", current: () => true }),
  );
  expect(result.action).toBe("approve");
  expect(mocks.exchange).toHaveBeenCalledWith(
    connection,
    {
      type: "lyre.owner.manage",
      action: "approve",
      label: "Phone",
      credential: enrolled.credential,
      accessToken: "owning-account-bearer",
    },
    65536,
  );
  expect(connection.close).toHaveBeenCalledOnce();
});

it("pairs without Electron, retains credentials across reload, and admits before opening RPC", async () => {
  let api = await import("./index");
  const result = await api.getOwnerEnrollmentClient()!.enroll(invitation);
  expect(result).toEqual({ serverId: offer.serverId, label: "Web browser", offer });
  expect(JSON.stringify(result)).not.toContain(enrolled.credential);
  expect(mocks.exchange).toHaveBeenCalledWith(
    expect.anything(),
    {
      type: "lyre.owner.enroll",
      code: invitation.code,
      deviceModel: "Web browser",
      identity: { signature: expect.any(String) },
    },
    undefined,
  );
  expect(window.localStorage.getItem("lyre.owner.browser-hosts.v1")).not.toContain(invitation.code);

  vi.resetModules();
  api = await import("./index");
  const connection = channel();
  mocks.open.mockResolvedValue(connection);
  let resolveAdmission!: (value: unknown) => void;
  mocks.exchange.mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveAdmission = resolve;
      }),
  );
  const transport = api.createNativeOwnerTransportFactory(offer.serverId)!({ url: "unused" });
  const opened = vi.fn();
  transport.onOpen(opened);
  await vi.waitFor(() =>
    expect(mocks.exchange).toHaveBeenLastCalledWith(connection, {
      type: "lyre.owner.admit",
      credential: enrolled.credential,
    }),
  );
  expect(opened).not.toHaveBeenCalled();
  expect(() => transport.send("rpc")).toThrow("OWNER_CONNECTION_UNAVAILABLE");
  resolveAdmission({ type: "lyre.owner.ready" });
  await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce());
  transport.send("rpc");
  await vi.waitFor(() => expect(connection.send).toHaveBeenCalledWith("rpc"));
  transport.close();
  expect(connection.close).toHaveBeenCalledOnce();
});

it("keeps desktop account enrollment bound to its bridge and omits the renderer token", async () => {
  const remote = {
    enrollAccount: vi.fn(function (this: unknown, input: { offer: typeof offer }) {
      expect(this).toBe(remote);
      expect(input).toEqual({ offer });
      return Promise.resolve(enrolled);
    }),
  };
  mocks.desktop.mockReturnValue({ remoteOwner: remote });
  const api = await import("./index");
  await api.getOwnerEnrollmentClient()!.enrollWithAccount!({
    offer,
    accessToken: "renderer-token-must-stay-local",
  });
  expect(remote.enrollAccount).toHaveBeenCalledOnce();
  expect(mocks.open).not.toHaveBeenCalled();
});

it("fails closed when a stored credential is absent or forgotten", async () => {
  const api = await import("./index");
  await api.getOwnerEnrollmentClient()!.enroll(invitation);
  await api.forgetNativeOwnerHost(offer.serverId);
  mocks.open.mockClear();
  const transport = api.createNativeOwnerTransportFactory(offer.serverId)!({ url: "unused" });
  const failed = vi.fn();
  transport.onError(failed);
  await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
  expect(mocks.open).not.toHaveBeenCalled();
});

it.each([undefined, offer])(
  "retains account pairing across reload when the host returns relay metadata: %j",
  async (relayOffer) => {
    let api = await import("./index");
    mocks.exchange.mockResolvedValueOnce({ ...enrolled, ...(relayOffer ? { relayOffer } : {}) });
    const result = await api.getOwnerEnrollmentClient()!.enrollWithAccount!({
      offer,
      accessToken: "temporary-account-test-token",
    });
    expect(result).toEqual({
      serverId: offer.serverId,
      label: enrolled.label,
      offer,
      relayOffer: relayOffer ?? null,
      discard: expect.any(Function),
    });
    const saved = window.localStorage.getItem("lyre.owner.browser-hosts.v1")!;
    expect(JSON.parse(saved)).toEqual([
      { ...enrolled, accountPaired: true, offer, ...(relayOffer ? { relayOffer } : {}) },
    ]);
    expect(saved).not.toContain("temporary-account-test-token");
    expect(JSON.stringify(result)).not.toContain(enrolled.credential);

    vi.resetModules();
    api = await import("./index");
    expect(await api.listSavedOwnerConnections()).toEqual([
      { serverId: offer.serverId, offer, accountPaired: true, principalId: enrolled.principalId },
    ]);
    mocks.exchange.mockResolvedValue({ type: "lyre.owner.ready" });
    const transport = api.createNativeOwnerTransportFactory(offer.serverId)!({ url: "unused" });
    const opened = vi.fn();
    transport.onOpen(opened);
    await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce());
    expect(mocks.exchange).toHaveBeenLastCalledWith(expect.anything(), {
      type: "lyre.owner.admit",
      credential: enrolled.credential,
    });
    transport.close();
  },
);

it("keeps the host-issued owner permissions for a browser account pairing", async () => {
  const permissions = ["workspace.read", "workspace.write", "daemon.read"];
  mocks.exchange.mockResolvedValueOnce({ ...enrolled, permissions });
  const api = await import("./index");
  await api.getOwnerEnrollmentClient()!.enrollWithAccount!({
    offer,
    accessToken: "temporary-account-test-token",
  });
  expect(mocks.exchange).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      type: "lyre.owner.account",
      accessToken: "temporary-account-test-token",
    }),
    65536,
  );
  expect(
    JSON.parse(window.localStorage.getItem("lyre.owner.browser-hosts.v1")!)[0].permissions,
  ).toEqual(permissions);
});

it("self-revokes this browser on the host before removing the saved pairing", async () => {
  const api = await import("./index");
  await api.getOwnerEnrollmentClient()!.enroll(invitation);
  mocks.open.mockClear();
  mocks.exchange.mockClear();
  await api.forgetNativeOwnerHost(offer.serverId);
  expect(mocks.exchange).toHaveBeenCalledWith(
    expect.anything(),
    { type: "lyre.owner.revoke", credential: enrolled.credential },
    4096,
  );
  expect(window.localStorage.getItem("lyre.owner.browser-hosts.v1")).toBe("[]");
});

it("removes the browser pairing even when the host is unreachable for self-revocation", async () => {
  const api = await import("./index");
  await api.getOwnerEnrollmentClient()!.enroll(invitation);
  mocks.open.mockRejectedValue(new Error("PREVIEW_DISCONNECTED"));
  await expect(api.forgetNativeOwnerHost(offer.serverId)).resolves.toBeUndefined();
  expect(window.localStorage.getItem("lyre.owner.browser-hosts.v1")).toBe("[]");
});

it("does not consume a pairing code when browser storage is blocked", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  const api = await import("./index");
  await expect(api.getOwnerEnrollmentClient()!.enroll(invitation)).rejects.toThrow(
    "OWNER_STORAGE_UNAVAILABLE",
  );
  expect(mocks.open).not.toHaveBeenCalled();
});

it("denies a host that returns different permissions without saving its credential", async () => {
  mocks.exchange.mockResolvedValue({ ...enrolled, permissions: ["workspace.write"] });
  const api = await import("./index");
  await expect(api.getOwnerEnrollmentClient()!.enroll(invitation)).rejects.toThrow(
    "OWNER_PERMISSION_DENIED",
  );
  expect(window.localStorage.getItem("lyre.owner.browser-hosts.v1")).toBe("[]");
});

it("keeps Electron on its native bridge and does not silently replace a missing bridge", async () => {
  const enroll = vi.fn();
  mocks.desktop.mockReturnValue({ remoteOwner: { enroll } });
  const api = await import("./index");
  expect(api.getOwnerEnrollmentClient()!.enroll).toBe(enroll);
  expect(api.createNativeOwnerTransportFactory("host")).toBeNull();
  mocks.desktop.mockReturnValue({});
  expect(api.getOwnerEnrollmentClient()).toBeNull();
  expect(mocks.open).not.toHaveBeenCalled();
});

it("refreshes a relay-paired browser to the host's current LAN-preferred offer", async () => {
  const api = await import("./index");
  await api.getOwnerEnrollmentClient()!.enroll(invitation);
  const lanOffer = {
    version: 2 as const,
    serverId: offer.serverId,
    daemonPublicKeyB64: offer.daemonPublicKeyB64,
    direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
    relay: { endpoint: "relay.example:443", useTls: true },
  };
  mocks.exchange.mockResolvedValueOnce({ type: "lyre.owner.preview-offer", offer: lanOffer });
  const resolved = await api.resolveNativeRemotePreview(offer.serverId);
  expect(resolved.offer).toEqual(lanOffer);
  expect(mocks.open).toHaveBeenCalled();
  expect(mocks.exchange).toHaveBeenLastCalledWith(
    expect.anything(),
    { type: "lyre.owner.preview-offer", credential: enrolled.credential },
    4096,
  );
});

it("learns a pinned LAN route, uses it on reconnect, and falls back when unavailable", async () => {
  const api = await import("./index");
  await api.getOwnerEnrollmentClient()!.enroll(invitation);
  const relayChannel = channel();
  mocks.open.mockResolvedValueOnce(relayChannel);
  mocks.exchange.mockResolvedValue({ type: "lyre.owner.ready" });
  const first = api.createNativeOwnerTransportFactory(offer.serverId)!({ url: "unused" });
  const firstOpened = vi.fn();
  const firstClosed = vi.fn();
  first.onOpen(firstOpened);
  first.onClose(firstClosed);
  await vi.waitFor(() => expect(firstOpened).toHaveBeenCalledOnce());
  const lanOffer = {
    kind: "amble-owner-lan-v1" as const,
    serverId: offer.serverId,
    daemonPublicKeyB64: offer.daemonPublicKeyB64,
    endpoint: { address: "192.168.1.2", port: 6792 },
  };
  relayChannel.message.mock.calls[0]![0](
    JSON.stringify({
      type: "session",
      message: {
        type: "status",
        payload: {
          status: "server_info",
          serverId: offer.serverId,
          authenticatedLanOffer: lanOffer,
        },
      },
    }),
  );
  await vi.waitFor(() =>
    expect(window.localStorage.getItem("lyre.owner.browser-lan-routes.v1")).toContain(
      "192.168.1.2",
    ),
  );
  // A fresh relay pairing promotes itself once the learned LAN pin is reachable.
  await vi.waitFor(() => expect(firstClosed).toHaveBeenCalledOnce());
  expect(relayChannel.close).toHaveBeenCalledOnce();
  expect(first.getConnectionRoute?.()).toBeUndefined();
  first.close();
  mocks.open.mockClear();
  const second = api.createNativeOwnerTransportFactory(offer.serverId)!({ url: "unused" });
  const secondOpened = vi.fn();
  second.onOpen(secondOpened);
  await vi.waitFor(() => expect(secondOpened).toHaveBeenCalledOnce());
  expect(mocks.proof).toHaveBeenCalledWith(enrolled.credential, offer.serverId);
  expect(mocks.direct).toHaveBeenCalledWith(
    lanOffer,
    "ws://192.168.1.2:6792/api/owner-lan/connect",
    expect.any(AbortSignal),
    expect.any(Function),
  );
  expect(mocks.open).not.toHaveBeenCalled();
  expect(second.getConnectionRoute?.()).toEqual({
    type: "directTcp",
    endpoint: "192.168.1.2:6792",
  });
  second.close();

  mocks.direct.mockRejectedValueOnce(new Error("blocked"));
  const third = api.createNativeOwnerTransportFactory(offer.serverId)!({ url: "unused" });
  const thirdOpened = vi.fn();
  third.onOpen(thirdOpened);
  await vi.waitFor(() => expect(thirdOpened).toHaveBeenCalledOnce());
  expect(mocks.open).toHaveBeenCalled();
  expect(third.getConnectionRoute?.()).toMatchObject({ type: "relay" });
  third.close();

  window.localStorage.setItem(
    "lyre.owner.browser-lan-routes.v1",
    JSON.stringify([
      {
        serverId: offer.serverId,
        offer: { ...lanOffer, daemonPublicKeyB64: "B".repeat(43) + "=" },
      },
    ]),
  );
  mocks.direct.mockClear();
  const fourth = api.createNativeOwnerTransportFactory(offer.serverId)!({ url: "unused" });
  const fourthOpened = vi.fn();
  fourth.onOpen(fourthOpened);
  await vi.waitFor(() => expect(fourthOpened).toHaveBeenCalledOnce());
  expect(mocks.direct).not.toHaveBeenCalled();
  expect(fourth.getConnectionRoute?.()).toMatchObject({ type: "relay" });
  fourth.close();
  await api.forgetNativeOwnerHost(offer.serverId);
  expect(window.localStorage.getItem("lyre.owner.browser-lan-routes.v1")).toBe("[]");
});

it("keeps a working relay when the newly learned LAN is blocked, without retrying each status", async () => {
  const api = await import("./index");
  await api.getOwnerEnrollmentClient()!.enroll(invitation);
  const relayChannel = channel();
  mocks.open.mockResolvedValueOnce(relayChannel);
  mocks.direct.mockRejectedValue(new Error("PREVIEW_DISCONNECTED"));
  mocks.exchange.mockResolvedValue({ type: "lyre.owner.ready" });
  const transport = api.createNativeOwnerTransportFactory(offer.serverId)!({ url: "unused" });
  const opened = vi.fn(),
    closed = vi.fn(),
    error = vi.fn();
  transport.onOpen(opened);
  transport.onClose(closed);
  transport.onError(error);
  try {
    await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce());
    const status = JSON.stringify({
      type: "session",
      message: {
        type: "status",
        payload: {
          status: "server_info",
          serverId: offer.serverId,
          authenticatedLanOffer: {
            kind: "amble-owner-lan-v1",
            ...offer,
            relayEndpoint: undefined,
            relayUseTls: undefined,
            endpoint: { address: "192.168.1.2", port: 6792 },
          },
        },
      },
    });
    const listener = relayChannel.message.mock.calls[0]![0];
    listener(status);
    await vi.waitFor(() => expect(mocks.direct).toHaveBeenCalledOnce());
    listener(status);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(mocks.direct).toHaveBeenCalledOnce();
    expect(closed).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(transport.getConnectionRoute?.()).toMatchObject({ type: "relay" });
    transport.send("still connected");
    await vi.waitFor(() => expect(relayChannel.send).toHaveBeenCalledWith("still connected"));
  } finally {
    transport.close();
  }
});

it("automatically reconnects the daemon client on LAN with the same saved identity", async () => {
  const api = await import("./index");
  await api.getOwnerEnrollmentClient()!.enroll(invitation);
  mocks.exchange.mockResolvedValue({ type: "lyre.owner.ready" });
  const relay = channel(),
    probe = channel(),
    direct = channel();
  const hellos: { clientId: string }[] = [];
  const status = JSON.stringify({
    type: "session",
    message: {
      type: "status",
      payload: {
        status: "server_info",
        serverId: offer.serverId,
        authenticatedLanOffer: {
          kind: "amble-owner-lan-v1",
          serverId: offer.serverId,
          daemonPublicKeyB64: offer.daemonPublicKeyB64,
          endpoint: { address: "192.168.1.2", port: 6792 },
        },
      },
    },
  });
  for (const current of [relay, direct]) {
    current.send.mockImplementation(async (data) => {
      const frame = JSON.parse(data as string);
      if (frame.type === "hello") {
        hellos.push(frame);
        current.message.mock.calls[0]![0](status);
      }
    });
  }
  mocks.open.mockResolvedValueOnce(relay);
  mocks.direct.mockResolvedValueOnce(probe).mockResolvedValueOnce(direct);
  const client = new DaemonClient({
    url: "paseo-owner://browser-host",
    clientId: "stable-browser-id",
    transportFactory: api.createNativeOwnerTransportFactory(offer.serverId)!,
    reconnect: { baseDelayMs: 1, maxDelayMs: 5 },
  });
  try {
    await client.connect();
    await vi.waitFor(() =>
      expect(client.getConnectionRoute()).toEqual({
        type: "directTcp",
        endpoint: "192.168.1.2:6792",
      }),
    );
    expect(client.getConnectionState().status).toBe("connected");
    expect(hellos.map((hello) => hello.clientId)).toEqual([
      "stable-browser-id",
      "stable-browser-id",
    ]);
    expect(relay.close).toHaveBeenCalledOnce();
    expect(probe.close).toHaveBeenCalledOnce();
    expect(direct.close).not.toHaveBeenCalled();
    expect(
      mocks.exchange.mock.calls.filter(([, request]) => request.type === "lyre.owner.admit"),
    ).toEqual(
      [relay, direct].map((current) => [
        current,
        {
          type: "lyre.owner.admit",
          credential: enrolled.credential,
        },
      ]),
    );
  } finally {
    await client.close();
  }
});

it("drains writes accepted during the LAN probe before reconnecting", async () => {
  const api = await import("./index");
  await api.getOwnerEnrollmentClient()!.enroll(invitation);
  const relay = channel();
  let releaseFirst!: () => void, releaseSecond!: () => void;
  relay.send
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          releaseFirst = resolve;
        }),
    )
    .mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          releaseSecond = resolve;
        }),
    );
  mocks.open.mockResolvedValueOnce(relay);
  mocks.exchange.mockResolvedValue({ type: "lyre.owner.ready" });
  const transport = api.createNativeOwnerTransportFactory(offer.serverId)!({ url: "unused" });
  const opened = vi.fn();
  transport.onOpen(opened);
  try {
    await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce());
    transport.send("first write");
    await vi.waitFor(() => expect(relay.send).toHaveBeenCalledOnce());
    relay.message.mock.calls[0]![0](lanStatus());
    await vi.waitFor(() => expect(mocks.direct).toHaveBeenCalledOnce());
    transport.send("second write");
    releaseFirst();
    await vi.waitFor(() => expect(relay.send).toHaveBeenCalledTimes(2));
    expect(relay.close).not.toHaveBeenCalled();
    releaseSecond();
    await vi.waitFor(() => expect(relay.close).toHaveBeenCalledOnce());
    expect(relay.send.mock.calls.map(([value]) => value)).toEqual(["first write", "second write"]);
  } finally {
    transport.close();
  }
});

it("does not reconnect to a replacement LAN offer that was not probed", async () => {
  const api = await import("./index");
  await api.getOwnerEnrollmentClient()!.enroll(invitation);
  const relay = channel(),
    probe = channel();
  let finish!: (value: ReturnType<typeof channel>) => void;
  mocks.direct.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  mocks.open.mockResolvedValueOnce(relay);
  mocks.exchange.mockResolvedValue({ type: "lyre.owner.ready" });
  const transport = api.createNativeOwnerTransportFactory(offer.serverId)!({ url: "unused" });
  const opened = vi.fn();
  transport.onOpen(opened);
  try {
    await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce());
    const receive = relay.message.mock.calls[0]![0];
    receive(lanStatus());
    await vi.waitFor(() => expect(mocks.direct).toHaveBeenCalledOnce());
    receive(lanStatus({ ...learnedLanOffer, endpoint: { address: "192.168.1.3", port: 6792 } }));
    finish(probe);
    await vi.waitFor(() => expect(probe.close).toHaveBeenCalledOnce());
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(mocks.direct).toHaveBeenCalledOnce();
    expect(relay.close).not.toHaveBeenCalled();
    expect(transport.getConnectionRoute?.()).toMatchObject({ type: "relay" });
  } finally {
    transport.close();
  }
});

it("retains relay when optional LAN route storage fails", async () => {
  const api = await import("./index");
  await api.getOwnerEnrollmentClient()!.enroll(invitation);
  const save = Storage.prototype.setItem;
  const cacheWrite = vi
    .spyOn(Storage.prototype, "setItem")
    .mockImplementation(function (this: Storage, key, value) {
      if (key === "lyre.owner.browser-lan-routes.v1") throw new Error("blocked");
      save.call(this, key, value);
    });
  const relay = channel();
  mocks.open.mockResolvedValueOnce(relay);
  mocks.exchange.mockResolvedValue({ type: "lyre.owner.ready" });
  const transport = api.createNativeOwnerTransportFactory(offer.serverId)!({ url: "unused" });
  const opened = vi.fn();
  transport.onOpen(opened);
  try {
    await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce());
    cacheWrite.mockClear();
    relay.message.mock.calls[0]![0](lanStatus());
    await vi.waitFor(() => expect(cacheWrite).toHaveBeenCalledOnce());
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(mocks.direct).not.toHaveBeenCalled();
    expect(relay.close).not.toHaveBeenCalled();
    expect(transport.getConnectionRoute?.()).toMatchObject({ type: "relay" });
  } finally {
    transport.close();
  }
});

it("tells a browser to use the app for a local network invitation", async () => {
  const { getOwnerEnrollmentClient } = await import("./index");
  await expect(
    getOwnerEnrollmentClient()!.enroll({
      ...invitation,
      kind: "lyre-owner-lan-enrollment-v1",
      offer: learnedLanOffer,
    }),
  ).rejects.toThrow("OWNER_NATIVE_CLIENT_REQUIRED");
  expect(mocks.direct).not.toHaveBeenCalled();
  expect(mocks.open).not.toHaveBeenCalled();
});
