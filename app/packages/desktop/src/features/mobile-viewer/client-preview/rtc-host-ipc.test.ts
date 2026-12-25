import { runInNewContext } from "node:vm";
import { PreviewGuestAuthentication } from "../preview-authentication/guest.js";
import { PreviewAuthDispatchPermits } from "../preview-authentication/dispatch-permits.js";
import { beforeEach, expect, test, vi } from "vitest";
import {
  PREVIEW_RTC_FORWARD_COMMAND,
  PREVIEW_RTC_HOST_EVENT,
  PREVIEW_RTC_START_COMMAND,
  PREVIEW_RTC_STATUS_COMMAND,
  PREVIEW_RTC_STOP_COMMAND,
  registerPreviewRtcIpc,
} from "./rtc-host-ipc.js";
import type { DesktopPreviewRtcEngine } from "./rtc-engine.js";
import { openRenderedBrowser } from "./rendered-browser.js";
import { resolveRtcLocalServerId } from "./local-channel.js";

const fixture = vi.hoisted(() => ({
  handlers: new Map<string, (event: { sender: FakeWebContents }, input?: unknown) => unknown>(),
  info: vi.fn(),
  warn: vi.fn(),
}));

interface FakeWebContents {
  sent: Array<{ channel: string; message: unknown }>;
  send(channel: string, message: unknown): void;
  isDestroyed(): boolean;
  once(event: string, listener: () => void): void;
  on(event: string, listener: (...args: unknown[]) => void): void;
  navigate(): void;
}

vi.mock("electron", () => ({
  ipcMain: {
    handle: (
      name: string,
      handler: (event: { sender: FakeWebContents }, input?: unknown) => unknown,
    ) => fixture.handlers.set(name, handler),
    removeHandler: (name: string) => fixture.handlers.delete(name),
  },
}));
vi.mock("electron-log/main", () => ({ default: { info: fixture.info, warn: fixture.warn } }));
vi.mock("../../../daemon/daemon-manager.js", () => ({ resolveDesktopDaemonStatus: vi.fn() }));
vi.mock("./local-channel.js", () => ({ resolveRtcLocalServerId: vi.fn() }));
vi.mock("./rtc-engine.js", () => ({ DesktopPreviewRtcEngine: vi.fn() }));
vi.mock("./rendered-browser.js", () => ({ openRenderedBrowser: vi.fn() }));

function window(): FakeWebContents {
  const handlers = new Map<string, Array<(...args: unknown[]) => void>>();
  return {
    sent: [],
    send(channel, message) {
      this.sent.push({ channel, message });
    },
    isDestroyed: () => false,
    once(event, listener) {
      handlers.set(event, [...(handlers.get(event) ?? []), listener]);
    },
    on(event, listener) {
      handlers.set(event, [...(handlers.get(event) ?? []), listener]);
    },
    navigate() {
      for (const listener of handlers.get("did-start-navigation") ?? [])
        listener({}, "about:blank", false, true);
    },
  };
}

function command(name: string) {
  return fixture.handlers.get(name)!;
}
const sessionId = "session-id-with-enough-length";
const bindingSecret = "a".repeat(43);
const open = {
  type: "preview.rtc.engine.open.request",
  requestId: sessionId,
  sessionId,
  bindingSecret,
  target: { workspaceId: "workspace", scriptName: "web" },
  hostIdentity: { serverId: "host-local", daemonPublicKeyB64: "key" },
};

beforeEach(() => {
  fixture.handlers.clear();
  vi.clearAllMocks();
});

test("default RTC forwarding revalidates the live IPC identity and retires a replacement host", async () => {
  const engine = { stopAll: vi.fn(), open: vi.fn(), close: vi.fn() };
  const identity = vi.mocked(resolveRtcLocalServerId);
  identity.mockResolvedValue("host-local");
  const dispose = registerPreviewRtcIpc({
    isTrustedRequest: () => true,
    engine: engine as unknown as DesktopPreviewRtcEngine,
  });
  const sender = window();
  await command(PREVIEW_RTC_START_COMMAND)({ sender }, { serverId: "host-local" });
  identity.mockResolvedValue("replacement");
  expect(await command(PREVIEW_RTC_FORWARD_COMMAND)({ sender }, open)).toEqual({ ok: false });
  expect(identity).toHaveBeenCalledTimes(2);
  expect(engine.open).not.toHaveBeenCalled();
  expect(engine.stopAll).toHaveBeenCalledOnce();
  await dispose();
});

test("RTC engine IPC requires the trusted local owner and pinned daemon", async () => {
  const engine = {
    open: vi.fn(),
    signal: vi.fn(),
    stop: vi.fn(),
    stopAll: vi.fn(),
    close: vi.fn(),
  };
  registerPreviewRtcIpc({
    isTrustedRequest: () => false,
    engine: engine as unknown as DesktopPreviewRtcEngine,
    resolveLocalServerId: async () => "host-local",
  });
  await expect(
    command(PREVIEW_RTC_START_COMMAND)({ sender: window() }, { serverId: "host-local" }),
  ).rejects.toThrow("PREVIEW_RTC_UNTRUSTED_SENDER");
  expect(engine.open).not.toHaveBeenCalled();

  registerPreviewRtcIpc({
    isTrustedRequest: () => true,
    engine: engine as unknown as DesktopPreviewRtcEngine,
    resolveLocalServerId: async () => "host-local",
  });
  await expect(
    command(PREVIEW_RTC_START_COMMAND)({ sender: window() }, { serverId: "other" }),
  ).rejects.toThrow("PREVIEW_RTC_LOCAL_OWNER_REQUIRED");
  const owner = window();
  expect(
    await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: "host-local" }),
  ).toEqual({ ok: true });
  expect(await command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: window() }, open)).toEqual({
    ok: false,
  });
  expect(
    await command(PREVIEW_RTC_FORWARD_COMMAND)(
      { sender: owner },
      { ...open, hostIdentity: { serverId: "other", daemonPublicKeyB64: "key" } },
    ),
  ).toEqual({ ok: false });
  expect(engine.open).not.toHaveBeenCalled();
});

test("RTC engine sends ready before early offer and retires on owner navigation", async () => {
  const engine = {
    open: vi.fn(async (_input, onSignal: (signal: { kind: "offer"; sdp: string }) => void) => {
      onSignal({ kind: "offer", sdp: "v=0\r\n" });
      return true;
    }),
    signal: vi.fn(() => true),
    stop: vi.fn(),
    stopAll: vi.fn(),
    close: vi.fn(),
  };
  registerPreviewRtcIpc({
    isTrustedRequest: () => true,
    engine: engine as unknown as DesktopPreviewRtcEngine,
    resolveLocalServerId: async () => "host-local",
  });
  const owner = window();
  await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: "host-local" });
  expect(await command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: owner }, open)).toEqual({ ok: true });
  expect(owner.sent.map((item) => (item.message as { type: string }).type)).toEqual([
    "preview.rtc.engine.open.response",
    "preview.rtc.engine.signal",
  ]);
  expect(fixture.info).toHaveBeenCalledWith("[PreviewRtc] engine open received by Electron");
  expect(fixture.info).toHaveBeenCalledWith("[PreviewRtc] Electron peer load finished", {
    ready: true,
  });
  expect(fixture.info).toHaveBeenCalledWith("[PreviewRtc] engine open response sent", {
    ready: true,
  });
  expect(fixture.info).toHaveBeenCalledWith("[PreviewRtc] Electron offer created");
  expect(
    await command(PREVIEW_RTC_FORWARD_COMMAND)(
      { sender: owner },
      {
        type: "preview.rtc.engine.signal",
        payload: { sessionId, signal: { kind: "answer", sdp: "v=0\r\n" } },
      },
    ),
  ).toEqual({ ok: true });
  expect(fixture.info).toHaveBeenCalledWith("[PreviewRtc] Electron answer received");
  expect(JSON.stringify(fixture.info.mock.calls)).not.toContain(bindingSecret);
  expect(owner.sent.every((item) => item.channel === `amble:event:${PREVIEW_RTC_HOST_EVENT}`)).toBe(
    true,
  );
  owner.navigate();
  expect(engine.stopAll).toHaveBeenCalledTimes(1);
  expect(await command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: owner }, open)).toEqual({
    ok: false,
  });
  await command(PREVIEW_RTC_STOP_COMMAND)({ sender: owner });
});

test("daemon identity loss retires the trusted renderer and its RTC peers", async () => {
  let localId = "host-local";
  const engine = {
    open: vi.fn(),
    signal: vi.fn(),
    stop: vi.fn(),
    stopAll: vi.fn(),
    close: vi.fn(),
  };
  registerPreviewRtcIpc({
    isTrustedRequest: () => true,
    engine: engine as unknown as DesktopPreviewRtcEngine,
    resolveLocalServerId: async () => localId,
  });
  const owner = window();
  await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: localId });
  localId = "replacement-host";
  expect(await command(PREVIEW_RTC_STATUS_COMMAND)({ sender: owner })).toEqual({
    active: false,
    previewAuthentication: true,
  });
  expect(engine.stopAll).toHaveBeenCalledOnce();
  expect(await command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: owner }, open)).toEqual({
    ok: false,
  });
});

test.each(["navigation", "daemon identity loss"])(
  "render engine opens only for the trusted owner and closes on %s",
  async (retirement) => {
    const browser = {
      capture: vi.fn(async () => new Uint8Array([0xff, 0xd8, 0xff, 0xd9])),
      input: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
    };
    vi.mocked(openRenderedBrowser).mockResolvedValue(browser);
    const engine = {
      open: vi.fn(),
      signal: vi.fn(),
      stop: vi.fn(),
      stopAll: vi.fn(),
      close: vi.fn(),
    };
    const resolveLocalServerId = vi.fn(async () => "host-local");
    registerPreviewRtcIpc({
      isTrustedRequest: () => true,
      engine: engine as unknown as DesktopPreviewRtcEngine,
      resolveLocalServerId,
    });
    const owner = window();
    await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: "host-local" });
    const renderId = "a".repeat(32);
    const renderOpen = {
      type: "preview.render.engine.open.request",
      requestId: "req-open",
      renderId,
      port: 4321,
      width: 800,
      height: 600,
    };
    expect(await command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: window() }, renderOpen)).toEqual({
      ok: false,
    });
    expect(openRenderedBrowser).not.toHaveBeenCalled();
    expect(await command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: owner }, renderOpen)).toEqual({
      ok: true,
    });
    expect(openRenderedBrowser).toHaveBeenCalledWith(
      expect.objectContaining({ port: 4321, width: 800, height: 600 }),
    );
    expect(
      await command(PREVIEW_RTC_FORWARD_COMMAND)(
        { sender: owner },
        { type: "preview.render.engine.frame.request", requestId: "req-frame", renderId },
      ),
    ).toEqual({ ok: true });
    expect(owner.sent.at(-1)?.message).toMatchObject({
      type: "preview.render.engine.result",
      payload: { requestId: "req-frame", renderId, ok: true, jpegBase64: "/9j/2Q==" },
    });
    expect(
      await command(PREVIEW_RTC_FORWARD_COMMAND)(
        { sender: owner },
        {
          type: "preview.render.engine.input.request",
          requestId: "req-input",
          renderId,
          event: { kind: "pointer", action: "move", x: 10, y: 20 },
        },
      ),
    ).toEqual({ ok: true });
    expect(resolveLocalServerId).toHaveBeenCalledTimes(4);
    if (retirement === "daemon identity loss") {
      resolveLocalServerId.mockResolvedValue("different-daemon");
      expect(
        await command(PREVIEW_RTC_FORWARD_COMMAND)(
          { sender: owner },
          { type: "preview.render.engine.frame.request", requestId: "req-stale", renderId },
        ),
      ).toEqual({ ok: false });
      expect(browser.capture).toHaveBeenCalledTimes(1);
      expect(browser.close).toHaveBeenCalledOnce();
    }
    owner.navigate();
    expect(browser.close).toHaveBeenCalledOnce();
  },
);

test("rendered authentication is owner-scoped and suppresses asynchronous results after retirement", async () => {
  const intent = { providerId: "google", appAttemptId: "a".repeat(32), documentId: "d".repeat(32) };
  const browser = {
    capture: vi.fn(),
    input: vi.fn(),
    close: vi.fn(async () => {}),
    authenticationIntent: vi.fn(async () => intent),
    completeAuthentication: vi.fn(async () => {}),
  };
  vi.mocked(openRenderedBrowser).mockResolvedValue(browser);
  const dispose = registerPreviewRtcIpc({
    isTrustedRequest: () => true,
    resolveLocalServerId: async () => "host-local",
    engine: { stopAll: vi.fn(), close: vi.fn() } as unknown as DesktopPreviewRtcEngine,
  });
  const owner = window();
  await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: "host-local" });
  const renderId = "a".repeat(32);
  await command(PREVIEW_RTC_FORWARD_COMMAND)(
    { sender: owner },
    {
      type: "preview.render.engine.open.request",
      requestId: "open",
      renderId,
      port: 4321,
      width: 800,
      height: 600,
    },
  );
  await command(PREVIEW_RTC_FORWARD_COMMAND)(
    { sender: owner },
    { type: "preview.render.engine.auth.status.request", requestId: "status", renderId },
  );
  expect(owner.sent.at(-1)?.message).toMatchObject({ payload: { authIntent: intent, ok: true } });
  let settle!: () => void;
  browser.completeAuthentication.mockImplementation(
    () => new Promise<void>((resolve) => (settle = resolve)),
  );
  const signal = {
    version: 1,
    appAttemptId: intent.appAttemptId,
    documentId: intent.documentId,
    deadline: { issuedAt: Date.now(), expiresAt: Date.now() + 179000 },
    outcome: "returned",
    completion: { mode: "event", path: "/complete" },
  };
  const pending = command(PREVIEW_RTC_FORWARD_COMMAND)(
    { sender: owner },
    {
      type: "preview.render.engine.auth.complete.request",
      requestId: "complete",
      renderId,
      signal,
    },
  );
  await vi.waitFor(() => expect(browser.completeAuthentication).toHaveBeenCalled());
  const count = owner.sent.length;
  owner.navigate();
  settle();
  await pending;
  expect(owner.sent).toHaveLength(count);
  await dispose();
});

test("only a live rendered browser can bind and close RTC video", async () => {
  const browser = {
    capture: vi.fn(async () => new Uint8Array([1])),
    frames: vi.fn(() => vi.fn()),
    input: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
  vi.mocked(openRenderedBrowser).mockResolvedValue(browser);
  const engine = {
    open: vi.fn(),
    signal: vi.fn(),
    stop: vi.fn(),
    stopAll: vi.fn(),
    close: vi.fn(),
    bindVideo: vi.fn(() => true),
    unbindVideo: vi.fn(),
  };
  registerPreviewRtcIpc({
    isTrustedRequest: () => true,
    engine: engine as unknown as DesktopPreviewRtcEngine,
    resolveLocalServerId: async () => "host-local",
  });
  const owner = window();
  await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: "host-local" });
  const renderId = "a".repeat(32);
  const videoSessionId = "s".repeat(32);
  const video = {
    type: "preview.render.engine.video.request",
    requestId: "video",
    renderId,
    sessionId: videoSessionId,
  };
  expect(await command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: owner }, video)).toEqual({
    ok: false,
  });
  expect(engine.bindVideo).not.toHaveBeenCalled();
  await command(PREVIEW_RTC_FORWARD_COMMAND)(
    { sender: owner },
    {
      type: "preview.render.engine.open.request",
      requestId: "open",
      renderId,
      port: 4321,
      width: 800,
      height: 600,
    },
  );
  expect(await command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: owner }, video)).toEqual({
    ok: true,
  });
  expect(engine.bindVideo).toHaveBeenCalledExactlyOnceWith(videoSessionId, browser);
  await command(PREVIEW_RTC_FORWARD_COMMAND)(
    { sender: owner },
    {
      type: "preview.render.engine.close",
      renderId,
    },
  );
  expect(engine.unbindVideo).toHaveBeenCalledExactlyOnceWith(browser);
  expect(browser.close).toHaveBeenCalledOnce();
});

test.each([
  ["open", false],
  ["open", true],
  ["frame", false],
  ["frame", true],
  ["input", false],
  ["input", true],
] as const)(
  "pending rendered %s cannot reply to a replacement owner (failure=%s)",
  async (operation, fail) => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const wait = async () => {
      await pending;
      if (fail) throw new Error("retired fixture operation failed");
    };
    const browser = {
      capture: vi.fn(async () => {
        await wait();
        return new Uint8Array([0xff, 0xd8]);
      }),
      input: vi.fn(wait),
      close: vi.fn(async () => {}),
    };
    vi.mocked(openRenderedBrowser).mockImplementation(async () => {
      if (operation === "open") await wait();
      return browser;
    });
    const engine = {
      open: vi.fn(),
      signal: vi.fn(),
      stop: vi.fn(),
      stopAll: vi.fn(),
      close: vi.fn(),
    };
    const dispose = registerPreviewRtcIpc({
      isTrustedRequest: () => true,
      engine: engine as unknown as DesktopPreviewRtcEngine,
      resolveLocalServerId: async () => "host-local",
    });
    const owner = window();
    const replacement = window();
    await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: "host-local" });
    const renderId = "b".repeat(32);
    const renderOpen = {
      type: "preview.render.engine.open.request",
      requestId: "pending-open",
      renderId,
      port: 4321,
      width: 800,
      height: 600,
    };
    if (operation !== "open") {
      expect(await command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: owner }, renderOpen)).toEqual({
        ok: true,
      });
      owner.sent.length = 0;
    }
    const message =
      operation === "open"
        ? renderOpen
        : {
            type:
              operation === "frame"
                ? "preview.render.engine.frame.request"
                : "preview.render.engine.input.request",
            requestId: "pending-result",
            renderId,
            ...(operation === "input"
              ? { event: { kind: "pointer", action: "move", x: 10, y: 20 } }
              : {}),
          };
    const forwarding = command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: owner }, message);
    const started = { open: openRenderedBrowser, frame: browser.capture, input: browser.input }[
      operation
    ];
    await vi.waitFor(() => expect(started).toHaveBeenCalledOnce());
    owner.navigate();
    await command(PREVIEW_RTC_START_COMMAND)({ sender: replacement }, { serverId: "host-local" });
    finish();
    expect(await forwarding).toEqual({ ok: false });
    expect(owner.sent).toEqual([]);
    expect(replacement.sent).toEqual([]);
    expect(browser.close).toHaveBeenCalledTimes(operation === "open" && fail ? 0 : 1);
    await dispose();
  },
);

test("a pending frame cannot reply after the same renderer starts a new lifecycle", async () => {
  let finish!: () => void;
  const pending = new Promise<Uint8Array>((resolve) => {
    finish = () => resolve(new Uint8Array([0xff, 0xd8]));
  });
  const browser = { capture: vi.fn(() => pending), input: vi.fn(), close: vi.fn(async () => {}) };
  vi.mocked(openRenderedBrowser).mockResolvedValue(browser);
  const engine = {
    open: vi.fn(),
    signal: vi.fn(),
    stop: vi.fn(),
    stopAll: vi.fn(),
    close: vi.fn(),
  };
  const dispose = registerPreviewRtcIpc({
    isTrustedRequest: () => true,
    engine: engine as unknown as DesktopPreviewRtcEngine,
    resolveLocalServerId: async () => "host-local",
  });
  const owner = window();
  const renderId = "c".repeat(32);
  await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: "host-local" });
  await command(PREVIEW_RTC_FORWARD_COMMAND)(
    { sender: owner },
    {
      type: "preview.render.engine.open.request",
      requestId: "open",
      renderId,
      port: 4321,
      width: 800,
      height: 600,
    },
  );
  owner.sent.length = 0;
  const forwarding = command(PREVIEW_RTC_FORWARD_COMMAND)(
    { sender: owner },
    { type: "preview.render.engine.frame.request", requestId: "retired-frame", renderId },
  );
  await vi.waitFor(() => expect(browser.capture).toHaveBeenCalledOnce());
  await command(PREVIEW_RTC_STOP_COMMAND)({ sender: owner });
  await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: "host-local" });
  finish();
  expect(await forwarding).toEqual({ ok: false });
  expect(owner.sent).toEqual([]);
  expect(browser.close).toHaveBeenCalledOnce();
  await dispose();
});

test("pending RTC callbacks cannot reach a replacement renderer", async () => {
  let finish!: () => void;
  const pending = new Promise<boolean>((resolve) => {
    finish = () => resolve(true);
  });
  let signal!: (value: { kind: "offer"; sdp: string }) => void;
  let ended!: () => void;
  const engine = {
    open: vi.fn((_message, onSignal, onEnded) => {
      signal = onSignal;
      ended = onEnded;
      return pending;
    }),
    signal: vi.fn(),
    stop: vi.fn(),
    stopAll: vi.fn(),
    close: vi.fn(),
  };
  const dispose = registerPreviewRtcIpc({
    isTrustedRequest: () => true,
    engine: engine as unknown as DesktopPreviewRtcEngine,
    resolveLocalServerId: async () => "host-local",
  });
  const owner = window();
  const replacement = window();
  await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: "host-local" });
  const forwarding = command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: owner }, open);
  await vi.waitFor(() => expect(engine.open).toHaveBeenCalledOnce());
  owner.navigate();
  await command(PREVIEW_RTC_START_COMMAND)({ sender: replacement }, { serverId: "host-local" });
  signal({ kind: "offer", sdp: "private-retired-sdp" });
  ended();
  finish();
  expect(await forwarding).toEqual({ ok: false });
  ended();
  expect(owner.sent).toEqual([]);
  expect(replacement.sent).toEqual([]);
  expect(engine.stop).toHaveBeenCalledWith(sessionId);
  await dispose();
});

test("starting the same renderer against a replacement daemon retires its old browser", async () => {
  const browser = { capture: vi.fn(), input: vi.fn(), close: vi.fn(async () => {}) };
  vi.mocked(openRenderedBrowser).mockResolvedValue(browser);
  const engine = {
    open: vi.fn(),
    signal: vi.fn(),
    stop: vi.fn(),
    stopAll: vi.fn(),
    close: vi.fn(),
  };
  let localId = "host-local";
  const dispose = registerPreviewRtcIpc({
    isTrustedRequest: () => true,
    engine: engine as unknown as DesktopPreviewRtcEngine,
    resolveLocalServerId: async () => localId,
  });
  const owner = window();
  const renderId = "d".repeat(32);
  await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: localId });
  await command(PREVIEW_RTC_FORWARD_COMMAND)(
    { sender: owner },
    {
      type: "preview.render.engine.open.request",
      requestId: "old-open",
      renderId,
      port: 4321,
      width: 800,
      height: 600,
    },
  );
  localId = "replacement-daemon";
  await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: localId });
  expect(browser.close).toHaveBeenCalledOnce();
  expect(
    await command(PREVIEW_RTC_FORWARD_COMMAND)(
      { sender: owner },
      { type: "preview.render.engine.frame.request", requestId: "old-frame", renderId },
    ),
  ).toEqual({ ok: false });
  expect(browser.capture).not.toHaveBeenCalled();
  await dispose();
});

test("native source forwarding is sender scoped and discards a painted reply after navigation", async () => {
  let paint!: (ok: boolean) => void;
  const engine = {
    bindNativeVideo: vi.fn(() => true),
    nativeVideoFrame: vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          paint = resolve;
        }),
    ),
    closeNativeVideo: vi.fn(),
    stopAll: vi.fn(),
    close: vi.fn(),
  };
  registerPreviewRtcIpc({
    isTrustedRequest: () => true,
    engine: engine as unknown as DesktopPreviewRtcEngine,
    resolveLocalServerId: async () => "host-local",
  });
  const owner = window();
  await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: "host-local" });
  const bind = {
    type: "preview.native.engine.bind.request",
    requestId: "bind",
    sourceId: "s".repeat(32),
    sessionId,
    width: 1080,
    height: 1920,
  };
  expect(await command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: window() }, bind)).toEqual({
    ok: false,
  });
  expect(engine.bindNativeVideo).not.toHaveBeenCalled();
  expect(await command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: owner }, bind)).toEqual({ ok: true });
  const before = owner.sent.length;
  const framing = command(PREVIEW_RTC_FORWARD_COMMAND)(
    { sender: owner },
    {
      type: "preview.native.engine.frame.request",
      requestId: "frame",
      sourceId: bind.sourceId,
      sequence: 1,
      width: 1080,
      height: 1920,
      pngBase64: "AAAA",
    },
  );
  await vi.waitFor(() => expect(engine.nativeVideoFrame).toHaveBeenCalled());
  owner.navigate();
  paint(true);
  expect(await framing).toEqual({ ok: false });
  expect(owner.sent).toHaveLength(before);
  expect(engine.closeNativeVideo).toHaveBeenCalledWith(bind.sourceId);
});

test("Android units reach only the trusted native media engine owner", async () => {
  const engine = {
    nativeVideoUnit: vi.fn(async () => true),
    closeNativeVideo: vi.fn(),
    stopAll: vi.fn(),
    close: vi.fn(),
  };
  registerPreviewRtcIpc({
    isTrustedRequest: () => true,
    engine: engine as unknown as DesktopPreviewRtcEngine,
    resolveLocalServerId: async () => "host-local",
  });
  const owner = window();
  await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: "host-local" });
  const unit = {
    type: "preview.native.engine.unit.request",
    requestId: "unit",
    sourceId: "s".repeat(32),
    sessionId,
    sequence: 0,
    codec: "avc1.42e01e",
    format: "annex-b",
    width: 30,
    height: 60,
    bytesBase64: "AAAAAWUB",
    keyframe: true,
    timestampUs: 1000,
    timestampOrigin: "host-arrival",
    discontinuity: false,
    configurationGeneration: 1,
  };
  expect(await command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: window() }, unit)).toEqual({
    ok: false,
  });
  expect(engine.nativeVideoUnit).not.toHaveBeenCalled();
  expect(await command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: owner }, unit)).toEqual({ ok: true });
  expect(engine.nativeVideoUnit).toHaveBeenCalledWith(
    expect.objectContaining({ sourceId: unit.sourceId, sessionId }),
  );
  expect(owner.sent.at(-1)).toEqual({
    channel: `amble:event:${PREVIEW_RTC_HOST_EVENT}`,
    message: {
      type: "preview.native.engine.response",
      payload: { requestId: "unit", sourceId: unit.sourceId, ok: true },
    },
  });
});

for (const reason of ["abort", "expiry", "owner", "resolver abort", "resolver timeout"] as const) {
  for (const mode of ["event", "navigate"] as const) {
    test(`rendered queued ${mode} dispatch after ${reason} causes zero app effects`, async () => {
      const origin = "http://127.0.0.1:4321";
      const events: unknown[] = [];
      const navigations: string[] = [];
      const permits = new PreviewAuthDispatchPermits();
      let queue = false;
      let executeQueued!: () => void;
      const document: Record<string, unknown> = {
        draft: "unsaved",
        dispatchEvent: (event: unknown) => events.push(event),
      };
      const guest = {
        getURL: () => origin,
        loadURL: vi.fn(async () => {}),
        executeJavaScript: vi.fn((script: string) => {
          const execute = () =>
            runInNewContext(script, {
              window: document,
              location: { origin, assign: (url: string) => navigations.push(url) },
              Date,
              CustomEvent: class {
                constructor(
                  public type: string,
                  public options: unknown,
                ) {}
              },
            });
          if (!queue) return Promise.resolve(execute());
          queue = false;
          return new Promise((resolve) => {
            executeQueued = () => resolve(execute());
          });
        }),
      };
      document.__amblePreviewAuthDispatch = {
        consume: (ticket: unknown) => permits.consume(guest, ticket),
      };
      const auth = new PreviewGuestAuthentication(guest, origin, {
        issue: (assert) => permits.issue(guest, assert),
        close: () => permits.retire(guest),
      });
      auth.intercept(
        `${origin}/__amble/preview-auth/start?provider=google&request=${"a".repeat(32)}`,
      );
      const intent = await auth.intent();
      const browser = {
        authenticationIntent: () => auth.intent(),
        completeAuthentication: auth.complete.bind(auth),
        capture: vi.fn(),
        input: vi.fn(),
        frames: vi.fn(),
        close: vi.fn(async () => auth.close()),
      };
      vi.mocked(openRenderedBrowser).mockResolvedValue(browser);
      let lookups = 0;
      let releaseIdentity!: () => void;
      const dispose = registerPreviewRtcIpc({
        isTrustedRequest: () => true,
        resolveLocalServerId: async () => {
          lookups++;
          if (reason.startsWith("resolver") && lookups === 3)
            await new Promise<void>((resolve) => {
              releaseIdentity = resolve;
            });
          return "host-local";
        },
        engine: { stopAll: vi.fn(), close: vi.fn() } as unknown as DesktopPreviewRtcEngine,
      });
      const owner = window();
      const renderId = "a".repeat(32);
      const requestId = "completion";
      const forward = (input: unknown) =>
        command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: owner }, input);
      await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: "host-local" });
      await forward({
        type: "preview.render.engine.open.request",
        requestId: "open",
        renderId,
        port: 4321,
        width: 800,
        height: 600,
      });
      const started = Date.now();
      if (reason === "resolver timeout") vi.useFakeTimers({ now: started });
      queue = true;
      const pending = forward({
        type: "preview.render.engine.auth.complete.request",
        requestId,
        renderId,
        signal: {
          version: 1,
          appAttemptId: intent!.appAttemptId,
          documentId: intent!.documentId,
          outcome: "returned",
          deadline: {
            issuedAt: started,
            expiresAt: started + (reason === "resolver timeout" ? 179000 : 1000),
          },
          completion: { mode, path: "/complete" },
        },
      });
      await vi.waitFor(() =>
        expect(reason.startsWith("resolver") ? releaseIdentity : executeQueued).toBeTypeOf(
          "function",
        ),
      );
      let clock: ReturnType<typeof vi.spyOn> | undefined;
      try {
        if (reason === "abort" || reason === "resolver abort")
          await forward({ type: "preview.render.engine.auth.abort", requestId, renderId });
        const responsesBefore = owner.sent.length;
        if (reason === "resolver timeout") await vi.advanceTimersByTimeAsync(8000);
        if (reason.startsWith("resolver")) releaseIdentity();
        if (reason === "owner") owner.navigate();
        if (reason === "expiry") clock = vi.spyOn(Date, "now").mockReturnValue(started + 1000);
        if (!reason.startsWith("resolver")) executeQueued();
        expect(await pending).toEqual({ ok: reason !== "expiry" });
        if (reason.startsWith("resolver") || reason === "abort")
          expect(owner.sent).toHaveLength(responsesBefore);
        expect(events).toHaveLength(0);
        expect(navigations).toHaveLength(0);
        expect(document.draft).toBe("unsaved");
        expect(guest.loadURL).not.toHaveBeenCalled();
        if (reason.startsWith("resolver")) {
          queue = false;
          expect(
            await forward({
              type: "preview.render.engine.auth.complete.request",
              requestId: "fresh-completion",
              renderId,
              signal: {
                version: 1,
                appAttemptId: intent!.appAttemptId,
                documentId: intent!.documentId,
                outcome: "returned",
                deadline: { issuedAt: Date.now(), expiresAt: Date.now() + 1000 },
                completion: { mode, path: "/complete" },
              },
            }),
          ).toEqual({ ok: true });
          expect(events.length + navigations.length).toBe(1);
        }
      } finally {
        clock?.mockRestore();
        vi.useRealTimers();
        await dispose();
      }
    });
  }
}

test("the owner desktop starts the IDE for the daemon's folder and attaches its cookie only on that port", async () => {
  const browser = {
    capture: vi.fn(async () => new Uint8Array([1])),
    frames: vi.fn(() => vi.fn()),
    input: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
  vi.mocked(openRenderedBrowser).mockResolvedValue(browser);
  const release = vi.fn();
  const ide = {
    open: vi.fn(async () => ({
      origin: "http://127.0.0.1:4300",
      port: 4300,
      runtimeId: "engine-one",
      path: "/?folder=%2Fwork%2Fproject",
    })),
    cookieFor: vi.fn((port: number) =>
      port === 4300
        ? { origin: "http://127.0.0.1:4300", name: "vscode-tkn", value: "secret" }
        : null,
    ),
    retain: vi.fn(() => release),
  };
  const engine = { open: vi.fn(), stopAll: vi.fn(), close: vi.fn(), unbindVideo: vi.fn() };
  registerPreviewRtcIpc({
    isTrustedRequest: () => true,
    engine: engine as unknown as DesktopPreviewRtcEngine,
    resolveLocalServerId: async () => "host-local",
    remoteIde: () => ide,
  });
  const owner = window();
  await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: "host-local" });
  expect(await command(PREVIEW_RTC_STATUS_COMMAND)({ sender: owner })).toMatchObject({
    ideEngine: true,
  });

  const renderId = "i".repeat(32);
  expect(
    await command(PREVIEW_RTC_FORWARD_COMMAND)(
      { sender: owner },
      {
        type: "preview.render.engine.ide.request",
        requestId: "ide",
        renderId,
        folder: "/work/project",
      },
    ),
  ).toEqual({ ok: true });
  expect(ide.open).toHaveBeenCalledWith("/work/project");
  expect(owner.sent.at(-1)?.message).toEqual({
    type: "preview.render.engine.result",
    payload: {
      requestId: "ide",
      renderId,
      ok: true,
      ide: { port: 4300, runtimeId: "engine-one", path: "/?folder=%2Fwork%2Fproject" },
    },
  });
  expect(JSON.stringify(owner.sent)).not.toContain("secret");

  const openRequest = (port: number, id: string) => ({
    type: "preview.render.engine.open.request",
    requestId: `open-${id}`,
    renderId: id.repeat(32),
    port,
    width: 800,
    height: 600,
  });
  await command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: owner }, openRequest(4300, "a"));
  expect(vi.mocked(openRenderedBrowser).mock.calls.at(-1)![0]).toMatchObject({
    port: 4300,
    engineCookie: { name: "vscode-tkn", value: "secret" },
  });
  expect(ide.retain).toHaveBeenCalledOnce();
  expect(release).not.toHaveBeenCalled();

  await command(PREVIEW_RTC_FORWARD_COMMAND)({ sender: owner }, openRequest(4999, "b"));
  expect(vi.mocked(openRenderedBrowser).mock.calls.at(-1)![0]).not.toHaveProperty("engineCookie");
  expect(ide.retain).toHaveBeenCalledOnce();

  await command(PREVIEW_RTC_FORWARD_COMMAND)(
    { sender: owner },
    { type: "preview.render.engine.close", renderId: "a".repeat(32) },
  );
  expect(release).toHaveBeenCalledOnce();
});

test("a missing or failing IDE host answers the daemon with a refusal and no port", async () => {
  const engine = { open: vi.fn(), stopAll: vi.fn(), close: vi.fn() };
  registerPreviewRtcIpc({
    isTrustedRequest: () => true,
    engine: engine as unknown as DesktopPreviewRtcEngine,
    resolveLocalServerId: async () => "host-local",
    remoteIde: () => null,
  });
  const owner = window();
  await command(PREVIEW_RTC_START_COMMAND)({ sender: owner }, { serverId: "host-local" });
  expect(await command(PREVIEW_RTC_STATUS_COMMAND)({ sender: owner })).not.toHaveProperty(
    "ideEngine",
  );
  const renderId = "j".repeat(32);
  await command(PREVIEW_RTC_FORWARD_COMMAND)(
    { sender: owner },
    {
      type: "preview.render.engine.ide.request",
      requestId: "ide",
      renderId,
      folder: "/work/project",
    },
  );
  expect(owner.sent.at(-1)?.message).toEqual({
    type: "preview.render.engine.result",
    payload: { requestId: "ide", renderId, ok: false },
  });
});
