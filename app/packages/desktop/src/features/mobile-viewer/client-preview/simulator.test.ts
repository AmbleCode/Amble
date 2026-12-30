import { expect, test, vi } from "vitest";
import { createSimulatorBridge } from "./simulator.js";

const viewerA = "00000000-0000-4000-8000-000000000001";
const viewerB = "00000000-0000-4000-8000-000000000002";

test("advertised policy denial cannot retry an older native shape", async () => {
  const createChannel = vi.fn(async () => {
    throw new Error("PREVIEW_ACCESS_DENIED");
  });
  const bridge = createSimulatorBridge({
    connections: () => [{ ...connection, previewIdleSettings: true }] as never,
    createChannel,
  });
  await expect(bridge.open(1, { viewerId: viewerA, connectionId: "paired-1" })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  expect(createChannel).toHaveBeenCalledOnce();
  expect(createChannel).toHaveBeenCalledWith(
    expect.objectContaining({ includeIdleSettings: true, frameFlow: "v4" }),
  );
});

test("read-only policy is sender-bound and discards a result after owner retirement", async () => {
  let current = true;
  const policy = { localMinutes: 0, relayMinutes: 30 } as const;
  let finish!: (value: { idleSettings: typeof policy }) => void;
  const idleStatus = vi.fn(
    () =>
      new Promise<{ idleSettings: typeof policy }>((resolve) => {
        finish = resolve;
      }),
  );
  const channel = { ...makeChannel(), idleSettings: policy, idleStatus };
  const bridge = createSimulatorBridge({
    connections: () => [],
    createChannel: vi.fn(async () => channel as never),
    localConnection: async () => ({
      credential: "local-owner",
      offer: connection.offer as never,
      isCurrent: () => current,
      openChannel: vi.fn(),
    }),
  });
  await bridge.open(1, {
    viewerId: viewerA,
    serverId: "server",
    target: connection.nativePreview,
    includeIdleSettings: true,
  });
  await expect(bridge.idleStatus(2, { viewerId: viewerA })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  expect(idleStatus).not.toHaveBeenCalled();
  const pending = bridge.idleStatus(1, { viewerId: viewerA });
  current = false;
  finish({ idleSettings: policy });
  await expect(pending).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(channel.close).toHaveBeenCalledOnce();
  expect(channel.input).not.toHaveBeenCalled();
});
const connection = {
  connectionId: "paired-1",
  credential: "credential",
  offer: {
    serverId: "server",
    daemonPublicKeyB64: "key",
    relay: { endpoint: "https://relay.test", useTls: true },
  },
  nativePreview: {
    target: { workspaceId: "workspace", scriptName: "preview" },
    scope: { projectId: "project", targetId: "target", grant: "control" },
  },
};
const makeChannel = () => ({
  binding: {
    projectId: "project",
    workspaceId: "workspace",
    targetId: "target",
    deviceId: "device",
    sessionId: "session",
    grantId: "grant",
    generation: 1,
    grant: "control",
  },
  viewport: { width: 1280, height: 800 },
  capture: vi.fn(async () => new Uint8Array([1, 2])),
  input: vi.fn(async () => undefined),
  close: vi.fn(),
});
const setup = () => {
  const created = [] as ReturnType<typeof makeChannel>[];
  const createChannel = vi.fn(async () => {
    const channel = makeChannel();
    created.push(channel);
    return channel as never;
  });
  const bridge = createSimulatorBridge({ connections: () => [connection] as never, createChannel });
  return { bridge, created, createChannel };
};

test("rejects an unauthorized sender before request parsing", async () => {
  const bridge = createSimulatorBridge({
    connections: () => [],
    isSenderAuthorized: () => false,
  });
  const raw = new Proxy(
    {},
    {
      get() {
        throw new Error("request parsed");
      },
    },
  );
  await expect(bridge.open(1, raw)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
});

test("the selected local owner target uses only its pinned IPC channel without remote credentials", async () => {
  const remoteConnection = vi.fn();
  const openChannel = vi.fn();
  const createChannel = vi.fn(async () => makeChannel() as never);
  let current = true;
  const bridge = createSimulatorBridge({
    connections: () => [],
    remoteConnection,
    createChannel,
    localConnection: async () => ({
      credential: "local-owner",
      offer: connection.offer as never,
      isCurrent: () => current,
      openChannel,
    }),
  });
  await bridge.open(1, { viewerId: viewerA, serverId: "server", target: connection.nativePreview });
  expect(remoteConnection).not.toHaveBeenCalled();
  expect(createChannel.mock.calls[0]?.[0]).toMatchObject({
    credential: "local-owner",
    targetId: "target",
    expectedProjectId: "project",
  });
  expect(createChannel.mock.calls[0]?.[0]).not.toHaveProperty("remote");
  // Live video is verified for a viewer on another computer only; the local one keeps screenshots.
  expect(createChannel.mock.calls[0]?.[0]).toMatchObject({ liveVideo: false });
  current = false;
  await expect(bridge.capture(1, { viewerId: viewerA, width: 750, height: 1334 })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
});

test("opens only shared native connections and captures/input routes to the owner", async () => {
  const { bridge, created } = setup();
  await expect(bridge.open(1, { viewerId: viewerA, connectionId: "missing" })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  await expect(
    bridge.open(1, { viewerId: viewerA, connectionId: "paired-1" }),
  ).resolves.toMatchObject({ viewport: { width: 1280 } });
  await bridge.capture(1, { viewerId: viewerA, width: 100, height: 100 });
  await bridge.input(1, { viewerId: viewerA, input: { kind: "orientation", value: "portrait" } });
  expect(created[0]!.capture).toHaveBeenCalledWith({ width: 100, height: 100 });
  expect(created[0]!.input).toHaveBeenCalled();
  await expect(bridge.capture(2, { viewerId: viewerA, width: 100, height: 100 })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
});

test("retries v2 after an old host rejects v4 without changing the saved grant", async () => {
  const { bridge, createChannel } = setup();
  createChannel.mockRejectedValueOnce(new Error("PREVIEW_ACCESS_DENIED"));
  await bridge.open(1, { viewerId: viewerA, connectionId: "paired-1" });
  expect(createChannel).toHaveBeenCalledTimes(2);
  expect(createChannel).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({ frameFlow: "v4", grant: "control", liveVideo: true }),
  );
  expect(createChannel).toHaveBeenNthCalledWith(
    2,
    expect.objectContaining({ frameFlow: "v2", grant: "control" }),
  );
});

test("Keep running uses only the owning sender's current native lease", async () => {
  const channel = {
    ...makeChannel(),
    idleDeadlineAt: 500_000,
    keepRunning: vi.fn(async () => 800_000),
  };
  const bridge = createSimulatorBridge({
    connections: () => [connection] as never,
    createChannel: vi.fn(async () => channel as never),
  });
  await bridge.open(1, { viewerId: viewerA, connectionId: "paired-1" });
  await expect(bridge.keepRunning(2, { viewerId: viewerA })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  expect(await bridge.keepRunning(1, { viewerId: viewerA })).toEqual({ idleDeadlineAt: 800_000 });
  expect(channel.keepRunning).toHaveBeenCalledOnce();
  expect(channel.input).not.toHaveBeenCalled();
  bridge.close(1, viewerA);
  await expect(bridge.keepRunning(1, { viewerId: viewerA })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
});

test("replaces the sender's previous viewer and closes it", async () => {
  const { bridge, created } = setup();
  await bridge.open(1, { viewerId: viewerA, connectionId: "paired-1" });
  await bridge.open(1, { viewerId: viewerB, connectionId: "paired-1" });
  expect(created[0]!.close).toHaveBeenCalledTimes(1);
  expect(() => bridge.close(1, viewerA)).not.toThrow();
  bridge.close(1, viewerB);
  expect(created[1]!.close).toHaveBeenCalledTimes(1);
});

test("denies malformed input, cross-sender close, and bad capture bounds", async () => {
  const { bridge } = setup();
  await bridge.open(1, { viewerId: viewerA, connectionId: "paired-1" });
  await expect(
    bridge.input(1, { viewerId: viewerA, input: { kind: "shell", command: "rm" } }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  await expect(bridge.capture(1, { viewerId: viewerA, width: 0, height: 1 })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  expect(() => bridge.close(2, viewerA)).toThrow("PREVIEW_ACCESS_DENIED");
});

test("cancels a pending open when closed by viewer", async () => {
  let rejectOpen!: (error: Error) => void;
  const createChannel = vi.fn(
    () =>
      new Promise<never>((_, reject) => {
        rejectOpen = reject;
      }),
  );
  const bridge = createSimulatorBridge({
    connections: () => [connection] as never,
    createChannel: createChannel as never,
  });
  const pending = bridge.open(1, { viewerId: viewerA, connectionId: "paired-1" });
  await Promise.resolve();
  bridge.close(1, viewerA);
  rejectOpen(new Error("closed"));
  await expect(pending).rejects.toThrow("PREVIEW_ACCESS_DENIED");
});

test("keeps parallel opens owned independently and rejects viewer collisions", async () => {
  const { bridge, created } = setup();
  const first = bridge.open(1, { viewerId: viewerA, connectionId: "paired-1" });
  const second = bridge.open(2, { viewerId: viewerB, connectionId: "paired-1" });
  await expect(Promise.all([first, second])).resolves.toHaveLength(2);
  await expect(bridge.open(3, { viewerId: viewerA, connectionId: "paired-1" })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  expect(created[0]!.close).not.toHaveBeenCalled();
  expect(created[1]!.close).not.toHaveBeenCalled();
});

test("reserves a viewer id while remote credentials resolve", async () => {
  let resolveRemote!: (value: {
    credential: string;
    offer: typeof connection.offer;
    isCurrent(): boolean;
  }) => void;
  const remote = new Promise<{
    credential: string;
    offer: typeof connection.offer;
    isCurrent(): boolean;
  }>((resolve) => {
    resolveRemote = resolve;
  });
  const { created, createChannel } = setup();
  const bridge = createSimulatorBridge({
    connections: () => [],
    createChannel,
    remoteConnection: async () => remote,
  });
  const target = {
    serverId: "server",
    viewerId: viewerA,
    target: {
      target: connection.nativePreview.target,
      scope: connection.nativePreview.scope,
    },
  };
  const first = bridge.open(1, target);
  await Promise.resolve();
  await expect(bridge.open(2, target)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  resolveRemote({
    credential: connection.credential,
    offer: connection.offer,
    isCurrent: () => true,
  });
  await expect(first).resolves.toMatchObject({ viewport: { width: 1280 } });
  expect(createChannel).toHaveBeenCalledOnce();
  expect(created[0]!.close).not.toHaveBeenCalled();
});

test("disposes a reserved viewer when closed before remote resolution", async () => {
  let resolveRemote!: (value: {
    credential: string;
    offer: typeof connection.offer;
    isCurrent(): boolean;
  }) => void;
  const remote = new Promise<{
    credential: string;
    offer: typeof connection.offer;
    isCurrent(): boolean;
  }>((resolve) => {
    resolveRemote = resolve;
  });
  const { createChannel } = setup();
  const bridge = createSimulatorBridge({
    connections: () => [],
    createChannel,
    remoteConnection: async () => remote,
  });
  const first = bridge.open(1, {
    serverId: "server",
    viewerId: viewerA,
    target: { target: connection.nativePreview.target, scope: connection.nativePreview.scope },
  });
  await Promise.resolve();
  bridge.closeSender(1);
  resolveRemote({
    credential: connection.credential,
    offer: connection.offer,
    isCurrent: () => true,
  });
  await expect(first).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(createChannel).not.toHaveBeenCalled();
  expect(() => bridge.close(1, viewerA)).not.toThrow();
});

test("a newer open from the same sender supersedes an unresolved open", async () => {
  let resolveFirst!: (value: {
    credential: string;
    offer: typeof connection.offer;
    isCurrent(): boolean;
  }) => void;
  let resolveSecond!: (value: {
    credential: string;
    offer: typeof connection.offer;
    isCurrent(): boolean;
  }) => void;
  const firstRemote = new Promise<{
    credential: string;
    offer: typeof connection.offer;
    isCurrent(): boolean;
  }>((resolve) => (resolveFirst = resolve));
  const secondRemote = new Promise<{
    credential: string;
    offer: typeof connection.offer;
    isCurrent(): boolean;
  }>((resolve) => (resolveSecond = resolve));
  const { createChannel } = setup();
  const bridge = createSimulatorBridge({
    connections: () => [],
    createChannel,
    remoteConnection: vi
      .fn()
      .mockResolvedValueOnce(firstRemote)
      .mockResolvedValueOnce(secondRemote),
  });
  const target = (viewerId: string) => ({
    serverId: "server",
    viewerId,
    target: { target: connection.nativePreview.target, scope: connection.nativePreview.scope },
  });
  const first = bridge.open(1, target(viewerA));
  await Promise.resolve();
  const second = bridge.open(1, target(viewerB));
  await Promise.resolve();
  resolveFirst({
    credential: connection.credential,
    offer: connection.offer,
    isCurrent: () => true,
  });
  await expect(first).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  resolveSecond({
    credential: connection.credential,
    offer: connection.offer,
    isCurrent: () => true,
  });
  await expect(second).resolves.toMatchObject({ viewport: { width: 1280 } });
  expect(createChannel).toHaveBeenCalledOnce();
});

test("rejects capture when revocation happens while capture is pending", async () => {
  let finish!: (value: Uint8Array) => void;
  const channel = makeChannel();
  channel.capture = vi.fn(() => new Promise<Uint8Array>((resolve) => (finish = resolve)));
  const bridge = createSimulatorBridge({
    connections: () => [connection] as never,
    createChannel: vi.fn(async () => channel as never),
  });
  await bridge.open(1, { viewerId: viewerA, connectionId: "paired-1" });
  const pending = bridge.capture(1, { viewerId: viewerA, width: 100, height: 100 });
  bridge.close(1, viewerA);
  finish(new Uint8Array([9]));
  await expect(pending).rejects.toThrow("PREVIEW_ACCESS_DENIED");
});

test("rechecks sender authority after asynchronous capture and input", async () => {
  let authorized = true;
  let finishCapture!: (value: Uint8Array) => void;
  const channel = makeChannel();
  channel.capture = vi.fn(() => new Promise<Uint8Array>((resolve) => (finishCapture = resolve)));
  const bridge = createSimulatorBridge({
    connections: () => [connection] as never,
    createChannel: vi.fn(async () => channel as never),
    isSenderAuthorized: () => authorized,
  });
  await bridge.open(1, { viewerId: viewerA, connectionId: "paired-1" });
  const pendingCapture = bridge.capture(1, { viewerId: viewerA, width: 100, height: 100 });
  authorized = false;
  finishCapture(new Uint8Array([9]));
  await expect(pendingCapture).rejects.toThrow("PREVIEW_ACCESS_DENIED");

  authorized = true;
  await bridge.open(1, { viewerId: viewerB, connectionId: "paired-1" });
  let finishInput!: () => void;
  channel.input = vi.fn(() => new Promise<void>((resolve) => (finishInput = resolve)));
  const pendingInput = bridge.input(1, {
    viewerId: viewerB,
    input: { kind: "orientation", value: "portrait" },
  });
  authorized = false;
  finishInput();
  await expect(pendingInput).rejects.toThrow("PREVIEW_ACCESS_DENIED");
});

test("cleans up an owner when channel creation fails synchronously", async () => {
  const createChannel = vi.fn(() => {
    throw new Error("transport failure");
  });
  const bridge = createSimulatorBridge({
    connections: () => [connection] as never,
    createChannel: createChannel as never,
  });
  await expect(bridge.open(1, { viewerId: viewerA, connectionId: "paired-1" })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  expect(() => bridge.close(1, viewerA)).not.toThrow();
});

test("opens a remote native target only through the current owner credential", async () => {
  const { bridge, createChannel } = setup();
  let current = true;
  const remoteConnection = vi.fn(async () => ({
    credential: "remote-credential",
    offer: connection.offer,
    isCurrent: () => current,
  }));
  const remoteBridge = createSimulatorBridge({
    connections: () => [],
    createChannel,
    remoteConnection,
  });
  await expect(
    remoteBridge.open(1, {
      viewerId: viewerA,
      serverId: "server",
      target: connection.nativePreview,
    }),
  ).resolves.toMatchObject({ viewport: { width: 1280 } });
  expect(remoteConnection).toHaveBeenCalledWith("server");
  expect(createChannel).toHaveBeenCalledWith(
    expect.objectContaining({
      credential: "remote-credential",
      remote: true,
      expectedProjectId: "project",
      targetId: "target",
    }),
  );
  current = false;
  await expect(
    remoteBridge.capture(1, { viewerId: viewerA, width: 100, height: 100 }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  await expect(bridge.open(1, { viewerId: viewerA, connectionId: "missing" })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
});
