import { expect, test } from "vitest";
import {
  NativeVideoRequestSchema,
  NativeVideoResponseSchema,
  NativeVideoEngineBindSchema,
  NativeVideoEngineFrameSchema,
  NativeVideoEngineUnitSchema,
} from "./native-preview-video.js";
const binding = {
  projectId: "project",
  workspaceId: "workspace",
  targetId: "native",
  deviceId: "device",
  sessionId: "session",
  grantId: "grant",
  generation: 1,
  grant: "view",
};
test("native media requires exact binding and forbids remote source selectors", () => {
  const request = { type: "amble.native.video.open", version: 1, requestId: "open", binding };
  expect(NativeVideoRequestSchema.safeParse(request).success).toBe(true);
  expect(
    NativeVideoRequestSchema.safeParse({ ...request, binding: { ...binding, generation: 0 } })
      .success,
  ).toBe(false);
  expect(NativeVideoRequestSchema.safeParse({ ...request, serial: "emulator-5554" }).success).toBe(
    false,
  );
  expect(
    NativeVideoEngineBindSchema.safeParse({
      type: "preview.native.engine.bind.request",
      requestId: "bind",
      sourceId: "s".repeat(32),
      sessionId: "r".repeat(32),
      width: 30,
      height: 60,
      desktopWindowId: 1,
    }).success,
  ).toBe(false);
});
test("opened and denied native responses remain strictly bounded", () => {
  expect(
    NativeVideoResponseSchema.safeParse({
      type: "amble.native.video.opened",
      requestId: "open",
      status: "opened",
      version: 1,
      binding,
      sessionId: "r".repeat(32),
    }).success,
  ).toBe(true);
  expect(
    NativeVideoResponseSchema.safeParse({
      type: "amble.native.video.opened",
      requestId: "open",
      status: "denied",
      code: "PREVIEW_ACCESS_UNAVAILABLE",
    }).success,
  ).toBe(true);
  expect(
    NativeVideoResponseSchema.safeParse({
      type: "amble.native.video.opened",
      requestId: "open",
      status: "opened",
      version: 1,
      binding,
      sessionId: "short",
    }).success,
  ).toBe(false);
});

test("relay mode is explicit and viewers cannot supply TURN or accounting identity", () => {
  const request = {
    type: "amble.native.video.open",
    version: 1,
    requestId: "open",
    binding,
    transport: "relay",
  };
  expect(NativeVideoRequestSchema.safeParse(request).success).toBe(true);
  for (const extra of [
    { transport: "auto" },
    { iceServers: [] },
    { accountId: "owner" },
    { accountingPrincipalId: "owner" },
  ])
    expect(NativeVideoRequestSchema.safeParse({ ...request, ...extra }).success).toBe(false);
});

test("local Android encoded units have bounded exact source and no target selector", () => {
  const unit = {
    type: "preview.native.engine.unit.request",
    requestId: "unit",
    sourceId: "s".repeat(32),
    sessionId: "r".repeat(32),
    sequence: 1,
    codec: "avc1.42e01e",
    format: "annex-b",
    width: 720,
    height: 1280,
    bytesBase64: "AAAAAQVA",
    keyframe: true,
    timestampUs: 1000,
    timestampOrigin: "host-arrival",
    discontinuity: false,
    configurationGeneration: 1,
  };
  expect(NativeVideoEngineUnitSchema.safeParse(unit).success).toBe(true);
  expect(
    NativeVideoEngineUnitSchema.safeParse({ ...unit, width: 1080, height: 2400 }).success,
  ).toBe(true);
  for (const change of [
    { serial: "emulator-5554" },
    { sessionId: "short" },
    { width: 7681 },
    { height: 4321 },
    { width: 2560, height: 2560 },
    { bytesBase64: "!" },
    { timestampOrigin: "guest" },
  ])
    expect(NativeVideoEngineUnitSchema.safeParse({ ...unit, ...change }).success).toBe(false);
});

test("local native source dimensions admit the recorded iPhone viewport before bounded canvas scaling", () => {
  const identity = { requestId: "bind", sourceId: "s".repeat(32), sessionId: "r".repeat(32) };
  for (const viewport of [
    { width: 1206, height: 2622 },
    { width: 2622, height: 1206 },
  ]) {
    expect(
      NativeVideoEngineBindSchema.safeParse({
        type: "preview.native.engine.bind.request",
        ...identity,
        ...viewport,
      }).success,
    ).toBe(true);
    expect(
      NativeVideoEngineFrameSchema.safeParse({
        type: "preview.native.engine.frame.request",
        requestId: identity.requestId,
        sourceId: identity.sourceId,
        sequence: 0,
        pngBase64: "AAAA",
        ...viewport,
      }).success,
    ).toBe(true);
  }
  for (const viewport of [
    { width: 2560, height: 2560 },
    { width: 7681, height: 1 },
    { width: 1, height: 4321 },
  ]) {
    expect(
      NativeVideoEngineBindSchema.safeParse({
        type: "preview.native.engine.bind.request",
        ...identity,
        ...viewport,
      }).success,
    ).toBe(false);
    expect(
      NativeVideoEngineFrameSchema.safeParse({
        type: "preview.native.engine.frame.request",
        requestId: identity.requestId,
        sourceId: identity.sourceId,
        sequence: 0,
        pngBase64: "AAAA",
        ...viewport,
      }).success,
    ).toBe(false);
  }
});
