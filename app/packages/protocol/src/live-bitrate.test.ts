import { expect, test } from "vitest";
import { StreamDesktopBitrateRequestSchema, StreamDesktopSessionSchema } from "./whole-desktop.js";
import { StreamBitrateResultSchema } from "./remote-desktop.js";
import { StreamEngineDaemonMessageSchema, StreamEngineHostMessageSchema } from "./stream-engine.js";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";

test("additive request is bounded, Automatic is explicit and old descriptors remain valid", () => {
  const request = {
    type: "stream.desktop.bitrate.request",
    requestId: "r",
    sessionId: "s",
    maxBitrateKbps: null,
  };
  expect(SessionInboundMessageSchema.safeParse(request).success).toBe(true);
  for (const value of [999, 50_001, NaN, 1_000.1, undefined])
    expect(
      StreamDesktopBitrateRequestSchema.safeParse({ ...request, maxBitrateKbps: value }).success,
    ).toBe(false);
  const legacy = StreamDesktopSessionSchema.parse({
    sessionId: "s",
    protocol: "native",
    grant: "desktop-view",
  });
  expect(legacy.liveBitrateUpdate).toBeUndefined();
});

test("both authenticated bridge directions and public result preserve effective ceiling semantics", () => {
  const result = { status: "applied", maxBitrateKbps: 20_000, effectiveMaxBitrateKbps: 8_000 };
  expect(StreamBitrateResultSchema.parse(result)).toEqual(result);
  expect(
    SessionOutboundMessageSchema.safeParse({
      type: "stream.desktop.bitrate.response",
      payload: { requestId: "r", result },
    }).success,
  ).toBe(true);
  expect(
    StreamEngineDaemonMessageSchema.safeParse({
      type: "stream.engine.bitrate.request",
      requestId: "r",
      sessionId: "s",
      maxBitrateKbps: 20_000,
    }).success,
  ).toBe(true);
  expect(
    StreamEngineHostMessageSchema.safeParse({
      type: "stream.engine.bitrate.response",
      payload: { requestId: "r", sessionId: "s", result },
    }).success,
  ).toBe(true);
});
