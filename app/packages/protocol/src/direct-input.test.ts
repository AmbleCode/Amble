import { describe, expect, test } from "vitest";
import {
  encodeInputProtectedNotice,
  parseInputProtectedNotice,
  StreamHostCapabilitiesSchema,
} from "./remote-desktop.js";
import { StreamEngineDaemonMessageSchema, StreamEngineOpenRequestSchema } from "./stream-engine.js";
import { StreamDesktopOpenRequestSchema, StreamDesktopSessionSchema } from "./whole-desktop.js";

const lease = {
  type: "stream.engine.input.lease",
  sessionId: "engine-1",
  issuedAtMs: 1_000,
  ttlMs: 1_000,
};

describe("direct desktop input wire contract", () => {
  test("a confirmation is bounded to one second and carries when it was checked", () => {
    expect(StreamEngineDaemonMessageSchema.parse(lease)).toEqual(lease);
    expect(StreamEngineDaemonMessageSchema.parse({ ...lease, ttlMs: 0 })).toMatchObject({
      ttlMs: 0,
    });
    for (const bad of [
      { ...lease, ttlMs: 1_001 },
      { ...lease, ttlMs: -1 },
      { ...lease, issuedAtMs: undefined },
    ])
      expect(StreamEngineDaemonMessageSchema.safeParse(bad).success).toBe(false);
  });

  test("every new field is optional, so earlier peers still parse", () => {
    const request = {
      type: "stream.desktop.open.request",
      requestId: "r",
      grant: "desktop-control",
    };
    expect(StreamDesktopOpenRequestSchema.parse(request)).toEqual(request);
    expect(StreamDesktopOpenRequestSchema.parse({ ...request, directInput: true })).toMatchObject({
      directInput: true,
    });
    const session = { sessionId: "s", protocol: "native", grant: "desktop-control" };
    expect(StreamDesktopSessionSchema.parse(session)).toEqual(session);
    expect(StreamHostCapabilitiesSchema.parse({ encoders: ["software"] })).toEqual({
      encoders: ["software"],
    });
    const open = {
      type: "stream.engine.open.request",
      requestId: "r",
      sessionId: "s",
      sourceId: "display",
      grant: "control",
    };
    expect(StreamEngineOpenRequestSchema.parse(open)).toEqual(open);
  });
});

describe("protected window notice", () => {
  test("round trips both states", () => {
    expect(parseInputProtectedNotice(encodeInputProtectedNotice(true))).toBe(true);
    expect(parseInputProtectedNotice(encodeInputProtectedNotice(false))).toBe(false);
  });

  test("ignores anything else a channel could carry", () => {
    for (const bad of [
      "not json",
      "null",
      JSON.stringify({ type: "input-protected" }),
      JSON.stringify({ type: "input-protected", protected: "yes" }),
      JSON.stringify({ type: "other", protected: true }),
      "x".repeat(10_000),
      5,
    ])
      expect(parseInputProtectedNotice(bad)).toBeNull();
  });
});
