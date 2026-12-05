import { describe, expect, test } from "vitest";
import {
  StreamEngineDaemonMessageSchema,
  StreamEngineHostMessageSchema,
  StreamEngineSnapshotRequestSchema,
  StreamEngineSnapshotResponseSchema,
} from "./stream-engine.js";
import { NATIVE_SNAPSHOT_MAX_BASE64_BYTES, NativeSnapshotResultSchema } from "./whole-desktop.js";
import { StreamHostCapabilitiesSchema } from "./remote-desktop.js";

const request = {
  type: "stream.engine.snapshot.request",
  requestId: "r1",
  sourceId: "screen:0:0",
  authorized: true,
  maxWidth: 1568,
  maxHeight: 980,
  quality: 70,
} as const;

describe("agent snapshot engine messages (ADR-0158)", () => {
  test("a bounded request is accepted by the schema and the daemon-to-engine union", () => {
    expect(StreamEngineSnapshotRequestSchema.parse(request)).toEqual(request);
    expect(StreamEngineDaemonMessageSchema.parse(request)).toEqual(request);
  });

  test("an unauthorized or unbounded request is rejected", () => {
    expect(
      StreamEngineSnapshotRequestSchema.safeParse({ ...request, authorized: false }).success,
    ).toBe(false);
    const { authorized: _omitted, ...withoutAuthority } = request;
    expect(StreamEngineSnapshotRequestSchema.safeParse(withoutAuthority).success).toBe(false);
    for (const patch of [
      { maxWidth: 159 },
      { maxWidth: 4097 },
      { maxHeight: 4097 },
      { quality: 29 },
      { quality: 91 },
      { sourceId: "" },
      { requestId: "x".repeat(201) },
    ]) {
      expect(StreamEngineSnapshotRequestSchema.safeParse({ ...request, ...patch }).success).toBe(
        false,
      );
    }
  });

  test("a snapshot is not a valid host-originated command and a request is not a valid host reply", () => {
    expect(StreamEngineHostMessageSchema.safeParse(request).success).toBe(false);
    const reply = {
      type: "stream.engine.snapshot.response",
      payload: {
        requestId: "r1",
        sourceId: "screen:0:0",
        result: {
          status: "image",
          format: "jpeg",
          base64: "AAAA",
          width: 1568,
          height: 980,
          capturedAtMs: 1,
        },
      },
    };
    expect(StreamEngineSnapshotResponseSchema.parse(reply)).toEqual(reply);
    expect(StreamEngineHostMessageSchema.parse(reply)).toEqual(reply);
    expect(StreamEngineDaemonMessageSchema.safeParse(reply).success).toBe(false);
  });

  test("results are bounded and typed so a bad engine cannot make the daemon buffer without limit", () => {
    const image = {
      status: "image",
      format: "jpeg",
      base64: "A".repeat(NATIVE_SNAPSHOT_MAX_BASE64_BYTES),
      width: 10,
      height: 10,
      capturedAtMs: 0,
    } as const;
    expect(NativeSnapshotResultSchema.safeParse(image).success).toBe(true);
    expect(
      NativeSnapshotResultSchema.safeParse({
        ...image,
        base64: "A".repeat(NATIVE_SNAPSHOT_MAX_BASE64_BYTES + 1),
      }).success,
    ).toBe(false);
    expect(NativeSnapshotResultSchema.safeParse({ ...image, format: "png" }).success).toBe(false);
    expect(NativeSnapshotResultSchema.safeParse({ ...image, width: 0 }).success).toBe(false);
    expect(
      NativeSnapshotResultSchema.safeParse({ status: "unavailable", reason: "permission" }).success,
    ).toBe(true);
    expect(
      NativeSnapshotResultSchema.safeParse({ status: "unavailable", reason: "other" }).success,
    ).toBe(false);
    expect(
      NativeSnapshotResultSchema.safeParse({ status: "denied", code: "STREAM_REVOKED" }).success,
    ).toBe(true);
  });

  test("the capability flag is optional so older engines still parse", () => {
    const base = StreamHostCapabilitiesSchema.shape;
    expect(Object.keys(base)).toContain("nativeSnapshot");
    expect(base.nativeSnapshot.safeParse(undefined).success).toBe(true);
    expect(base.nativeSnapshot.safeParse(true).success).toBe(true);
  });
});
