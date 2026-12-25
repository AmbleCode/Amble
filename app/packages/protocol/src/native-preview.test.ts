import { expect, test } from "vitest";
import {
  NativePreviewOpenSchema,
  NativePreviewOpenV3Schema,
  NativePreviewOpenAnySchema,
  NativePreviewBindingSchema,
  NativePreviewOpenedSchema,
  NativePreviewOpenedV3Schema,
  NativePreviewOpenedAnySchema,
  NativePreviewFrameSameSchema,
  NativePreviewInputAckSchema,
  NativePreviewInputSchema,
  NativePreviewFrameSchema,
  NATIVE_PREVIEW_CHANNEL_VERSION,
  NATIVE_PREVIEW_FRAME_CHUNK_BYTES,
  NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES,
  NATIVE_PREVIEW_FRAME_V3_CHUNK_BYTES,
  NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES,
  NATIVE_PREVIEW_FRAME_V3_VERSION,
  NATIVE_PREVIEW_MAX_FRAME_BYTES,
  NATIVE_PREVIEW_MAX_FRAME_CHUNKS,
} from "./native-preview.js";

const open = {
  type: "amble.native.open",
  version: NATIVE_PREVIEW_CHANNEL_VERSION,
  credential: "credential",
  target: { workspaceId: "w", scriptName: "preview" },
  targetId: "android:app:debug",
  grant: "view",
};
test("native channel is explicitly versioned and carries no executable or destination", () => {
  expect(NativePreviewOpenSchema.safeParse(open).success).toBe(true);
  for (const change of [
    { version: 1 },
    { version: undefined },
    { targetId: "../other" },
    { credential: "x".repeat(129) },
    { port: 5554 },
    { executable: "adb" },
    { grant: "developer" },
  ])
    expect(NativePreviewOpenSchema.safeParse({ ...open, ...change }).success).toBe(false);
});

test("native text keeps Unicode inside the bounded input envelope", () => {
  for (const text of ["Hello", "你好", "café", "e\u0301", "👩🏽‍💻", "\uF700"]) {
    expect(NativePreviewInputSchema.safeParse({ kind: "text", text }).success).toBe(true);
  }
  expect(NativePreviewInputSchema.safeParse({ kind: "text", text: "a".repeat(4096) }).success).toBe(
    true,
  );
  expect(NativePreviewInputSchema.safeParse({ kind: "text", text: "a".repeat(4097) }).success).toBe(
    false,
  );
  // 4096 UTF-16 units is also the tightest text that can reach 12 KiB UTF-8.
  expect(
    NativePreviewInputSchema.safeParse({ kind: "text", text: "你".repeat(4096) }).success,
  ).toBe(true);
  expect(
    NativePreviewInputSchema.safeParse({ kind: "text", text: "😀".repeat(2048) }).success,
  ).toBe(true);
  expect(
    NativePreviewInputSchema.safeParse({ kind: "text", text: "你".repeat(4097) }).success,
  ).toBe(false);
  expect(
    NativePreviewInputSchema.safeParse({ kind: "text", text: "😀".repeat(2049) }).success,
  ).toBe(false);
  expect(NativePreviewInputSchema.safeParse({ kind: "text", text: "\ud800" }).success).toBe(false);
});

test("native replies require versioned admission and complete replay bindings", () => {
  expect(
    NativePreviewOpenedSchema.safeParse({ type: "amble.native.opened", sessionId: "s" }).success,
  ).toBe(false);
  const binding = { sessionId: "s", grantId: "g", generation: 1, sequence: 0 };
  const ack = { type: "amble.native.input.ack", ...binding };
  const frame = {
    type: "amble.native.frame",
    ...binding,
    width: 100,
    height: 200,
    codec: "png",
    byteLength: NATIVE_PREVIEW_FRAME_CHUNK_BYTES + 1,
    chunkCount: 2,
  };
  expect(NativePreviewInputAckSchema.safeParse(ack).success).toBe(true);
  expect(NativePreviewFrameSchema.safeParse(frame).success).toBe(true);
  for (const key of Object.keys(binding)) {
    expect(NativePreviewInputAckSchema.safeParse({ ...ack, [key]: undefined }).success).toBe(false);
    expect(NativePreviewFrameSchema.safeParse({ ...frame, [key]: undefined }).success).toBe(false);
  }
  expect(NativePreviewFrameSchema.safeParse({ ...frame, codec: "desktop" }).success).toBe(false);
  expect(NativePreviewFrameSchema.safeParse({ ...frame, width: 7681 }).success).toBe(false);
  expect(NativePreviewFrameSchema.safeParse({ ...frame, chunkCount: 0 }).success).toBe(false);
  expect(
    NativePreviewFrameSchema.safeParse({
      ...frame,
      chunkCount: NATIVE_PREVIEW_MAX_FRAME_CHUNKS + 1,
    }).success,
  ).toBe(false);
  expect(NativePreviewFrameSchema.safeParse({ ...frame, byteLength: 0 }).success).toBe(false);
});
test("binding requires the complete device, project and grant identity", () => {
  const binding = {
    projectId: "p",
    workspaceId: "w",
    targetId: "t",
    deviceId: "d",
    sessionId: "s",
    grantId: "g",
    generation: 1,
    grant: "control",
  };
  expect(NativePreviewBindingSchema.safeParse(binding).success).toBe(true);
  for (const key of Object.keys(binding))
    expect(NativePreviewBindingSchema.safeParse({ ...binding, [key]: undefined }).success).toBe(
      false,
    );
  expect(NativePreviewBindingSchema.safeParse({ ...binding, generation: 0 }).success).toBe(false);
});

test("v3 framing keeps the frame budget with fewer, larger chunk records", () => {
  expect(NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES).toBeGreaterThan(
    NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES,
  );
  expect(NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES - NATIVE_PREVIEW_FRAME_V3_CHUNK_BYTES).toBe(
    NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES - NATIVE_PREVIEW_FRAME_CHUNK_BYTES,
  );
  const v2Chunks = Math.ceil(NATIVE_PREVIEW_MAX_FRAME_BYTES / NATIVE_PREVIEW_FRAME_CHUNK_BYTES);
  const v3Chunks = Math.ceil(NATIVE_PREVIEW_MAX_FRAME_BYTES / NATIVE_PREVIEW_FRAME_V3_CHUNK_BYTES);
  expect(v3Chunks).toBeLessThan(v2Chunks);
});

test("v3 open and opened shapes are gated by version and record size", () => {
  const v3Open = { ...open, version: NATIVE_PREVIEW_FRAME_V3_VERSION };
  expect(NativePreviewOpenSchema.safeParse(v3Open).success).toBe(false);
  expect(NativePreviewOpenV3Schema.safeParse(v3Open).success).toBe(true);
  expect(NativePreviewOpenAnySchema.safeParse({ ...v3Open, frameFlow: "v3" }).success).toBe(false);

  const v3Binding = {
    projectId: "p",
    workspaceId: "w",
    targetId: "t",
    deviceId: "d",
    sessionId: "s",
    grantId: "g",
    generation: 1,
    grant: "view",
  };
  const viewport = { width: 400, height: 800 };
  const v3Opened = {
    type: "amble.native.opened",
    version: NATIVE_PREVIEW_FRAME_V3_VERSION,
    binding: v3Binding,
    viewport,
    frameChunkRecordBytes: NATIVE_PREVIEW_FRAME_V3_RECORD_BYTES,
  };
  expect(NativePreviewOpenedV3Schema.safeParse(v3Opened).success).toBe(true);
  expect(
    NativePreviewOpenedV3Schema.safeParse({
      ...v3Opened,
      frameChunkRecordBytes: NATIVE_PREVIEW_FRAME_CHUNK_RECORD_BYTES,
    }).success,
  ).toBe(false);
  expect(
    NativePreviewOpenedAnySchema.safeParse({ ...v3Opened, version: NATIVE_PREVIEW_CHANNEL_VERSION })
      .success,
  ).toBe(false);
});

test("a v3 same-frame reply carries the replay binding but no payload", () => {
  const frameBinding = { sessionId: "s", grantId: "g", generation: 1, sequence: 3 };
  const same = {
    type: "amble.native.frame.same",
    ...frameBinding,
    width: 100,
    height: 200,
    codec: "png",
  };
  expect(NativePreviewFrameSameSchema.safeParse(same).success).toBe(true);
  expect(
    NativePreviewFrameSameSchema.safeParse({ ...same, byteLength: 1, chunkCount: 1 }).success,
  ).toBe(false);
  for (const key of Object.keys(frameBinding))
    expect(NativePreviewFrameSameSchema.safeParse({ ...same, [key]: undefined }).success).toBe(
      false,
    );
});
