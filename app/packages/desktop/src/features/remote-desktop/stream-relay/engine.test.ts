import { describe, expect, test, vi } from "vitest";
import type { StreamCaptureHandle, StreamCapturePipeline, StreamCaptureStart } from "./engine.js";
import { DesktopStreamEngine } from "./engine.js";
import type {
  StreamHostCapabilities,
  StreamIceServer,
  StreamSource,
} from "@getpaseo/protocol/remote-desktop";

const SOURCE: StreamSource = { sourceId: "scr-abc123", kind: "command", title: "Display" };
const SIBLING = "win-def456";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function rig(capabilities?: StreamHostCapabilities, iceServers?: readonly StreamIceServer[]) {
  const gate = deferred<StreamCaptureHandle>();
  const starts: StreamCaptureStart[] = [];
  const stopped: string[] = [];
  const retired: Array<{ sessionId: string; reason: string }> = [];
  const signals: Array<{ sessionId: string; kind: string }> = [];
  const pipeline: StreamCapturePipeline = {
    start: vi.fn((input: StreamCaptureStart) => {
      starts.push(input);
      return gate.promise;
    }),
  };
  const engine = new DesktopStreamEngine({
    directory: {
      list: () => [{ ...SOURCE }],
      has: (sourceId) => sourceId === SOURCE.sourceId,
    },
    capabilities: capabilities ?? { encoders: ["nvenc", "software"], softwareFallback: true },
    ...(iceServers !== undefined ? { iceServers } : {}),
    pipeline,
    onSessionRetired: (sessionId, reason) => retired.push({ sessionId, reason }),
    onSessionSignal: (sessionId, signal) => signals.push({ sessionId, kind: signal.kind }),
  });
  const handleFor = (sessionId: string): StreamCaptureHandle => ({
    applyInput: vi.fn(() => ({ status: "accepted" as const })),
    signal: vi.fn(() => true),
    stop: vi.fn(async () => {
      stopped.push(sessionId);
    }),
  });
  return { engine, starts, gate, stopped, handleFor, retired, signals };
}

function open(
  engine: DesktopStreamEngine,
  input?: { grant?: "view" | "control"; sourceId?: string },
) {
  return engine.openSession({
    deviceId: "device-a",
    paired: true,
    sourceId: input?.sourceId ?? SOURCE.sourceId,
    grant: input?.grant ?? "control",
  });
}

describe("DesktopStreamEngine admission", () => {
  test.each([30, 60, 120])(
    "automatic motion respects the host frame-rate ceiling (%s)",
    async (ceiling) => {
      const { engine, starts } = rig({
        encoders: ["software"],
        videoPreferences: ["detail", "motion"],
        maxFrameRate: ceiling,
      });
      engine.openSession({
        deviceId: "device",
        paired: true,
        sourceId: SOURCE.sourceId,
        grant: "view",
        videoPreference: "motion",
      });
      await flush();
      expect(starts[0]?.maxFrameRate).toBe(Math.min(60, ceiling));
      engine.close();
    },
  );
  test.each([false, true])(
    "capture honors motion only with host support (%s)",
    async (supported) => {
      const { engine, starts } = rig({
        encoders: ["software"],
        ...(supported ? { videoPreferences: ["detail", "motion"] } : {}),
      });
      const result = engine.openSession({
        deviceId: "device",
        paired: true,
        sourceId: SOURCE.sourceId,
        grant: "view",
        videoPreference: "motion",
        maxFrameRate: 30,
      });
      expect(result.status).toBe("opened");
      await flush();
      expect(starts[0]?.videoPreference).toBe(supported ? "motion" : undefined);
      expect(starts[0]?.maxFrameRate).toBe(30);
      engine.close();
    },
  );
  test("captures two screen sources independently and stops only the selected session", async () => {
    const sources = [
      { ...SOURCE, sourceId: "screen-1" },
      { ...SOURCE, sourceId: "screen-2" },
    ];
    const starts: StreamCaptureStart[] = [];
    const stopped: string[] = [];
    const engine = new DesktopStreamEngine({
      directory: {
        list: () => sources,
        has: (sourceId) => sources.some((source) => source.sourceId === sourceId),
      },
      capabilities: { encoders: ["software"], softwareFallback: true },
      pipeline: {
        start: async (input) => {
          starts.push(input);
          return {
            applyInput: () => ({ status: "accepted" as const }),
            signal: () => true,
            stop: async () => {
              stopped.push(input.sessionId);
            },
          };
        },
      },
    });
    const first = open(engine, { sourceId: "screen-1" });
    const second = open(engine, { sourceId: "screen-2" });
    if (first.status !== "opened" || second.status !== "opened")
      throw new Error("screens did not open");
    await flush();
    expect(starts.map((start) => start.sourceId)).toEqual(["screen-1", "screen-2"]);
    engine.closeSession(first.session.sessionId);
    await flush();
    expect(stopped).toEqual([first.session.sessionId]);
    expect(engine.getSession(second.session.sessionId)).not.toBeNull();
    await engine.close();
  });
  test("source-bound pointer space does not advertise Linux portal input for physical screens", async () => {
    const engine = new DesktopStreamEngine({
      directory: {
        list: () => [SOURCE, { ...SOURCE, sourceId: "portal-screen" }],
        has: (sourceId) => sourceId === SOURCE.sourceId || sourceId === "portal-screen",
      },
      capabilities: { encoders: ["software"], softwareFallback: true },
      pointerSpaceForSource: (sourceId) =>
        sourceId === "portal-screen" ? "normalized" : undefined,
      pipeline: {
        start: async () => ({
          applyInput: () => ({ status: "denied", code: "STREAM_UNAVAILABLE" }),
          signal: () => false,
          stop: async () => undefined,
        }),
      },
    });
    const physical = open(engine);
    const portal = open(engine, { sourceId: "portal-screen" });
    expect(physical.status === "opened" && physical.session.pointerSpace).toBeFalsy();
    expect(portal.status === "opened" && portal.session.pointerSpace).toBe("normalized");
    await engine.close();
  });

  test("opened sessions carry an opaque transport token and start capture", async () => {
    const { engine, starts } = rig();
    const outcome = open(engine);
    expect(outcome).toMatchObject({
      status: "opened",
      session: { sourceId: SOURCE.sourceId },
    });
    if (outcome.status !== "opened") throw new Error("expected opened");
    expect(outcome.session.transport).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(outcome.session.transport).not.toContain("/");
    await flush();
    expect(starts).toHaveLength(1);
    expect(starts[0]!.sessionId).toBe(outcome.session.sessionId);
    await engine.close();
  });

  test("unpaired, revoked, sibling and unsupported-encoder requests fail closed", async () => {
    const { engine } = rig();
    expect(
      engine.openSession({
        deviceId: "device-a",
        paired: false,
        sourceId: SOURCE.sourceId,
        grant: "view",
      }),
    ).toEqual({ status: "denied", code: "STREAM_PAIRING_REQUIRED" });
    expect(open(engine, { sourceId: SIBLING })).toEqual({
      status: "denied",
      code: "STREAM_SIBLING_DENIED",
    });
    expect(
      engine.openSession({
        deviceId: "device-a",
        paired: true,
        sourceId: SOURCE.sourceId,
        grant: "view",
        requestedEncoder: "vaapi",
      }),
    ).toEqual({ status: "denied", code: "STREAM_ENCODER_UNSUPPORTED" });
    engine.revokeDevice("device-a");
    expect(open(engine)).toEqual({ status: "denied", code: "STREAM_REVOKED" });
  });

  test("clamps requested caps to the advertised host maximum", async () => {
    const { engine, starts } = rig({
      encoders: ["nvenc"],
      maxWidth: 1280,
      maxHeight: 720,
      maxFrameRate: 60,
    });
    const outcome = engine.openSession({
      deviceId: "device-a",
      paired: true,
      sourceId: SOURCE.sourceId,
      grant: "view",
      maxWidth: 1920,
      maxHeight: 400,
      maxBitrateKbps: 500_000,
      maxFrameRate: 120,
    });
    expect(outcome.status).toBe("opened");
    await flush();
    expect(starts[0]).toMatchObject({
      maxWidth: 1280,
      maxHeight: 400,
      maxBitrateKbps: 200_000,
      maxFrameRate: 60,
    });
    await engine.close();
  });

  test("omits caps the viewer never asked for", async () => {
    const { engine, starts } = rig({ encoders: ["nvenc"], maxWidth: 1280, maxHeight: 720 });
    open(engine);
    await flush();
    expect(starts[0]).not.toHaveProperty("maxWidth");
    expect(starts[0]).not.toHaveProperty("maxHeight");
    expect(starts[0]).not.toHaveProperty("maxBitrateKbps");
    await engine.close();
  });

  test("publishes the pointer space and ICE servers with opened sessions", async () => {
    const iceServers: StreamIceServer[] = [
      { urls: "turn:relay.example", username: "user", credential: "secret" },
    ];
    const { engine, starts } = rig({ encoders: ["nvenc"], pointerSpace: "normalized" }, iceServers);
    const outcome = open(engine);
    if (outcome.status !== "opened") throw new Error("expected opened");
    expect(outcome.session.pointerSpace).toBe("normalized");
    expect(outcome.session.iceServers).toEqual(iceServers);
    expect(engine.getSession(outcome.session.sessionId)?.pointerSpace).toBe("normalized");
    await flush();
    expect(starts[0]!.iceServers).toEqual(iceServers);
    await engine.close();
  });

  test("omits pointer space and ICE servers when the host has none", async () => {
    const { engine } = rig({ encoders: ["nvenc"] });
    const outcome = open(engine);
    if (outcome.status !== "opened") throw new Error("expected opened");
    expect(outcome.session).not.toHaveProperty("pointerSpace");
    expect(outcome.session).not.toHaveProperty("iceServers");
    await engine.close();
  });

  test("a failed capture start retires the session instead of faking media", async () => {
    const { engine, gate, retired } = rig();
    const outcome = open(engine);
    if (outcome.status !== "opened") throw new Error("expected opened");
    gate.reject(new Error("capture failed"));
    await flush();
    expect(engine.getSession(outcome.session.sessionId)).toBeNull();
    expect(engine.sessionOwner(outcome.session.sessionId)).toBeNull();
    expect(retired).toEqual([{ sessionId: outcome.session.sessionId, reason: "capture-error" }]);
    await engine.close();
  });

  test("capture ending on its own retires the session and stops the handle", async () => {
    const { engine, gate, handleFor, starts, stopped, retired } = rig();
    const outcome = open(engine);
    if (outcome.status !== "opened") throw new Error("expected opened");
    gate.resolve(handleFor(outcome.session.sessionId));
    await flush();
    starts[0]!.onEnded("source-ended");
    await flush();
    expect(engine.getSession(outcome.session.sessionId)).toBeNull();
    expect(stopped).toEqual([outcome.session.sessionId]);
    expect(retired).toEqual([{ sessionId: outcome.session.sessionId, reason: "source-ended" }]);
  });
});

describe("DesktopStreamEngine input and teardown", () => {
  test("view sessions never accept input even after capture starts", async () => {
    const { engine, gate, handleFor } = rig();
    const view = open(engine, { grant: "view" });
    if (view.status !== "opened") throw new Error("expected opened");
    gate.resolve(handleFor(view.session.sessionId));
    await flush();
    expect(engine.sendInput(view.session.sessionId, { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
    });
    await engine.close();
  });

  test("control input waits for the capture handle and then forwards", async () => {
    const { engine, gate, handleFor } = rig();
    const outcome = open(engine, { grant: "control" });
    if (outcome.status !== "opened") throw new Error("expected opened");
    expect(engine.sendInput(outcome.session.sessionId, { kind: "key", key: "a" })).toEqual({
      status: "denied",
      code: "STREAM_UNAVAILABLE",
    });
    const handle = handleFor(outcome.session.sessionId);
    gate.resolve(handle);
    await flush();
    expect(engine.sendInput(outcome.session.sessionId, { kind: "key", key: "a" })).toEqual({
      status: "accepted",
    });
    expect(handle.applyInput).toHaveBeenCalledWith({ kind: "key", key: "a" });
    await engine.close();
  });

  test("signals received before input readiness flush to capture, then forward normally", async () => {
    const { engine, gate, handleFor, starts, signals } = rig();
    const outcome = open(engine);
    if (outcome.status !== "opened") throw new Error("expected opened");
    expect(engine.signalSession(outcome.session.sessionId, { kind: "answer", sdp: "early" })).toBe(
      true,
    );

    const handle = handleFor(outcome.session.sessionId);
    gate.resolve(handle);
    await flush();
    expect(handle.signal).toHaveBeenCalledWith({ kind: "answer", sdp: "early" });
    expect(engine.signalSession(outcome.session.sessionId, { kind: "answer", sdp: "v=0" })).toBe(
      true,
    );
    expect(handle.signal).toHaveBeenCalledWith({ kind: "answer", sdp: "v=0" });

    starts[0]!.onSignal({ kind: "offer", sdp: "v=0" });
    expect(signals).toEqual([{ sessionId: outcome.session.sessionId, kind: "offer" }]);

    engine.revokeDevice("device-a");
    expect(engine.signalSession(outcome.session.sessionId, { kind: "answer", sdp: "v=0" })).toBe(
      false,
    );
  });

  test("revoking a device stops its capture and closes its sessions", async () => {
    const { engine, gate, handleFor, stopped } = rig();
    const outcome = open(engine);
    if (outcome.status !== "opened") throw new Error("expected opened");
    gate.resolve(handleFor(outcome.session.sessionId));
    await flush();
    engine.revokeDevice("device-a");
    await flush();
    expect(stopped).toEqual([outcome.session.sessionId]);
    expect(engine.getSession(outcome.session.sessionId)).toBeNull();
  });

  test("closing an unstarted session stops the pipeline when it eventually starts", async () => {
    const { engine, gate, handleFor, stopped } = rig();
    const outcome = open(engine);
    if (outcome.status !== "opened") throw new Error("expected opened");
    engine.closeSession(outcome.session.sessionId);
    const handle = handleFor(outcome.session.sessionId);
    gate.resolve(handle);
    await flush();
    expect(stopped).toEqual([outcome.session.sessionId]);
    expect(engine.getSession(outcome.session.sessionId)).toBeNull();
  });

  test("engine close stops every capture and refuses new sessions", async () => {
    const { engine, gate, handleFor, stopped, retired } = rig();
    const outcome = open(engine);
    if (outcome.status !== "opened") throw new Error("expected opened");
    gate.resolve(handleFor(outcome.session.sessionId));
    await flush();
    await engine.close();
    expect(stopped).toEqual([outcome.session.sessionId]);
    expect(retired).toEqual([{ sessionId: outcome.session.sessionId, reason: "stopped" }]);
    expect(open(engine)).toEqual({ status: "denied", code: "STREAM_UNAVAILABLE" });
  });

  test("a daemon stop retires through the engine callback for the sink to dedupe", async () => {
    const { engine, gate, handleFor, retired } = rig();
    const outcome = open(engine);
    if (outcome.status !== "opened") throw new Error("expected opened");
    gate.resolve(handleFor(outcome.session.sessionId));
    await flush();
    engine.closeSession(outcome.session.sessionId);
    await flush();
    expect(retired).toEqual([{ sessionId: outcome.session.sessionId, reason: "stopped" }]);
  });
});

describe("measured encoder", () => {
  test("is absent until Chromium names one, then reported without changing the request list", () => {
    const { engine } = rig({ encoders: ["software"], softwareFallback: true });
    expect(engine.getCapabilities().measuredEncoder).toBeUndefined();
    engine.noteMeasuredEncoder("hardware");
    expect(engine.getCapabilities()).toMatchObject({
      encoders: ["software"],
      measuredEncoder: "hardware",
    });
    engine.noteMeasuredEncoder("software");
    expect(engine.getCapabilities().measuredEncoder).toBe("software");
  });
});
