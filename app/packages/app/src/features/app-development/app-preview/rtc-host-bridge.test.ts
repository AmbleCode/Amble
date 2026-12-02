import { expect, test, vi } from "vitest";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type {
  PreviewRtcEngineDaemonMessage,
  PreviewRtcEngineHostMessage,
} from "@getpaseo/protocol/preview-rtc";
import type {
  RenderedPreviewEngineDaemonMessage,
  RenderedPreviewEngineHostMessage,
} from "@getpaseo/protocol/rendered-preview";
import type {
  NativeVideoEngineDaemonMessage,
  NativeVideoEngineHostMessage,
} from "@getpaseo/protocol/native-preview-video";
import {
  startPreviewRtcHostBridge,
  type DesktopPreviewRtcBridge,
  type PreviewRtcDaemonClient,
} from "./rtc-host-bridge";

function fixture() {
  const daemonListeners = new Set<(message: SessionOutboundMessage) => void>();
  const hostListeners = new Set<(message: unknown) => void>();
  const sent: (
    | PreviewRtcEngineHostMessage
    | RenderedPreviewEngineHostMessage
    | NativeVideoEngineHostMessage
  )[] = [];
  const forwarded: (
    | PreviewRtcEngineDaemonMessage
    | RenderedPreviewEngineDaemonMessage
    | NativeVideoEngineDaemonMessage
  )[] = [];
  const client: PreviewRtcDaemonClient = {
    isConnected: true,
    sendPreviewRtcEngineMessage: (message) => {
      sent.push(message);
      if (message.type === "preview.rtc.engine.register.request") {
        for (const listener of daemonListeners)
          listener({
            type: "preview.rtc.engine.register.response",
            payload: { requestId: message.requestId, registered: true },
          });
      }
    },
    subscribeRawMessages: (handler) => {
      daemonListeners.add(handler);
      return () => {
        daemonListeners.delete(handler);
      };
    },
  };
  const stop = vi.fn(async () => {});
  const host: DesktopPreviewRtcBridge = {
    start: vi.fn(async () => ({})),
    forward: vi.fn(async (message) => {
      forwarded.push(message);
    }),
    stop,
    onMessage: (handler) => {
      hostListeners.add(handler);
      return () => {
        hostListeners.delete(handler);
      };
    },
  };
  return {
    client,
    host,
    sent,
    forwarded,
    stop,
    daemon: (message: SessionOutboundMessage) => {
      for (const listener of daemonListeners) listener(message);
    },
    engine: (message: unknown) => {
      for (const listener of hostListeners) listener(message);
    },
    listeners: () => daemonListeners.size + hostListeners.size,
  };
}
test.each([
  [true, true, true],
  [false, true, false],
  [true, false, false],
] as const)(
  "auth engine registration requires host and Electron support (%s/%s)",
  async (hostCap, engineCap, expected) => {
    const f = fixture();
    f.client.getLastServerInfoMessage = () => ({ features: { previewAuthentication: hostCap } });
    f.host.status = async () => ({
      active: true,
      ...(engineCap ? { previewAuthentication: true as const } : {}),
    });
    const bridge = await startPreviewRtcHostBridge({
      serverId: "host",
      client: f.client,
      host: f.host,
    });
    expect(f.sent[0]).toMatchObject({ type: "preview.rtc.engine.register.request" });
    expect("previewAuthentication" in f.sent[0]!).toBe(expected);
    await bridge.stop();
  },
);

test.each([
  [true, true, true],
  [false, true, false],
  [true, false, false],
] as const)(
  "IDE engine registration requires host and Electron support (%s/%s)",
  async (hostCap, engineCap, expected) => {
    const f = fixture();
    f.client.getLastServerInfoMessage = () => ({ features: { previewRenderedIde: hostCap } });
    f.host.status = async () => ({
      active: true,
      ...(engineCap ? { ideEngine: true as const } : {}),
    });
    const bridge = await startPreviewRtcHostBridge({
      serverId: "host",
      client: f.client,
      host: f.host,
    });
    expect(f.sent[0]).toMatchObject({ type: "preview.rtc.engine.register.request" });
    expect("ideEngine" in f.sent[0]!).toBe(expected);
    await bridge.stop();
  },
);

test("local renderer forwards only RTC engine grammar and releases both owners", async () => {
  const f = fixture();
  const bridge = await startPreviewRtcHostBridge({
    serverId: "host",
    client: f.client,
    host: f.host,
  });
  const sessionId = "a".repeat(32);
  f.daemon({ type: "preview.rtc.engine.stop", payload: { sessionId } });
  f.daemon({
    type: "preview.rtc.signal",
    payload: { sessionId, signal: { kind: "offer", sdp: "v=0\r\n" } },
  });
  f.engine({ type: "preview.rtc.engine.ended", payload: { sessionId } });
  f.engine({ type: "stream.engine.ended", payload: { sessionId } });
  await vi.waitFor(() =>
    expect(f.forwarded).toEqual([{ type: "preview.rtc.engine.stop", payload: { sessionId } }]),
  );
  expect(f.sent).toContainEqual({ type: "preview.rtc.engine.ended", payload: { sessionId } });
  expect(f.sent).toHaveLength(2);
  await bridge.stop();
  expect(f.stop).toHaveBeenCalledOnce();
  expect(f.listeners()).toBe(0);
  expect(f.sent.at(-1)).toEqual({
    type: "preview.rtc.engine.unregister.request",
    requestId: (f.sent[0] as { requestId: string }).requestId,
  });
});

test("render command rejected by Electron fails the pending daemon request promptly", async () => {
  const f = fixture();
  f.host.forward = vi.fn(async () => ({ ok: false }));
  const bridge = await startPreviewRtcHostBridge({
    serverId: "host",
    client: f.client,
    host: f.host,
  });
  const renderId = "a".repeat(32);
  f.daemon({
    type: "preview.render.engine.open.request",
    requestId: "render-open",
    renderId,
    port: 4321,
    width: 800,
    height: 600,
  });
  await vi.waitFor(() =>
    expect(f.sent).toContainEqual({
      type: "preview.render.engine.result",
      payload: { requestId: "render-open", renderId, ok: false },
    }),
  );
  await bridge.stop();
});

test("RTC engine open emits bounded stage diagnostics without forwarding secrets to logs", async () => {
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  try {
    const f = fixture();
    f.host.forward = vi.fn(async () => ({ ok: true }));
    const bridge = await startPreviewRtcHostBridge({
      serverId: "host",
      client: f.client,
      host: f.host,
    });
    const secret = "s".repeat(43);
    f.daemon({
      type: "preview.rtc.engine.open.request",
      requestId: "a".repeat(32),
      sessionId: "a".repeat(32),
      bindingSecret: secret,
      target: { workspaceId: "workspace", scriptName: "web" },
      hostIdentity: { serverId: "host", daemonPublicKeyB64: "key" },
    });
    await vi.waitFor(() =>
      expect(info).toHaveBeenCalledWith("[PreviewRtc] engine open forwarded to Electron", {
        accepted: true,
      }),
    );
    expect(info).toHaveBeenCalledWith("[PreviewRtc] engine open received by renderer");
    expect(JSON.stringify(info.mock.calls)).not.toContain(secret);
    await bridge.stop();
  } finally {
    info.mockRestore();
  }
});

test("disconnected renderer cannot start a preview RTC host", async () => {
  const f = fixture();
  await expect(
    startPreviewRtcHostBridge({
      serverId: "host",
      client: { ...f.client, isConnected: false },
      host: f.host,
    }),
  ).rejects.toThrow("PREVIEW_RTC_LOCAL_OWNER_REQUIRED");
  expect(f.host.start).not.toHaveBeenCalled();
});

test("lost Electron owner notifies the reporter to register again", async () => {
  vi.useFakeTimers();
  try {
    const f = fixture();
    const onStopped = vi.fn();
    f.host.status = vi.fn(async () => ({ active: false }));
    const bridge = await startPreviewRtcHostBridge({
      serverId: "host",
      client: f.client,
      host: f.host,
      livenessIntervalMs: 5,
      onStopped,
    });
    await vi.advanceTimersByTimeAsync(5);
    expect(f.stop).toHaveBeenCalledOnce();
    expect(onStopped).toHaveBeenCalledOnce();
    await bridge.stop();
    expect(onStopped).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

test("forwards only admitted native engine grammar and its bounded reply", async () => {
  const f = fixture();
  const bridge = await startPreviewRtcHostBridge({
    serverId: "host-local",
    client: f.client,
    host: f.host,
  });
  const bind = {
    type: "preview.native.engine.bind.request" as const,
    requestId: "bind",
    sourceId: "s".repeat(32),
    sessionId: "n".repeat(32),
    width: 1080,
    height: 1920,
  };
  f.daemon(bind);
  await vi.waitFor(() => expect(f.forwarded).toContainEqual(bind));
  const response = {
    type: "preview.native.engine.response",
    payload: { requestId: "bind", sourceId: bind.sourceId, ok: true },
  };
  f.engine(response);
  expect(f.sent).toContainEqual(response);
  f.daemon({ ...bind, sourceId: "unbounded-invalid" } as never);
  expect(f.forwarded).toHaveLength(1);
  await bridge.stop();
});
