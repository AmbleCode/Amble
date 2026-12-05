/** @vitest-environment jsdom */
import { afterEach, expect, test, vi } from "vitest";
import { BROWSER_STREAM_STORAGE_KEY } from "@/features/mobile-viewer/client-preview/browser-channel";

const fixture = vi.hoisted(() => ({
  nativeConnect: vi.fn(),
  nativeOpen: vi.fn(),
  webOpen: vi.fn(),
  identity: vi.fn(),
  installationIdentity: vi.fn(),
  performIdentity: vi.fn(),
  exchange: vi.fn(),
}));
vi.mock("@/features/mobile-viewer/client-preview/hosted/index", async () => ({
  createAppStreamClient: (await import("@/features/mobile-viewer/client-preview/browser-channel"))
    .createAppStreamClient,
  protectAppStreamClient: (await import("@/features/mobile-viewer/client-preview/stream-safety"))
    .protectAppStreamClient,
  sharedAppBlocks: (await import("@/features/mobile-viewer/client-preview/safety-store"))
    .sharedAppBlocks,
  connectSavedBrowserNative: fixture.nativeConnect,
  openSavedNativeBrowserChannel: fixture.nativeOpen,
}));
vi.mock("./preview-channel.web", () => ({ openWebPreviewChannel: fixture.webOpen }));
vi.mock("./native-encrypted-relay", () => ({ exchange: fixture.exchange }));
vi.mock("@/features/pairing/client-identity", () => ({
  identityRequest: fixture.identity,
  installationIdentity: fixture.installationIdentity,
}));
vi.mock("@getpaseo/relay/e2ee", () => ({ performIdentityOperation: fixture.performIdentity }));

afterEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

test("the first hosted factory passes observation and exact saved proof context to native open and link refresh", async () => {
  vi.stubGlobal("window", {});
  const record = {
    connectionId: "device",
    label: "Native",
    credential: "saved-secret",
    offer: {
      version: 2,
      serverId: "host",
      daemonPublicKeyB64: "key",
      direct: { kind: "lan-e2ee-v1", address: "192.168.1.2", port: 6791 },
    },
    nativePreview: {
      target: { workspaceId: "workspace", scriptName: "native" },
      scope: { projectId: "project", targetId: "target", grant: "view" },
    },
  };
  const records = [record, { ...record, connectionId: "web", nativePreview: undefined }];
  const storage = {
    getItem: vi.fn((key: string) =>
      key === BROWSER_STREAM_STORAGE_KEY ? JSON.stringify(records) : null,
    ),
    setItem: vi.fn(),
    removeItem: vi.fn(),
  } as unknown as Storage;
  const nativeClose = vi.fn();
  const webClose = vi.fn();
  fixture.nativeOpen.mockResolvedValue({ close: nativeClose });
  fixture.webOpen.mockResolvedValue({ close: webClose });
  fixture.identity.mockImplementation(async (_host, _operation, _authority, _input, open) => {
    const channel = await open();
    channel.close();
    return { linked: true };
  });
  const native = { close: vi.fn() };
  fixture.nativeConnect.mockResolvedValue(native);
  const observe = vi.fn();
  const { getAppStreamClient } = await import("./app-stream-client.web");
  const client = getAppStreamClient(storage, observe)!;
  expect(getAppStreamClient(storage)).toBe(client);
  const signal = new AbortController().signal;
  const opened = await client.openNative("device", signal);
  // The client is wrapped by the stream-safety guard, so callers get a guarded session
  // whose close reaches the underlying native session.
  opened.close();
  await vi.waitFor(() => expect(native.close).toHaveBeenCalledOnce());
  expect(fixture.nativeConnect).toHaveBeenCalledWith(record, signal, observe);
  expect(await client.refreshLinks()).toEqual({ refreshed: 2, failed: 0 });
  expect(fixture.nativeOpen).toHaveBeenCalledWith(record, undefined, observe);
  expect(fixture.webOpen).toHaveBeenCalledWith(record.offer);
  expect(nativeClose).toHaveBeenCalledOnce();
  expect(webClose).toHaveBeenCalledOnce();
  expect(fixture.identity).toHaveBeenCalledWith(
    "host",
    "preview.link",
    "saved-secret",
    {
      type: "lyre.preview.link",
      credential: "saved-secret",
      includePreviewCapabilities: true,
    },
    expect.any(Function),
    expect.any(Function),
    { expectLinked: false },
  );
});

test("hosted factory does not create a client outside the browser", async () => {
  vi.stubGlobal("window", undefined);
  const { getAppStreamClient } = await import("./app-stream-client.web");
  expect(getAppStreamClient({} as Storage)).toBeUndefined();
  expect(fixture.nativeConnect).not.toHaveBeenCalled();
  expect(fixture.webOpen).not.toHaveBeenCalled();
});

test("native negotiated-link rejection retries plain proof with the same saved scope and closes both channels", async () => {
  const record = {
    connectionId: "native-device",
    label: "Native",
    credential: "saved-native-secret",
    offer: {
      version: 2 as const,
      serverId: "native-host",
      daemonPublicKeyB64: "key",
      direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
    },
    nativePreview: {
      target: { workspaceId: "workspace", scriptName: "native" },
      scope: { projectId: "project", targetId: "native-target", grant: "view" as const },
    },
  };
  const negotiated = { close: vi.fn() };
  const legacy = { close: vi.fn() };
  fixture.nativeOpen.mockResolvedValueOnce(negotiated).mockResolvedValueOnce(legacy);
  fixture.installationIdentity.mockResolvedValue({ testIdentity: true });
  fixture.performIdentity.mockImplementation(
    async (send, _identity, _host, _operation, _authority, input) => send(input),
  );
  fixture.exchange
    .mockRejectedValueOnce(new Error("OWNER_ADMISSION_DENIED"))
    .mockResolvedValueOnce({ linked: true });
  // Exercise the real identity-request finally block with inert identity/wire boundaries.
  const actual = await vi.importActual<typeof import("@/features/pairing/client-identity")>(
    "@/features/pairing/client-identity",
  );
  fixture.identity.mockImplementation(actual.identityRequest);
  const observe = vi.fn();
  const { createAppStreamPorts } = await import("./app-stream-client.web");
  const ports = createAppStreamPorts(observe);
  expect(await ports.linkRequest(record.offer, record.credential, record)).toEqual({
    linked: true,
  });
  expect(fixture.nativeOpen).toHaveBeenCalledTimes(2);
  expect(fixture.nativeOpen).toHaveBeenNthCalledWith(1, record, undefined, observe);
  expect(fixture.nativeOpen).toHaveBeenNthCalledWith(2, record, undefined, observe);
  expect(fixture.identity).toHaveBeenNthCalledWith(
    1,
    "native-host",
    "preview.link",
    "saved-native-secret",
    {
      type: "lyre.preview.link",
      credential: "saved-native-secret",
      includePreviewCapabilities: true,
    },
    expect.any(Function),
    expect.any(Function),
    { expectLinked: false },
  );
  expect(fixture.identity).toHaveBeenNthCalledWith(
    2,
    "native-host",
    "preview.link",
    "saved-native-secret",
    { type: "lyre.preview.link", credential: "saved-native-secret" },
    expect.any(Function),
    expect.any(Function),
    undefined,
  );
  expect(fixture.exchange).toHaveBeenNthCalledWith(1, negotiated, {
    type: "lyre.preview.link",
    credential: "saved-native-secret",
    includePreviewCapabilities: true,
  });
  expect(fixture.exchange).toHaveBeenNthCalledWith(2, legacy, {
    type: "lyre.preview.link",
    credential: "saved-native-secret",
  });
  expect(negotiated.close).toHaveBeenCalledOnce();
  expect(legacy.close).toHaveBeenCalledOnce();
  expect(fixture.webOpen).not.toHaveBeenCalled();
  expect(fixture.nativeConnect).not.toHaveBeenCalled();
});

test.each(["success", "denial"] as const)(
  "real hosted enrollment sends object frames after one parse and closes on %s",
  async (outcome) => {
    vi.stubGlobal("window", {});
    const relay =
      await vi.importActual<typeof import("@getpaseo/relay/e2ee")>("@getpaseo/relay/e2ee");
    const identityModule = await vi.importActual<
      typeof import("@/features/pairing/client-identity")
    >("@/features/pairing/client-identity");
    const wireModule = await vi.importActual<typeof import("./native-encrypted-relay")>(
      "./native-encrypted-relay",
    );
    const seed = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
    const identity = relay.identityFromSeed(seed);
    fixture.installationIdentity.mockResolvedValue(identity);
    fixture.performIdentity.mockImplementation(relay.performIdentityOperation);
    fixture.identity.mockImplementation(identityModule.identityRequest);
    fixture.exchange.mockImplementation(wireModule.exchange);

    const code = "fixture-invitation";
    const context = {
      host: "host",
      operation: "preview.enroll",
      authorityDigest: relay.identityAuthorityDigest(code),
      publicKey: identity.publicKey,
      challenge: seed,
    };
    const sent: Record<string, unknown>[] = [];
    const messages = new Set<(data: string | ArrayBuffer) => void>();
    const closes = new Set<(code: number) => void>();
    const reply = { id: "fixture-device", label: "Native", credential: "fixture-grant" };
    const raw = {
      send: vi.fn(async (wire: string) => {
        const input: unknown = JSON.parse(wire);
        expect(input).toEqual(expect.objectContaining({ type: expect.any(String) }));
        if (!input || typeof input !== "object" || Array.isArray(input))
          throw new Error("FIXTURE_OBJECT_FRAME_REQUIRED");
        const frame = input as Record<string, unknown>;
        sent.push(frame);
        let response: unknown;
        if (frame.type === "lyre.identity.challenge") {
          response = { type: "lyre.identity.challenge", ...context };
        } else if (outcome === "success") {
          response = reply;
        } else {
          response = { type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" };
        }
        for (const listener of messages) listener(JSON.stringify(response));
      }),
      message: (listener: (data: string | ArrayBuffer) => void) => {
        messages.add(listener);
        return () => messages.delete(listener);
      },
      closed: (listener: (code: number) => void) => {
        closes.add(listener);
        return () => closes.delete(listener);
      },
      close: vi.fn(() => {
        for (const listener of closes) listener(1000);
      }),
    };
    fixture.webOpen.mockResolvedValue(raw);
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
      removeItem: (key: string) => {
        values.delete(key);
      },
    } as unknown as Storage;
    const offer = {
      version: 2 as const,
      serverId: "host",
      daemonPublicKeyB64: "key",
      direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
    };
    const { getAppStreamClient } = await import("./app-stream-client.web");
    const client = getAppStreamClient(storage)!;
    if (outcome === "success") {
      await expect(client.enroll({ code, offer })).resolves.toEqual({
        connectionId: reply.id,
        label: reply.label,
      });
      expect(client.connections()).toHaveLength(1);
    } else {
      await expect(client.enroll({ code, offer })).rejects.toThrow("PREVIEW_ACCESS_DENIED");
      expect(client.connections()).toEqual([]);
    }
    expect(sent).toHaveLength(2);
    expect(sent[0]).toEqual({
      type: "lyre.identity.challenge",
      operation: context.operation,
      authorityDigest: context.authorityDigest,
      publicKey: identity.publicKey,
    });
    expect(sent[1]).toEqual({
      type: "lyre.preview.enroll",
      code,
      identity: { signature: expect.any(String) },
    });
    expect(
      relay.verifyClientIdentity(context, (sent[1].identity as { signature: string }).signature),
    ).toBe(true);
    expect(fixture.webOpen).toHaveBeenCalledOnce();
    expect(fixture.webOpen).toHaveBeenCalledWith(offer);
    expect(raw.send).toHaveBeenCalledTimes(2);
    expect(raw.close).toHaveBeenCalledOnce();
    expect(messages.size).toBe(0);
    expect(closes.size).toBe(0);
  },
);
