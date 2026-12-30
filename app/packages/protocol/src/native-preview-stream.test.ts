import { expect, test } from "vitest";
import {
  createNativePreviewStreamReader,
  encodeNativePreviewStreamRecords,
  NATIVE_PREVIEW_STREAM_MAX_RECORD_BYTES,
  NativePreviewStreamRequestSchema,
  type NativePreviewStreamUnit,
} from "./native-preview-stream.js";

const unit = (size: number, keyframe = true): NativePreviewStreamUnit => ({
  codec: "avc1.42c02a",
  keyframe,
  width: 1179,
  height: 2556,
  timestampUs: 1234.5,
  data: new Uint8Array(size).fill(7),
});
const buffer = (bytes: Uint8Array) => bytes.slice().buffer as ArrayBuffer;

test("several pictures round trip through bounded records", () => {
  const units = [unit(NATIVE_PREVIEW_STREAM_MAX_RECORD_BYTES + 10), unit(3, false)];
  const records = encodeNativePreviewStreamRecords(4, units);
  expect(records.length).toBe(2);
  expect(records.every((r) => r.byteLength <= NATIVE_PREVIEW_STREAM_MAX_RECORD_BYTES)).toBe(true);
  const reader = createNativePreviewStreamReader(4);
  expect(reader.push(buffer(records[0]!))).toBeNull();
  const batch = reader.push(buffer(records[1]!))!;
  expect(batch.units).toEqual(units);
  expect(batch.bytes).toBe(NATIVE_PREVIEW_STREAM_MAX_RECORD_BYTES + 10 + 3 + 40);
});

test("another stream's records are ignored and gaps or oversize are refused", () => {
  const records = encodeNativePreviewStreamRecords(1, [
    unit(NATIVE_PREVIEW_STREAM_MAX_RECORD_BYTES),
  ]);
  expect(createNativePreviewStreamReader(2).push(buffer(records[0]!))).toBeNull();
  expect(() => createNativePreviewStreamReader(1).push(buffer(records[1]!))).toThrow(
    "NATIVE_FRAME_INVALID",
  );
  expect(() => encodeNativePreviewStreamRecords(1, [unit(5 * 1024 * 1024)])).toThrow(
    "NATIVE_FRAME_INVALID",
  );
});

test("stream requests are strict", () => {
  const start = {
    type: "lyre.native.stream.start",
    sessionId: "s",
    grantId: "g",
    generation: 1,
    stream: 1,
  };
  expect(NativePreviewStreamRequestSchema.safeParse(start).success).toBe(true);
  expect(NativePreviewStreamRequestSchema.safeParse({ ...start, grant: "control" }).success).toBe(
    false,
  );
});
