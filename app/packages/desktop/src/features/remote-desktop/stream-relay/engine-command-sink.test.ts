import { describe, expect, test, vi } from "vitest";
import type { StreamCaptureHandle, StreamCapturePipeline, StreamCaptureStart } from "./engine.js";
import { DesktopStreamEngine } from "./engine.js";
import { EngineCommandSinkAdapter } from "./engine-command-sink.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function rig() {
  const gate = deferred<StreamCaptureHandle>();
  const starts: StreamCaptureStart[] = [];
  const pipeline: StreamCapturePipeline = {
    start: vi.fn((input: StreamCaptureStart) => {
      starts.push(input);
      return gate.promise;
    }),
  };
  const engine = new DesktopStreamEngine({
    directory: {
      list: () => [{ sourceId: "unity-game", kind: "unity-project", title: "My Game" }],
      has: (sourceId) => sourceId === "unity-game",
    },
    capabilities: { encoders: ["software"], videoPreferences: ["detail", "motion"] },
    pipeline,
  });
  const sink = new EngineCommandSinkAdapter(engine);
  return { engine, sink, gate, starts };
}

const OPEN = {
  type: "stream.engine.open.request" as const,
  requestId: "open-1",
  sessionId: "engine-1",
  sourceId: "unity-game",
  grant: "control" as const,
};

describe("EngineCommandSinkAdapter", () => {
  test("negotiated motion reaches the capture pipeline without changing explicit FPS", async () => {
    const { sink, starts, engine } = rig();
    await sink.open({ ...OPEN, videoPreference: "motion", maxFrameRate: 30 });
    expect(starts[0]).toMatchObject({ videoPreference: "motion", maxFrameRate: 30 });
    engine.close();
  });
  test.each([undefined, false, true])(
    "carries negotiated audio to capture (opt-in %s)",
    async (systemAudio) => {
      const { sink, starts, engine } = rig();
      await sink.open({ ...OPEN, ...(systemAudio !== undefined ? { systemAudio } : {}) });
      expect(starts[0]?.systemAudio).toBe(systemAudio === true);
      engine.close();
    },
  );
  test("open answers with the daemon session id and maps it to the local engine", async () => {
    const { engine, sink } = rig();
    const result = await sink.open(OPEN);
    expect(result).toMatchObject({ status: "opened", sessionId: "engine-1" });
    expect(engine.getSession("desktop-1")).toMatchObject({ sourceId: "unity-game" });
    expect(engine.getSession("engine-1")).toBeNull();
  });

  test("isControlSession is true only for a live control session", async () => {
    const { engine, sink } = rig();
    expect(sink.isControlSession("engine-1")).toBe(false);
    await sink.open(OPEN);
    expect(sink.isControlSession("engine-1")).toBe(true);
    sink.stop("engine-1");
    expect(sink.isControlSession("engine-1")).toBe(false);
    await sink.open({ ...OPEN, sessionId: "engine-2", grant: "view" });
    expect(sink.isControlSession("engine-2")).toBe(false);
    engine.close();
  });
  test("a denied open passes through without mapping", async () => {
    const { engine, sink } = rig();
    const result = await sink.open({ ...OPEN, sourceId: "sibling" });
    expect(result).toEqual({ status: "denied", code: "STREAM_SIBLING_DENIED" });
    expect(engine.sessionOwner("desktop-1")).toBeNull();
  });

  test("input waits for capture and stop retires the mapped session", async () => {
    const { engine, sink, gate } = rig();
    await sink.open(OPEN);
    expect(
      await sink.input({
        type: "stream.engine.input.request",
        requestId: "input-1",
        sessionId: "engine-1",
        event: { kind: "key", key: "a" },
      }),
    ).toEqual({ status: "denied", code: "STREAM_UNAVAILABLE" });

    const handle: StreamCaptureHandle = {
      applyInput: vi.fn(() => ({ status: "accepted" as const })),
      signal: vi.fn(() => true),
      stop: vi.fn(async () => {}),
    };
    gate.resolve(handle);
    await flush();
    expect(
      await sink.input({
        type: "stream.engine.input.request",
        requestId: "input-2",
        sessionId: "engine-1",
        event: { kind: "key", key: "a" },
      }),
    ).toEqual({ status: "accepted" });
    expect(handle.applyInput).toHaveBeenCalledTimes(1);

    sink.stop("engine-1");
    expect(engine.getSession("desktop-1")).toBeNull();
    expect(
      await sink.input({
        type: "stream.engine.input.request",
        requestId: "input-3",
        sessionId: "engine-1",
        event: { kind: "key", key: "a" },
      }),
    ).toEqual({ status: "denied", code: "STREAM_REVOKED" });
  });

  test("sessionEnded maps a retired capture once and ignores stopped sessions", async () => {
    const { sink } = rig();
    await sink.open(OPEN);
    expect(sink.sessionEnded("desktop-1", "source-ended")).toEqual({
      sessionId: "engine-1",
      reason: "source-ended",
    });
    expect(sink.sessionEnded("desktop-1", "source-ended")).toBeNull();

    await sink.open({ ...OPEN, requestId: "open-2", sessionId: "engine-2" });
    sink.stop("engine-2");
    expect(sink.sessionEnded("desktop-2", "stopped")).toBeNull();
  });

  test("signals map both ways, buffer during capture startup, and unknown sessions fail closed", async () => {
    const { sink, gate } = rig();
    await sink.open(OPEN);
    expect(
      sink.signal({
        type: "stream.engine.signal",
        payload: { sessionId: "engine-1", signal: { kind: "answer", sdp: "v=0" } },
      }),
    ).toBe(true);

    const handle: StreamCaptureHandle = {
      applyInput: vi.fn(() => ({ status: "accepted" as const })),
      signal: vi.fn(() => true),
      stop: vi.fn(async () => {}),
    };
    gate.resolve(handle);
    await flush();
    expect(handle.signal).toHaveBeenCalledWith({ kind: "answer", sdp: "v=0" });
    expect(
      sink.signal({
        type: "stream.engine.signal",
        payload: { sessionId: "engine-1", signal: { kind: "answer", sdp: "v=0" } },
      }),
    ).toBe(true);
    expect(handle.signal).toHaveBeenCalledWith({ kind: "answer", sdp: "v=0" });

    expect(sink.sessionSignal("desktop-1", { kind: "offer", sdp: "v=0" })).toEqual({
      sessionId: "engine-1",
      signal: { kind: "offer", sdp: "v=0" },
    });
    expect(sink.sessionSignal("desktop-unknown", { kind: "offer", sdp: "v=0" })).toBeNull();

    sink.stop("engine-1");
    expect(
      sink.signal({
        type: "stream.engine.signal",
        payload: { sessionId: "engine-1", signal: { kind: "answer", sdp: "v=0" } },
      }),
    ).toBe(false);
  });
});
