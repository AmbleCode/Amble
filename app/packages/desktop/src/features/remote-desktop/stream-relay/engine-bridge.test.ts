import { describe, expect, test, vi } from "vitest";
import { StreamEngineBridge } from "./engine-bridge.js";
import type {
  EngineBridgeInbound,
  EngineBridgeOutbound,
  EngineCommandSink,
} from "./engine-bridge.js";

function rig(launchSource?: ConstructorParameters<typeof StreamEngineBridge>[3]) {
  const sent: EngineBridgeOutbound[] = [];
  let listener: ((message: EngineBridgeInbound) => void) | undefined;
  const unsubscribe = vi.fn();
  const session = {
    send: (message: EngineBridgeOutbound) => sent.push(message),
    onMessage: (next: (message: EngineBridgeInbound) => void) => {
      listener = next;
      return unsubscribe;
    },
  };
  const sink: EngineCommandSink = {
    open: vi.fn(async () => ({
      status: "opened" as const,
      sessionId: "engine-1",
      sourceId: "unity-game",
      grant: "view" as const,
      encoder: "software" as const,
    })),
    stop: vi.fn(),
    input: vi.fn(async () => ({ status: "accepted" as const })),
    signal: vi.fn(() => true),
  };
  return {
    bridge: new StreamEngineBridge(session, sink, undefined, launchSource),
    sent,
    sink,
    unsubscribe,
    emit: (message: EngineBridgeInbound) => listener?.(message),
  };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

const registration = {
  sources: [{ sourceId: "unity-game", kind: "unity-project" as const, title: "My Game" }],
  capabilities: { encoders: ["software" as const] },
};

test("launch bridge carries only resolved host document context and fences stopped generations", async () => {
  let finish!: (result: { status: "started" }) => void;
  let current!: () => boolean;
  const launch = vi.fn((_sourceId, _document, isCurrent) => {
    current = isCurrent;
    return new Promise<{ status: "started" }>((resolve) => {
      finish = resolve;
    });
  });
  const f = rig(launch);
  f.bridge.start(registration);
  const resolvedDocument = {
    projectId: "cad",
    kind: "file" as const,
    projectRoot: "/approved",
    absolutePath: "/approved/a.blend",
  };
  f.emit({
    type: "stream.engine.launch.request",
    requestId: "launch",
    sourceId: "unity-game",
    resolvedDocument,
  });
  expect(launch).toHaveBeenCalledWith("unity-game", resolvedDocument, expect.any(Function));
  expect(current()).toBe(true);
  f.bridge.stop();
  f.bridge.start(registration);
  expect(current()).toBe(false);
  finish({ status: "started" });
  await flush();
  expect(f.sent.filter((message) => message.type === "stream.engine.launch.response")).toEqual([]);
  f.bridge.stop();
});

test("clipboard bridge suppresses old-generation read after restart", async () => {
  const f = rig();
  let finish!: (result: { status: "read"; text: string }) => void;
  f.sink.clipboard = vi.fn(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  f.bridge.start(registration);
  f.emit({
    type: "stream.engine.clipboard.request",
    requestId: "r",
    sessionId: "engine-1",
    authorized: true,
    operation: "read",
  });
  f.bridge.stop();
  f.bridge.start(registration);
  finish({ status: "read", text: "secret" });
  await flush();
  expect(
    f.sent.filter((message) => message.type === "stream.engine.clipboard.response"),
  ).toHaveLength(0);
  f.bridge.stop();
});

describe("StreamEngineBridge", () => {
  test("waits for the exact daemon registration ACK before reporting a new screen", async () => {
    const { bridge, sent, emit } = rig();
    bridge.start(registration);
    const pending = bridge.updateRegistrationAndWait({
      ...registration,
      desktopScreens: [
        {
          id: "desktop-screen-987",
          label: "Amble Virtual Screen",
          width: 1920,
          height: 1080,
          kind: "virtual",
        },
      ],
    });
    const request = sent.at(-1);
    expect(request?.type).toBe("stream.engine.register.request");
    if (request?.type !== "stream.engine.register.request") throw new Error("Missing registration");
    emit({
      type: "stream.engine.register.response",
      payload: { requestId: "older-registration", registered: true },
    });
    emit({
      type: "stream.engine.register.response",
      payload: { requestId: request.requestId, registered: true },
    });
    await expect(pending).resolves.toBe(true);
  });

  test("bridge shutdown rejects a pending virtual screen registration", async () => {
    const { bridge } = rig();
    bridge.start(registration);
    const pending = bridge.updateRegistrationAndWait(registration);
    bridge.stop();
    await expect(pending).resolves.toBe(false);
  });

  test("start subscribes and registers the engine once", () => {
    const { bridge, sent } = rig();
    bridge.start(registration);
    bridge.start(registration);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      type: "stream.engine.register.request",
      sources: registration.sources,
      capabilities: registration.capabilities,
    });
  });

  test("open commands run against the local engine and answer with its result", async () => {
    const { bridge, sent, sink, emit } = rig();
    bridge.start(registration);
    emit({
      type: "stream.engine.open.request",
      requestId: "open-1",
      sessionId: "engine-1",
      sourceId: "unity-game",
      grant: "view",
    });
    await flush();
    expect(sink.open).toHaveBeenCalledTimes(1);
    expect(sent.at(-1)).toMatchObject({
      type: "stream.engine.open.response",
      payload: { requestId: "open-1", sessionId: "engine-1" },
    });
  });

  test("stop forwards and input answers with the engine outcome", async () => {
    const { bridge, sent, sink, emit } = rig();
    bridge.start(registration);
    emit({ type: "stream.engine.stop", payload: { sessionId: "engine-1" } });
    expect(sink.stop).toHaveBeenCalledWith("engine-1");

    vi.mocked(sink.input).mockResolvedValueOnce({ status: "denied", code: "STREAM_INPUT_DENIED" });
    emit({
      type: "stream.engine.input.request",
      requestId: "input-1",
      sessionId: "engine-1",
      event: { kind: "key", key: "a" },
    });
    await flush();
    expect(sent.at(-1)).toMatchObject({
      type: "stream.engine.input.response",
      payload: { requestId: "input-1", status: "denied", code: "STREAM_INPUT_DENIED" },
    });
  });

  test("updateRegistration re-announces and reportEnded notifies, stop unsubscribes", () => {
    const { bridge, sent, unsubscribe } = rig();
    bridge.start(registration);
    bridge.updateRegistration({ ...registration, sources: [] });
    expect(sent.filter((m) => m.type === "stream.engine.register.request")).toHaveLength(2);
    bridge.reportEnded("engine-1", "capture-error");
    expect(sent.at(-1)).toMatchObject({
      type: "stream.engine.ended",
      payload: { sessionId: "engine-1", reason: "capture-error" },
    });
    bridge.stop();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  test("signals route into the sink and reportSignal sends the wire message", () => {
    const { bridge, sent, sink, emit } = rig();
    bridge.start(registration);
    emit({
      type: "stream.engine.signal",
      payload: { sessionId: "engine-1", signal: { kind: "answer", sdp: "v=0" } },
    });
    expect(sink.signal).toHaveBeenCalledWith({
      type: "stream.engine.signal",
      payload: { sessionId: "engine-1", signal: { kind: "answer", sdp: "v=0" } },
    });

    bridge.reportSignal("engine-1", { kind: "offer", sdp: "v=0" });
    expect(sent.at(-1)).toEqual({
      type: "stream.engine.signal",
      payload: { sessionId: "engine-1", signal: { kind: "offer", sdp: "v=0" } },
    });
  });
});

test("snapshot bridge answers with the engine result for the same request and source", async () => {
  const f = rig();
  const image = {
    status: "image" as const,
    format: "jpeg" as const,
    base64: "QUJD",
    width: 10,
    height: 10,
    capturedAtMs: 1,
  };
  f.sink.snapshot = vi.fn(async () => image);
  f.bridge.start(registration);
  f.emit({
    type: "stream.engine.snapshot.request",
    requestId: "snap-1",
    sourceId: "screen:0",
    authorized: true,
    maxWidth: 1568,
    maxHeight: 980,
    quality: 70,
  });
  await flush();
  expect(f.sent.filter((message) => message.type === "stream.engine.snapshot.response")).toEqual([
    {
      type: "stream.engine.snapshot.response",
      payload: { requestId: "snap-1", sourceId: "screen:0", result: image },
    },
  ]);
  f.bridge.stop();
});

test("snapshot bridge suppresses an old-generation frame after restart and survives a failing engine", async () => {
  const f = rig();
  let finish!: (result: { status: "unavailable"; reason: "failed" }) => void;
  f.sink.snapshot = vi.fn(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  f.bridge.start(registration);
  const request = {
    type: "stream.engine.snapshot.request" as const,
    requestId: "snap-1",
    sourceId: "screen:0",
    authorized: true as const,
    maxWidth: 1568,
    maxHeight: 980,
    quality: 70,
  };
  f.emit(request);
  f.bridge.stop();
  f.bridge.start(registration);
  finish({ status: "unavailable", reason: "failed" });
  await flush();
  expect(
    f.sent.filter((message) => message.type === "stream.engine.snapshot.response"),
  ).toHaveLength(0);

  f.sink.snapshot = vi.fn(async () => Promise.reject(new Error("engine crashed")));
  f.emit({ ...request, requestId: "snap-2" });
  await flush();
  expect(f.sent.filter((message) => message.type === "stream.engine.snapshot.response")).toEqual([
    {
      type: "stream.engine.snapshot.response",
      payload: {
        requestId: "snap-2",
        sourceId: "screen:0",
        result: { status: "unavailable", reason: "failed" },
      },
    },
  ]);
  f.bridge.stop();
});

test("a bridge whose engine has no snapshot support replies unavailable instead of hanging", async () => {
  const f = rig();
  f.bridge.start(registration);
  f.emit({
    type: "stream.engine.snapshot.request",
    requestId: "snap-3",
    sourceId: "screen:0",
    authorized: true,
    maxWidth: 1568,
    maxHeight: 980,
    quality: 70,
  });
  await flush();
  expect(f.sent.filter((message) => message.type === "stream.engine.snapshot.response")).toEqual([
    {
      type: "stream.engine.snapshot.response",
      payload: {
        requestId: "snap-3",
        sourceId: "screen:0",
        result: { status: "denied", code: "STREAM_UNAVAILABLE" },
      },
    },
  ]);
  f.bridge.stop();
});
