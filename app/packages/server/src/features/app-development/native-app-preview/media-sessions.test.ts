import { describe, expect, test, vi } from "vitest";
import { NativeMediaSessions } from "./media-sessions.js";
import { PreviewRtcSessions } from "../../mobile-viewer/client-preview/rtc-sessions.js";
import type {
  NativePreviewLease,
  PreviewSocket,
} from "../../mobile-viewer/client-preview/index.js";
import type { NativePreviewBinding } from "@amble/protocol/native-preview";

const binding: NativePreviewBinding = {
  projectId: "project",
  workspaceId: "workspace",
  targetId: "android_target",
  deviceId: "device",
  sessionId: "native-session",
  grantId: "grant",
  generation: 1,
  grant: "view",
};
function fixture(relay = false) {
  let authorized = true;
  const controller = new AbortController();
  const originalClose = vi.fn();
  const lease = {
    ...binding,
    viewport: { width: 30, height: 60 },
    signal: controller.signal,
    assertAuthorized: vi.fn(() => {
      if (!authorized || controller.signal.aborted) throw new Error("PREVIEW_ACCESS_DENIED");
    }),
    close: originalClose,
  } satisfies NativePreviewLease;
  const socket = {
    send: vi.fn(async () => {}),
    close: vi.fn(),
    on: vi.fn(),
  } satisfies PreviewSocket;
  const captureClose = vi.fn();
  const captureLease = { ...lease, sessionId: "capture-session", close: captureClose };
  const rtc = {
    open: vi.fn(
      async (
        _input: Parameters<PreviewRtcSessions["open"]>[0],
      ): Promise<Awaited<ReturnType<PreviewRtcSessions["open"]>>> => ({
        status: "opened" as const,
        sessionId: "r".repeat(32),
      }),
    ),
    viewerSignal: vi.fn(async () => true),
    closeForViewer: vi.fn(() => true),
    mayBindNativeVideo: vi.fn(async () => true),
  };
  const adapter = {
    open: vi.fn(async () => captureLease),
    startEncodedVideo: vi.fn(
      async (
        _input: Parameters<
          NonNullable<import("./channel.js").NativePreviewVideoChannelAdapter["startEncodedVideo"]>
        >[0],
      ) => null as import("./channel.js").NativeEncodedVideoSource | null,
    ),
    captureFrame: vi.fn(async () => ({
      ...binding,
      sessionId: captureLease.sessionId,
      width: 30,
      height: 60,
      codec: "png" as const,
      sequence: 0,
      bytes: new Uint8Array([1]),
    })),
    message: vi.fn(),
  };
  const source = {
    frame: vi.fn(async () => {}),
    unit: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
  const engine = { open: vi.fn(async () => source) };
  let paid = true;
  const releaseClient = vi.fn();
  const reserveRelayClient = vi.fn(() => releaseClient);
  const getTurnServers = vi.fn(async () => [
    { urls: ["turns:relay.example"], username: "u", credential: "c" },
  ]);
  const service = new NativeMediaSessions({
    adapter,
    rtc,
    engine,
    enabled: () => true,
    ...(relay ? { relayAllowed: () => paid, reserveRelayClient, getTurnServers } : {}),
  });
  const owner = {
    accountingPrincipalId: "device",
    principalId: "local:device",
    socket,
    lease,
    authorized: () => authorized,
  };
  return {
    service,
    owner,
    getTurnServers,
    reserveRelayClient,
    releaseClient,
    unpaid: () => {
      paid = false;
    },
    rtc,
    adapter,
    engine,
    source,
    captureClose,
    originalClose,
    controller,
    revoke: () => {
      authorized = false;
    },
    open: () =>
      service.request(owner, {
        type: "amble.native.video.open",
        version: 1,
        requestId: "open",
        binding,
        ...(relay ? { transport: "relay" } : {}),
      }),
  };
}
describe("native media admission", () => {
  test.each([
    "projectId",
    "workspaceId",
    "targetId",
    "deviceId",
    "sessionId",
    "grantId",
    "generation",
    "grant",
  ] as const)("rejects altered %s before RTC or capture admission", async (key) => {
    const f = fixture();
    const changed = {
      ...binding,
      [key]: key === "generation" ? 2 : key === "grant" ? "control" : "other",
    };
    await expect(
      f.service.request(f.owner, {
        type: "amble.native.video.open",
        version: 1,
        requestId: "open",
        binding: changed,
      }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(f.rtc.open).not.toHaveBeenCalled();
    expect(f.adapter.open).not.toHaveBeenCalled();
    await f.service.closeAll();
  });
  test("removed access or relay entitlement denies before opening media", async () => {
    const f = fixture();
    f.revoke();
    await expect(f.open()).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(f.engine.open).not.toHaveBeenCalled();
    await f.service.closeAll();
  });
  test("opens a distinct native lease and video closure preserves original PNG/input lease", async () => {
    const f = fixture();
    const responses = await f.open();
    expect(JSON.parse(responses![0]!)).toMatchObject({ status: "opened" });
    expect(f.rtc.open).toHaveBeenCalledWith(
      expect.objectContaining({ nativeBinding: binding, ownerSource: f.owner.socket }),
    );
    expect(f.adapter.open).toHaveBeenCalledWith(
      expect.objectContaining({
        target: { workspaceId: binding.workspaceId, scriptName: `native-${binding.targetId}` },
        grant: "view",
      }),
    );
    await f.service.request(f.owner, {
      type: "amble.native.video.close",
      requestId: "close",
      binding,
      sessionId: "r".repeat(32),
    });
    expect(f.captureClose).toHaveBeenCalled();
    expect(f.source.close).toHaveBeenCalledOnce();
    expect(f.originalClose).not.toHaveBeenCalled();
    await f.service.closeAll();
  });
  test.each([
    { width: 1080, height: 2400 },
    { width: 1206, height: 2622 },
    { width: 2622, height: 1206 },
  ])("admits native viewport $width by $height before sender scaling", async (viewport) => {
    const tall = fixture();
    tall.owner.lease.viewport = viewport;
    expect(JSON.parse((await tall.open())![0]!)).toMatchObject({ status: "opened" });
    expect(tall.engine.open).toHaveBeenCalledWith(expect.objectContaining(viewport));
    await tall.service.closeAll();
  });
  test.each([
    { width: 2560, height: 2560 },
    { width: 7681, height: 1 },
    { width: 1, height: 4321 },
  ])("denies invalid native video viewport $width by $height before RTC", async (viewport) => {
    const excessive = fixture();
    excessive.owner.lease.viewport = viewport;
    expect(JSON.parse((await excessive.open())![0]!)).toMatchObject({ status: "denied" });
    expect(excessive.rtc.open).not.toHaveBeenCalled();
    await excessive.service.closeAll();
  });
  test("exact Android encoded source replaces only the media frame pump", async () => {
    const f = fixture();
    let deliver!: (
      unit: import("./android-video.js").AndroidVideoAccessUnit,
      signal: AbortSignal,
    ) => Promise<void>;
    let finish!: () => void;
    const stop = vi.fn();
    f.adapter.startEncodedVideo.mockImplementation(async (input) => {
      deliver = input.deliver;
      return {
        stop,
        done: new Promise<void>((resolve) => {
          finish = resolve;
        }),
      };
    });
    expect(JSON.parse((await f.open())![0]!)).toMatchObject({ status: "opened" });
    expect(f.adapter.captureFrame).not.toHaveBeenCalled();
    await deliver(
      {
        codec: "avc1.42e01e",
        format: "annex-b",
        width: 30,
        height: 60,
        bytes: new Uint8Array([0, 0, 0, 1, 0x65, 1]),
        keyframe: true,
        sequence: 0,
        timestampUs: 1000,
        timestampOrigin: "host-arrival",
        discontinuity: false,
        configurationGeneration: 1,
      },
      new AbortController().signal,
    );
    expect(f.source.unit).toHaveBeenCalledOnce();
    const closing = f.service.request(f.owner, {
      type: "amble.native.video.close",
      requestId: "close",
      binding,
      sessionId: "r".repeat(32),
    });
    await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce());
    finish();
    await closing;
    expect(f.captureClose).toHaveBeenCalled();
    expect(f.originalClose).not.toHaveBeenCalled();
    await f.service.closeAll();
  });
  test("foreign socket cannot drive an existing native RTC peer", async () => {
    const f = fixture();
    await f.open();
    await expect(
      f.service.request(
        { ...f.owner, socket: { ...f.owner.socket } },
        {
          type: "amble.native.video.close",
          requestId: "close",
          binding,
          sessionId: "r".repeat(32),
        },
      ),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    await f.service.closeAll();
  });
  test("lease cancellation closes capture, encoder and RTC promptly", async () => {
    const f = fixture();
    await f.open();
    f.controller.abort();
    await f.service.closeAll();
    expect(f.captureClose).toHaveBeenCalled();
    expect(f.source.close).toHaveBeenCalled();
    expect(f.rtc.closeForViewer).toHaveBeenCalled();
  });
  test("late encoder admission after revocation is disposed", async () => {
    const f = fixture();
    f.engine.open.mockImplementation(async () => {
      f.revoke();
      return f.source;
    });
    expect(JSON.parse((await f.open())![0]!)).toMatchObject({ status: "denied" });
    expect(f.source.close).toHaveBeenCalledOnce();
    await f.service.closeAll();
  });
});

test("native RTC binding cannot satisfy web/data admission or another native channel", async () => {
  const rtc = new PreviewRtcSessions({ serverId: "server", daemonPublicKeyB64: "key" });
  let secret = "";
  rtc.registerEngine({
    send(message) {
      if (message.type === "preview.rtc.engine.open.request") {
        secret = message.bindingSecret;
        rtc.engineOpened(message.sessionId, true);
      }
    },
  });
  const ownerSource = {};
  const target = { workspaceId: binding.workspaceId, scriptName: `native-${binding.targetId}` };
  const opened = await rtc.open({
    principalId: "device",
    ownerSource,
    target,
    nativeBinding: binding,
    authorized: async () => true,
    deliver: () => {},
    ended: () => {},
  });
  expect(opened.status).toBe("opened");
  if (opened.status !== "opened") throw new Error("not opened");
  expect(
    await rtc.mayBindVideo({ sessionId: opened.sessionId, principalId: "device", target }),
  ).toBe(false);
  expect(
    await rtc.bindChannel({ sessionId: opened.sessionId, secret, close: () => {} }),
  ).toBeNull();
  expect(
    await rtc.mayBindNativeVideo({
      sessionId: opened.sessionId,
      principalId: "device",
      ownerSource,
      binding,
    }),
  ).toBe(true);
  expect(
    await rtc.mayBindNativeVideo({
      sessionId: opened.sessionId,
      principalId: "device",
      ownerSource,
      binding: { ...binding, grantId: "other" },
    }),
  ).toBe(false);
  rtc.closeAll();
});

test("LAN native video uses no paid capacity or TURN", async () => {
  const f = fixture();
  await f.open();
  expect(f.rtc.open.mock.calls[0]?.[0]).not.toHaveProperty("transport");
  expect(f.reserveRelayClient).not.toHaveBeenCalled();
  expect(f.getTurnServers).not.toHaveBeenCalled();
  await f.service.closeAll();
});
test("unpaid native relay fails before capacity or credentials", async () => {
  const f = fixture(true);
  f.unpaid();
  expect(JSON.parse((await f.open())![0]!)).toMatchObject({
    status: "denied",
    code: "PREVIEW_ACCESS_DENIED",
  });
  expect(f.reserveRelayClient).not.toHaveBeenCalled();
  expect(f.rtc.open).not.toHaveBeenCalled();
  expect(f.getTurnServers).not.toHaveBeenCalled();
  await f.service.closeAll();
});
test("relay rejects LAN downgrade and releases canonical capacity once", async () => {
  const f = fixture(true);
  expect(JSON.parse((await f.open())![0]!)).toMatchObject({ status: "denied" });
  expect(f.reserveRelayClient).toHaveBeenCalledWith("device");
  expect(f.releaseClient).toHaveBeenCalledOnce();
  expect(f.engine.open).not.toHaveBeenCalled();
  expect(f.rtc.closeForViewer).toHaveBeenCalled();
  await f.service.closeAll();
  expect(f.releaseClient).toHaveBeenCalledOnce();
});
test("relay source revocation preserves original PNG lease", async () => {
  const f = fixture(true);
  const iceServers = await f.getTurnServers();
  f.rtc.open.mockImplementation(async () => ({
    status: "opened",
    sessionId: "r".repeat(32),
    transport: "relay",
    iceServers,
  }));
  expect(JSON.parse((await f.open())![0]!)).toMatchObject({
    status: "opened",
    transport: "relay",
    iceServers,
  });
  const options = f.rtc.open.mock.calls[0]![0]!;
  expect(options).toMatchObject({ transport: "relay", nativeBinding: binding });
  f.unpaid();
  expect(await options.authorized()).toBe(false);
  await vi.waitFor(() => expect(f.source.close).toHaveBeenCalledOnce());
  await f.service.closeAll();
  expect(f.source.close).toHaveBeenCalledOnce();
  expect(f.releaseClient).toHaveBeenCalledOnce();
  expect(f.originalClose).not.toHaveBeenCalled();
});
test.each(["missing", "revoked"])(
  "native relay %s credentials fails before trusted engine",
  async (mode) => {
    const f = fixture(true);
    const rtc = new PreviewRtcSessions({ serverId: "host", daemonPublicKeyB64: "key" });
    const send = vi.fn();
    rtc.registerEngine({ send });
    f.rtc.open.mockImplementation(async (options) =>
      rtc.open({
        ...options,
        getTurnServers: async () => {
          if (mode === "revoked") f.unpaid();
          return mode === "missing" ? [] : f.getTurnServers();
        },
      }),
    );
    expect(JSON.parse((await f.open())![0]!)).toMatchObject({ status: "denied" });
    expect(send).not.toHaveBeenCalled();
    expect(f.engine.open).not.toHaveBeenCalled();
    expect(f.releaseClient).toHaveBeenCalledOnce();
    await f.service.closeAll();
    rtc.closeAll();
  },
);

test.each([
  "projectId",
  "workspaceId",
  "targetId",
  "deviceId",
  "sessionId",
  "grantId",
  "generation",
  "grant",
] as const)("paid relay cannot alter native %s", async (key) => {
  const f = fixture(true);
  await expect(
    f.service.request(f.owner, {
      type: "amble.native.video.open",
      version: 1,
      requestId: "open",
      transport: "relay",
      binding: {
        ...binding,
        [key]: key === "generation" ? 2 : key === "grant" ? "control" : "other",
      },
    }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(f.reserveRelayClient).not.toHaveBeenCalled();
  expect(f.getTurnServers).not.toHaveBeenCalled();
  expect(f.rtc.open).not.toHaveBeenCalled();
  await f.service.closeAll();
});
