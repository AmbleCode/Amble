import { expect, test, vi } from "vitest";
import { createNativeSimulatorViewerOwner } from "./simulator-native-owner";
import type { NativeSimulatorChannel } from "./simulator-channel";

const id = "00000000-0000-4000-8000-000000000001";
const secondId = "00000000-0000-4000-8000-000000000002";

test("an explicitly advertised native policy denial never retries a legacy shape", async () => {
  const connect = vi.fn().mockRejectedValue(new Error("PREVIEW_ACCESS_DENIED"));
  const owner = createNativeSimulatorViewerOwner({
    connections: async () => [{ ...record, previewIdleSettings: true }],
    connect,
    background: () => () => {},
  });
  await expect(
    owner.bridge.simulatorOpen({ viewerId: id, connectionId: "saved" }),
  ).rejects.toThrow();
  expect(connect).toHaveBeenCalledOnce();
  expect(connect).toHaveBeenCalledWith(
    expect.objectContaining({ includeIdleSettings: true, frameFlow: "v4" }),
  );
  owner.close();
});
const record = {
  connectionId: "saved",
  credential: "secret",
  offer: {
    serverId: "host",
    daemonPublicKeyB64: "key",
    relayEndpoint: "test.invalid",
    relayUseTls: true,
  },
  nativePreview: {
    target: { workspaceId: "w", scriptName: "app" },
    scope: { projectId: "p", targetId: "t", grant: "view" as const },
  },
};
function fixture(
  supportsFrameV3?: (serverId: string) => boolean,
  supportsIdleV4?: (serverId: string) => boolean | undefined,
) {
  const close = vi.fn();
  const input = vi.fn(async () => {});
  const capture = vi.fn(async () => new Uint8Array([1]));
  const channel = {
    close,
    input,
    capture,
    binding: {
      projectId: "p",
      workspaceId: "w",
      targetId: "t",
      deviceId: "d",
      sessionId: "s",
      grantId: "g",
      generation: 1,
      grant: "view" as const,
    },
    viewport: { width: 1080, height: 1920 },
  } satisfies NativeSimulatorChannel;
  const connect = vi.fn(async () => channel);
  const connections = vi.fn(async () => [record]);
  let background!: () => void;
  const unwatch = vi.fn();
  const owner = createNativeSimulatorViewerOwner({
    connections,
    ...(supportsFrameV3 ? { supportsFrameV3 } : {}),
    ...(supportsIdleV4 ? { supportsIdleV4 } : {}),
    connect,
    background: (callback) => {
      background = callback;
      return unwatch;
    },
  });
  return { ...owner, channel, connect, connections, unwatch, background: () => background() };
}
test("Forget closes only the exact saved native grant and preserves sibling or replacement credentials", async () => {
  const f = fixture();
  await f.bridge.simulatorOpen({ viewerId: id, connectionId: "saved" });
  f.forgetConnection({ ...record, connectionId: "sibling" });
  f.forgetConnection({ ...record, credential: "replacement" });
  f.forgetConnection({ ...record, offer: { ...record.offer, serverId: "other" } });
  expect(f.channel.close).not.toHaveBeenCalled();
  f.forgetConnection(record);
  expect(f.channel.close).toHaveBeenCalledTimes(1);
  await expect(
    f.bridge.simulatorInput({ viewerId: id, input: { kind: "text", text: "Retained scope" } }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
});
test("saved native authority alone reaches the channel; no credential crosses public open result", async () => {
  const f = fixture();
  const result = await f.bridge.simulatorOpen({ viewerId: id, connectionId: "saved" });
  expect(result).toEqual({ binding: f.channel.binding, viewport: f.channel.viewport });
  expect(JSON.stringify(result)).not.toContain("secret");
  expect(f.connect).toHaveBeenCalledWith(
    expect.objectContaining({
      expectedProjectId: "p",
      targetId: "t",
      grant: "view",
      credential: "secret",
      browserDeviceId: "saved",
    }),
  );
  await expect(
    f.bridge.simulatorCapture({ viewerId: secondId, width: 1080, height: 1920 }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  f.background();
  expect(f.channel.close).toHaveBeenCalledTimes(1);
  expect(f.unwatch).toHaveBeenCalledTimes(1);
  await expect(
    f.bridge.simulatorCapture({ viewerId: id, width: 1080, height: 1920 }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
});
test("requests v3 frame flow only when the host advertises the feature", async () => {
  const advertised = fixture(
    () => true,
    () => false,
  );
  await advertised.bridge.simulatorOpen({ viewerId: id, connectionId: "saved" });
  expect(advertised.connect).toHaveBeenCalledWith(expect.objectContaining({ frameFlow: "v3" }));

  const absent = fixture(
    () => false,
    () => false,
  );
  await absent.bridge.simulatorOpen({ viewerId: id, connectionId: "saved" });
  expect(absent.connect).toHaveBeenCalledWith(expect.objectContaining({ frameFlow: "v2" }));
});

test("an app-only pairing without server_info tries v4 then retains an old host's v2 flow", async () => {
  const f = fixture();
  f.connect.mockRejectedValueOnce(new Error("PREVIEW_ACCESS_DENIED"));
  await f.bridge.simulatorOpen({ viewerId: id, connectionId: "saved" });
  expect(f.connect).toHaveBeenCalledTimes(2);
  expect(f.connect).toHaveBeenNthCalledWith(1, expect.objectContaining({ frameFlow: "v4" }));
  expect(f.connect).toHaveBeenNthCalledWith(2, expect.objectContaining({ frameFlow: "v2" }));
});

test("ordinary saved web connections never open a native channel", async () => {
  const f = fixture();
  f.connections.mockResolvedValue([
    { ...record, nativePreview: undefined } as unknown as typeof record,
  ]);
  await expect(f.bridge.simulatorOpen({ viewerId: id, connectionId: "saved" })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  expect(f.connect).not.toHaveBeenCalled();
});

test("developer native viewing resolves credentials in the platform owner and binds the requested host", async () => {
  const f = fixture();
  const remoteConnection = vi.fn(async () => ({ offer: record.offer, credential: "owner-secret" }));
  const owner = createNativeSimulatorViewerOwner({
    connections: async () => [],
    remoteConnection,
    connect: f.connect,
    background: () => () => {},
  });
  const result = await owner.bridge.simulatorOpen({
    viewerId: id,
    serverId: "host",
    target: record.nativePreview,
  });
  expect(JSON.stringify(result)).not.toContain("owner-secret");
  expect(f.connect).toHaveBeenCalledWith(
    expect.objectContaining({ remote: true, credential: "owner-secret", expectedProjectId: "p" }),
  );
  expect(f.connect).toHaveBeenCalledWith(
    expect.not.objectContaining({ browserDeviceId: expect.anything() }),
  );
  owner.close();
  await expect(
    owner.bridge.simulatorOpen({
      viewerId: secondId,
      serverId: "other-host",
      target: record.nativePreview,
    }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(f.connect).toHaveBeenCalledTimes(1);
});
test("closing during storage resolution prevents a late channel from starting", async () => {
  const f = fixture();
  let resolve!: (value: (typeof record)[]) => void;
  f.connections.mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const pending = f.bridge.simulatorOpen({ viewerId: id, connectionId: "saved" });
  await f.bridge.simulatorClose({ viewerId: id });
  resolve([record]);
  await expect(pending).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(f.connect).not.toHaveBeenCalled();
});
test("replacement owns the viewer and late previous completion is closed", async () => {
  const f = fixture();
  let resolve!: (value: typeof f.channel) => void;
  f.connect.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const first = f.bridge.simulatorOpen({ viewerId: id, connectionId: "saved" });
  await vi.waitFor(() => expect(f.connect).toHaveBeenCalledTimes(1));
  await f.bridge.simulatorOpen({ viewerId: secondId, connectionId: "saved" });
  const old = { ...f.channel, close: vi.fn() };
  resolve(old);
  await expect(first).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(old.close).toHaveBeenCalledTimes(1);
  expect(f.channel.close).not.toHaveBeenCalled();
  f.close("host");
  expect(f.channel.close).toHaveBeenCalledTimes(1);
});

test("browser stream accessor remains exact-viewer scoped and video is disabled by default", async () => {
  const f = fixture();
  const stream = {} as MediaStream;
  Object.assign(f.channel, { videoStream: stream });
  await f.bridge.simulatorOpen({ viewerId: id, connectionId: "saved" });
  expect(f.connect).toHaveBeenCalledWith(expect.objectContaining({ enableVideo: false }));
  expect(f.bridge.simulatorVideoStream!({ viewerId: id })).toBe(stream);
  expect(() => f.bridge.simulatorVideoStream!({ viewerId: secondId })).toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  f.close();
  expect(() => f.bridge.simulatorVideoStream!({ viewerId: id })).toThrow("PREVIEW_ACCESS_DENIED");
});

test("native media notifications cannot cross a stopped viewer", async () => {
  const f = fixture();
  let notify!: (stream: MediaStream | null) => void;
  Object.assign(f.channel, {
    onVideoStream: (listener: typeof notify) => {
      notify = listener;
      return () => {};
    },
  });
  await f.bridge.simulatorOpen({ viewerId: id, connectionId: "saved" });
  const listener = vi.fn();
  f.bridge.simulatorOnVideoStream!({ viewerId: id }, listener);
  notify({} as MediaStream);
  expect(listener).toHaveBeenCalledOnce();
  f.close();
  notify({} as MediaStream);
  expect(listener).toHaveBeenCalledOnce();
  expect(() => f.bridge.simulatorOnVideoStream!({ viewerId: id }, listener)).toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
});

test("live video and the route reach the viewer, and nothing arrives after it closes", async () => {
  const stop = vi.fn();
  let listener!: Parameters<NonNullable<NativeSimulatorChannel["stream"]>["start"]>[0];
  const f = fixture();
  f.connect.mockImplementation(async () => ({
    ...f.channel,
    route: "overlay" as const,
    probeRoute: async () => true,
    stream: {
      start: (value: typeof listener) => {
        listener = value;
        return { stop };
      },
    },
  }));
  const opened = await f.bridge.simulatorOpen({ viewerId: id, connectionId: "saved" });
  expect(opened).toMatchObject({ video: true, route: "overlay" });
  expect(f.connect).toHaveBeenCalledWith(expect.objectContaining({ liveVideo: true }));
  await expect(f.bridge.simulatorProbeRoute!({ viewerId: id })).resolves.toBe(true);
  const units = vi.fn();
  const ended = vi.fn();
  const end = f.bridge.simulatorStream!({ viewerId: id }, { units, ended });
  await listener.units([]);
  expect(units).toHaveBeenCalledOnce();
  end();
  expect(stop).toHaveBeenCalledOnce();
  await f.bridge.simulatorClose({ viewerId: id });
  await listener.units([]);
  listener.ended("ended");
  expect(units).toHaveBeenCalledOnce();
  expect(ended).not.toHaveBeenCalled();
  expect(() => f.bridge.simulatorStream!({ viewerId: id }, { units, ended })).toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
});

test("a paid plan refusal keeps its code; every other open failure stays undisclosed", async () => {
  for (const [thrown, shown] of [
    ["PREVIEW_PAID_REQUIRED", "PREVIEW_PAID_REQUIRED"],
    ["private host detail", "PREVIEW_ACCESS_DENIED"],
  ] as const) {
    const owner = createNativeSimulatorViewerOwner({
      connections: async () => [record],
      connect: vi.fn().mockRejectedValue(new Error(thrown)),
      background: () => () => {},
    });
    await expect(
      owner.bridge.simulatorOpen({ viewerId: id, connectionId: "saved" }),
    ).rejects.toThrow(shown);
    owner.close();
  }
});
