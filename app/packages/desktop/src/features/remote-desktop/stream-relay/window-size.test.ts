import { expect, test, vi } from "vitest";
import { DesktopStreamEngine } from "./engine.js";
import { WindowCapturePipeline, type CaptureWindowHandle } from "./capture-window.js";
import { EngineCommandSinkAdapter } from "./engine-command-sink.js";
import {
  StreamEngineBridge,
  type EngineBridgeInbound,
  type EngineBridgeOutbound,
} from "./engine-bridge.js";

const size = { kind: "resize" as const, width: 390, height: 844 };

function rig(rawSourceId = "window:42:0", locked = false) {
  const sizing = {
    bind: vi.fn(),
    resize: vi.fn(async () => ({ status: "applied" as const, width: 640, height: 800 })),
    endSession: vi.fn(),
  };
  const close = vi.fn();
  let ended = () => {};
  const window: CaptureWindowHandle = {
    load: async () => {},
    selectSource: vi.fn(),
    setLimits: vi.fn(),
    setIceServers: vi.fn(),
    on: (channel, handler) => {
      if (channel === "capture.ready") queueMicrotask(handler);
      if (channel === "capture.ended") ended = handler;
      return () => {};
    },
    onSignal: () => () => {},
    sendSignal: vi.fn(),
    close,
  };
  const pipeline = new WindowCapturePipeline({
    windows: { create: async () => window },
    input: { applyInput: () => ({ status: "accepted" }) },
    windowSizes: sizing,
    resolveSource: () => ({ rawSourceId }),
  });
  const engine = new DesktopStreamEngine({
    directory: {
      list: () => [
        {
          sourceId: "app",
          title: "App",
          kind: "command",
          windowResize: rawSourceId.startsWith("window:"),
        },
      ],
      has: () => true,
    },
    capabilities: { encoders: ["software"] },
    resizeAllowed: () => !locked,
    pipeline,
  });
  const open = async (grant: "view" | "control" = "control") => {
    const result = engine.openSession({ deviceId: "device", paired: true, sourceId: "app", grant });
    if (result.status !== "opened") throw new Error("Expected open");
    await new Promise((resolve) => setTimeout(resolve, 0));
    return result.session;
  };
  return { engine, sizing, open, close, endCapture: () => ended() };
}

test("only an exact control app session binds sizing and reports native measured dimensions", async () => {
  const r = rig();
  const session = await r.open();
  expect(session.windowResize).toBe(true);
  expect(r.sizing.bind).toHaveBeenCalledWith(session.sessionId, "window:42:0");
  expect(await r.engine.resizeSession(session.sessionId, size)).toEqual({
    status: "applied",
    width: 640,
    height: 800,
  });
  expect(r.sizing.resize).toHaveBeenCalledWith(session.sessionId, size);
  expect(r.close).not.toHaveBeenCalled();
  r.endCapture();
  expect(r.sizing.endSession).toHaveBeenCalledWith(session.sessionId);
  expect(await r.engine.resizeSession(session.sessionId, size)).toMatchObject({
    code: "STREAM_REVOKED",
  });
  await r.engine.close();
});

test("view, whole-screen, locked-host and malformed requests never mutate a window", async () => {
  for (const variant of ["view", "screen", "locked", "invalid"] as const) {
    const r = rig(variant === "screen" ? "screen:1:0" : "window:42:0", variant === "locked");
    const session = await r.open(variant === "view" ? "view" : "control");
    const result = await r.engine.resizeSession(
      session.sessionId,
      variant === "invalid" ? { ...size, width: 7681 } : size,
    );
    expect(result.status).toBe("denied");
    expect(r.sizing.resize).not.toHaveBeenCalled();
    if (variant === "view" || variant === "screen") expect(r.sizing.bind).not.toHaveBeenCalled();
    await r.engine.close();
  }
});

test("stop/revocation release the session binding and reject an in-flight result", async () => {
  const r = rig();
  const session = await r.open();
  let finish!: (result: { status: "applied"; width: number; height: number }) => void;
  r.sizing.resize.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = r.engine.resizeSession(session.sessionId, size);
  r.engine.revokeDevice("device");
  finish({ status: "applied", width: 390, height: 844 });
  expect(await pending).toMatchObject({ code: "STREAM_REVOKED" });
  expect(r.sizing.endSession).toHaveBeenCalledWith(session.sessionId);
  await r.engine.close();
});

test("the desktop bridge maps daemon session IDs and replies only after host sizing", async () => {
  const r = rig();
  const sink = new EngineCommandSinkAdapter(r.engine);
  const sent: EngineBridgeOutbound[] = [];
  let deliver!: (message: EngineBridgeInbound) => void;
  const bridge = new StreamEngineBridge(
    {
      send: (message) => sent.push(message),
      onMessage: (listener) => {
        deliver = listener;
        return () => {};
      },
    },
    sink,
  );
  bridge.start({ sources: r.engine.listSources(), capabilities: r.engine.getCapabilities() });
  deliver({
    type: "stream.engine.open.request",
    requestId: "open",
    sessionId: "daemon-session",
    sourceId: "app",
    grant: "control",
  });
  await vi.waitFor(() => expect(r.sizing.bind).toHaveBeenCalled());
  deliver({
    type: "stream.engine.resize.request",
    requestId: "resize",
    sessionId: "daemon-session",
    size,
  });
  await vi.waitFor(() =>
    expect(sent).toContainEqual({
      type: "stream.engine.resize.response",
      payload: {
        requestId: "resize",
        sessionId: "daemon-session",
        result: { status: "applied", width: 640, height: 800 },
      },
    }),
  );
  expect(r.sizing.resize.mock.calls[0][0]).toBe("desktop-1");
  bridge.stop();
  await r.engine.close();
});
