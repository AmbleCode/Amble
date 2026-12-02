import { describe, expect, it } from "vitest";
import {
  SongTrackingRequestSchema,
  SongTrackingSchema,
  SongTrackingSessionRequestSchema,
  SongTrackingSessionResponseSchema,
} from "./song-tracking.js";

const input = {
  botId: "agent-1",
  title: "Stock",
  url: "https://shop.example.com/item",
  condition: { kind: "change" },
  intervalMinutes: 60,
};

describe("song tracking schemas", () => {
  it("accepts the three conditions", () => {
    for (const condition of [
      { kind: "change" },
      { kind: "contains", text: "In stock" },
      { kind: "price", below: 10 },
    ])
      expect(
        SongTrackingRequestSchema.safeParse({
          action: "create",
          tracking: { ...input, condition },
        }).success,
      ).toBe(true);
  });
  it("keeps the 15 minute floor and offers no default interval", () => {
    const create = (intervalMinutes?: number) =>
      SongTrackingRequestSchema.safeParse({
        action: "create",
        tracking: { ...input, intervalMinutes },
      }).success;
    expect(create(14)).toBe(false);
    expect(create(15)).toBe(true);
    expect(create(10081)).toBe(false);
    expect(create(1.5)).toBe(false);
    expect(create(undefined)).toBe(false);
  });
  it("refuses empty conditions and nonpositive prices", () => {
    const create = (condition: unknown) =>
      SongTrackingRequestSchema.safeParse({
        action: "create",
        tracking: { ...input, condition },
      }).success;
    expect(create({ kind: "contains", text: "   " })).toBe(false);
    expect(create({ kind: "price", below: 0 })).toBe(false);
    expect(create({ kind: "price", below: -1 })).toBe(false);
    expect(create({ kind: "click" })).toBe(false);
  });
  it("has no field that could carry a credential", () => {
    for (const field of ["password", "cookie", "token", "headers", "username", "credentials"]) {
      expect(
        SongTrackingRequestSchema.safeParse({
          action: "create",
          tracking: { ...input, [field]: "x" },
        }).success,
        field,
      ).toBe(false);
    }
    expect(Object.keys(SongTrackingSchema.shape)).not.toContain("password");
  });
  it("rejects unknown actions and extra fields", () => {
    expect(SongTrackingRequestSchema.safeParse({ action: "run_script", id: "a" }).success).toBe(
      false,
    );
    expect(
      SongTrackingRequestSchema.safeParse({ action: "check", id: "a", force: 1 }).success,
    ).toBe(false);
    expect(SongTrackingRequestSchema.safeParse({ action: "remove", id: "../x" }).success).toBe(
      false,
    );
  });
  it("wraps the request and response messages", () => {
    expect(
      SongTrackingSessionRequestSchema.safeParse({
        type: "song.tracking.request",
        requestId: "r1",
        request: { action: "list" },
      }).success,
    ).toBe(true);
    expect(
      SongTrackingSessionResponseSchema.safeParse({
        type: "song.tracking.response",
        payload: { requestId: "r1", result: null, error: "SONG_TRACKING_DENIED" },
      }).success,
    ).toBe(true);
    expect(
      SongTrackingSessionResponseSchema.safeParse({
        type: "song.tracking.response",
        payload: { requestId: "r1", result: null, error: "OTHER" },
      }).success,
    ).toBe(false);
  });
});
