import { expect, test } from "vitest";
import {
  PreviewRtcEngineDaemonMessageSchema,
  PreviewRtcEngineHostMessageSchema,
  PreviewRtcEngineOpenRequestSchema,
  PreviewRtcOpenRequestSchema,
  PreviewRtcSignalRequestSchema,
  isLanOnlyPreviewRtcSignal,
} from "./preview-rtc.js";

const target = { workspaceId: "workspace-a", scriptName: "web" };

test("RTC engine IPC discriminates host and daemon messages by exact type", () => {
  const register = { type: "preview.rtc.engine.register.request", requestId: "r1" };
  const stop = {
    type: "preview.rtc.engine.stop",
    payload: { sessionId: "session-id-with-enough-length" },
  };
  expect(PreviewRtcEngineHostMessageSchema.safeParse(register).success).toBe(true);
  expect(
    PreviewRtcEngineHostMessageSchema.safeParse({
      type: "preview.rtc.engine.unregister.request",
      requestId: "r1",
    }).success,
  ).toBe(true);
  expect(PreviewRtcEngineDaemonMessageSchema.safeParse(register).success).toBe(false);
  expect(PreviewRtcEngineDaemonMessageSchema.safeParse(stop).success).toBe(true);
  expect(PreviewRtcEngineHostMessageSchema.safeParse(stop).success).toBe(false);
  expect(
    PreviewRtcEngineHostMessageSchema.safeParse({ ...register, type: "unknown" }).success,
  ).toBe(false);
});

test("RTC signaling names only an exact preview target and never accepts a host port", () => {
  expect(
    PreviewRtcOpenRequestSchema.safeParse({
      type: "preview.rtc.open.request",
      requestId: "r1",
      target,
    }).success,
  ).toBe(true);
  expect(
    PreviewRtcOpenRequestSchema.safeParse({
      type: "preview.rtc.open.request",
      requestId: "r1",
      target: { ...target, port: 5173 },
    }).success,
  ).toBe(false);
  expect(
    PreviewRtcEngineOpenRequestSchema.safeParse({
      type: "preview.rtc.engine.open.request",
      requestId: "r1",
      sessionId: "session-id-with-enough-length",
      bindingSecret: "not-a-host-secret",
      target,
      hostIdentity: { serverId: "host", daemonPublicKeyB64: "key" },
    }).success,
  ).toBe(false);
});

test("RTC signaling accepts host ICE only and bounds candidate payload", () => {
  const host = {
    kind: "candidate" as const,
    candidate: "candidate:1 1 udp 1 10.0.0.2 5000 typ host",
  };
  expect(isLanOnlyPreviewRtcSignal(host)).toBe(true);
  expect(
    isLanOnlyPreviewRtcSignal({ kind: "candidate", candidate: `${host.candidate} typ relay` }),
  ).toBe(false);
  expect(
    isLanOnlyPreviewRtcSignal({
      kind: "answer",
      sdp: "v=0\r\na=remote-candidates:1 198.51.100.2 5000\r\n",
    }),
  ).toBe(false);
  expect(
    isLanOnlyPreviewRtcSignal({
      kind: "candidate",
      candidate: "candidate:1 1 udp 1 198.51.100.2 5000 typ srflx",
    }),
  ).toBe(false);
  expect(
    isLanOnlyPreviewRtcSignal({
      kind: "answer",
      sdp: "v=0\r\na=candidate:1 1 udp 1 198.51.100.2 5000 typ relay\r\n",
    }),
  ).toBe(false);
  expect(
    PreviewRtcSignalRequestSchema.safeParse({
      type: "preview.rtc.signal.request",
      requestId: "r2",
      sessionId: "session-id-with-enough-length",
      signal: { ...host, candidate: "x".repeat(4097) },
    }).success,
  ).toBe(false);
});

test("paid relay signal policy accepts bounded ICE types without changing LAN", async () => {
  const { isPreviewRtcSignalAllowed } = await import("./preview-rtc.js");
  for (const type of ["host", "srflx", "prflx", "relay"]) {
    const signal = {
      kind: "candidate" as const,
      candidate: `candidate:1 1 UDP 1 1.2.3.4 123 typ ${type}`,
    };
    expect(isPreviewRtcSignalAllowed(signal, "relay")).toBe(true);
    expect(isPreviewRtcSignalAllowed(signal)).toBe(type === "host");
  }
  expect(
    isPreviewRtcSignalAllowed({ kind: "candidate", candidate: "candidate:1 typ bogus" }, "relay"),
  ).toBe(false);
  expect(
    isPreviewRtcSignalAllowed({ kind: "offer", sdp: "a=remote-candidates:1 1.2.3.4 5" }, "relay"),
  ).toBe(false);
});
