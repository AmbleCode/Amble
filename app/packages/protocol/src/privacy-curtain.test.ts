import { expect, test } from "vitest";
import {
  StreamDesktopAvailabilitySchema,
  StreamDesktopPrivacyCurtainResultSchema,
} from "./whole-desktop.js";
import { StreamHostCapabilitiesSchema } from "./remote-desktop.js";
import { StreamEngineDaemonMessageSchema, StreamEngineHostMessageSchema } from "./stream-engine.js";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";

const request = {
  type: "stream.desktop.privacy-curtain.request",
  requestId: "r",
  sessionId: "s",
  action: "engage",
};

test("the request is bounded and accepts only the three named actions", () => {
  for (const action of ["engage", "release", "status"])
    expect(SessionInboundMessageSchema.safeParse({ ...request, action }).success).toBe(true);
  for (const action of ["toggle", "", undefined])
    expect(SessionInboundMessageSchema.safeParse({ ...request, action }).success).toBe(false);
  expect(SessionInboundMessageSchema.safeParse({ ...request, sessionId: "" }).success).toBe(false);
  expect(
    SessionInboundMessageSchema.safeParse({ ...request, requestId: "x".repeat(201) }).success,
  ).toBe(false);
});

test("results carry whether the screen is covered, or a denial with an optional reason", () => {
  expect(
    StreamDesktopPrivacyCurtainResultSchema.parse({ status: "applied", active: true }),
  ).toEqual({
    status: "applied",
    active: true,
  });
  expect(
    StreamDesktopPrivacyCurtainResultSchema.safeParse({
      status: "denied",
      code: "STREAM_INPUT_DENIED",
      reason: "disabled",
    }).success,
  ).toBe(true);
  expect(StreamDesktopPrivacyCurtainResultSchema.safeParse({ status: "applied" }).success).toBe(
    false,
  );
  expect(
    SessionOutboundMessageSchema.safeParse({
      type: "stream.desktop.privacy-curtain.response",
      payload: { requestId: "r", result: { status: "applied", active: false } },
    }).success,
  ).toBe(true);
});

test("old hosts and viewers keep working: the capability is optional and nothing else changed", () => {
  const legacy = StreamDesktopAvailabilitySchema.parse({
    available: true,
    protocol: "native",
    reason: null,
  });
  expect(legacy.privacyCurtain).toBeUndefined();
  expect(
    StreamDesktopAvailabilitySchema.parse({
      available: true,
      protocol: "native",
      reason: null,
      privacyCurtain: true,
    }).privacyCurtain,
  ).toBe(true);
  expect(
    StreamDesktopAvailabilitySchema.safeParse({
      available: true,
      protocol: "native",
      reason: null,
      privacyCurtain: false,
    }).success,
  ).toBe(false);
});

test("the engine bridge carries the cover in both directions and the capability is optional", () => {
  expect(
    StreamEngineDaemonMessageSchema.safeParse({
      type: "stream.engine.privacy-curtain.request",
      requestId: "r",
      action: "release",
    }).success,
  ).toBe(true);
  expect(
    StreamEngineHostMessageSchema.safeParse({
      type: "stream.engine.privacy-curtain.response",
      payload: { requestId: "r", result: { status: "applied", active: true } },
    }).success,
  ).toBe(true);
  expect(
    StreamEngineDaemonMessageSchema.safeParse({
      type: "stream.engine.privacy-curtain.request",
      requestId: "r",
      action: "engage",
      sessionId: "s",
    }).success,
  ).toBe(true);
  const base = { encoders: ["software"] };
  expect(StreamHostCapabilitiesSchema.parse(base).privacyCurtain).toBeUndefined();
  expect(StreamHostCapabilitiesSchema.parse({ ...base, privacyCurtain: true }).privacyCurtain).toBe(
    true,
  );
  expect(StreamHostCapabilitiesSchema.safeParse({ ...base, privacyCurtain: false }).success).toBe(
    false,
  );
});
