import { describe, expect, test } from "vitest";
import {
  StreamEngineDaemonMessageSchema,
  StreamEngineHostMessageSchema,
  StreamEngineInputRequestSchema,
  StreamEngineOpenRequestSchema,
  StreamEngineOpenResponseSchema,
  StreamEngineRegisterRequestSchema,
  StreamEngineLaunchRequestSchema,
} from "./stream-engine.js";

describe("stream engine bridge schemas", () => {
  test("privileged launch accepts resolved host context and rejects raw viewer document context", () => {
    const request = {
      type: "stream.engine.launch.request",
      requestId: "launch",
      sourceId: "saved",
    };
    expect(StreamEngineLaunchRequestSchema.parse(request)).toEqual(request);
    const resolvedDocument = {
      projectId: "cad",
      kind: "file",
      projectRoot: "/approved",
      absolutePath: "/approved/a.blend",
    };
    expect(
      StreamEngineLaunchRequestSchema.parse({ ...request, resolvedDocument }).resolvedDocument,
    ).toEqual(resolvedDocument);
    expect(
      StreamEngineLaunchRequestSchema.safeParse({
        ...request,
        document: { projectId: "cad", relativePath: "a.blend" },
      }).success,
    ).toBe(false);
    expect(
      StreamEngineLaunchRequestSchema.safeParse({
        ...request,
        resolvedDocument: { ...resolvedDocument, args: ["--python"] },
      }).success,
    ).toBe(false);
  });
  test("video preference is bounded and absent on previous engine messages", () => {
    const old = {
      type: "stream.engine.open.request",
      requestId: "open",
      sessionId: "session",
      sourceId: "screen",
      grant: "view",
    };
    expect(StreamEngineOpenRequestSchema.parse(old)).not.toHaveProperty("videoPreference");
    expect(
      StreamEngineOpenRequestSchema.parse({ ...old, videoPreference: "motion" }).videoPreference,
    ).toBe("motion");
    expect(
      StreamEngineOpenRequestSchema.safeParse({ ...old, videoPreference: "unsafe" }).success,
    ).toBe(false);
    expect(
      StreamEngineOpenRequestSchema.omit({ videoPreference: true }).parse({
        ...old,
        videoPreference: "motion",
      }),
    ).toEqual(old);
  });
  test("registration carries bounded sources and host capabilities", () => {
    const parsed = StreamEngineRegisterRequestSchema.parse({
      type: "stream.engine.register.request",
      requestId: "register-1",
      sources: [{ sourceId: "unity-game", kind: "unity-project", title: "My Game" }],
      capabilities: { encoders: ["nvenc", "software"], softwareFallback: true },
    });
    expect(parsed.sources).toHaveLength(1);
    expect(parsed.capabilities.encoders).toEqual(["nvenc", "software"]);
  });

  test("open requests keep sources opaque and responses reuse Phase A results", () => {
    expect(
      StreamEngineOpenRequestSchema.safeParse({
        type: "stream.engine.open.request",
        requestId: "open-1",
        sessionId: "engine-1",
        sourceId: "C:/Users/me/project",
        grant: "view",
      }).success,
    ).toBe(false);
    const response = StreamEngineOpenResponseSchema.parse({
      type: "stream.engine.open.response",
      payload: {
        requestId: "open-1",
        sessionId: "engine-1",
        result: { status: "denied", code: "STREAM_UNAVAILABLE" },
      },
    });
    expect(response.payload.result).toEqual({ status: "denied", code: "STREAM_UNAVAILABLE" });
  });

  test("the host union accepts engine-bound messages and refuses daemon commands", () => {
    expect(
      StreamEngineHostMessageSchema.safeParse({
        type: "stream.engine.ended",
        payload: { sessionId: "engine-1", reason: "source-ended" },
      }).success,
    ).toBe(true);
    expect(
      StreamEngineHostMessageSchema.safeParse({
        type: "stream.engine.signal",
        payload: { sessionId: "engine-1", signal: { kind: "offer", sdp: "v=0" } },
      }).success,
    ).toBe(true);
    expect(
      StreamEngineHostMessageSchema.safeParse({
        type: "stream.engine.stop",
        payload: { sessionId: "engine-1" },
      }).success,
    ).toBe(false);
  });

  test("the daemon union accepts commands and refuses engine-bound messages", () => {
    const parsed = StreamEngineDaemonMessageSchema.parse({
      type: "stream.engine.stop",
      payload: { sessionId: "engine-1" },
    });
    expect(parsed.type).toBe("stream.engine.stop");
    expect(
      StreamEngineDaemonMessageSchema.safeParse({
        type: "stream.engine.signal",
        payload: { sessionId: "engine-1", signal: { kind: "answer", sdp: "v=0" } },
      }).success,
    ).toBe(true);
    expect(
      StreamEngineDaemonMessageSchema.safeParse({
        type: "stream.engine.register.request",
        requestId: "register-1",
        sources: [],
        capabilities: { encoders: ["software"] },
      }).success,
    ).toBe(false);
  });
  test("engine create accepts only the explicit automatic marker", () => {
    expect(
      StreamEngineDaemonMessageSchema.safeParse({
        type: "stream.engine.virtual.create.request",
        requestId: "virtual-auto",
        mode: { kind: "automatic" },
      }).success,
    ).toBe(true);
    expect(
      StreamEngineDaemonMessageSchema.safeParse({
        type: "stream.engine.virtual.create.request",
        requestId: "virtual-auto",
        mode: { kind: "automatic", width: 1920 },
      }).success,
    ).toBe(false);
  });
});

test("lock-screen consent is optional, boolean and only valid in daemon commands", () => {
  const legacy = {
    type: "stream.engine.input.request",
    requestId: "input",
    sessionId: "session",
    event: { kind: "key", key: "a" },
  };
  expect(StreamEngineInputRequestSchema.parse(legacy)).not.toHaveProperty("allowLockedDesktop");
  expect(
    StreamEngineInputRequestSchema.parse({ ...legacy, allowLockedDesktop: true }),
  ).toHaveProperty("allowLockedDesktop", true);
  expect(
    StreamEngineInputRequestSchema.safeParse({ ...legacy, allowLockedDesktop: "true" }).success,
  ).toBe(false);
  expect(
    StreamEngineHostMessageSchema.safeParse({ ...legacy, allowLockedDesktop: true }).success,
  ).toBe(false);
  // The previous engine schema strips additive fields; it retains its locked-input refusal.
  expect(
    StreamEngineInputRequestSchema.omit({ allowLockedDesktop: true }).parse({
      ...legacy,
      allowLockedDesktop: true,
    }),
  ).toEqual(legacy);
});
