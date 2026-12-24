/**
 * Turns the H.264 that serve-sim's capture engine emits (https://github.com/EvanBacon/serve-sim,
 * Apache-2.0) into the Annex-B access units the native preview's video channel carries.
 *
 * Each serve-sim chunk is `[u32 length][tag][payload]` where the length covers the tag and payload:
 * tag 1 is the avcC description (SPS/PPS), tag 2 a key frame and tag 3 a delta frame, both as
 * length-prefixed NAL units. Tag 4 is a JPEG seed that this path does not use.
 */
import { performance } from "node:perf_hooks";
import type { AndroidVideoAccessUnit } from "./android-video-access-units.js";

const START_CODE = Buffer.from([0, 0, 0, 1]);
const TAG_DESCRIPTION = 1;
const TAG_KEYFRAME = 2;
const TAG_DELTA = 3;
const MAX_UNIT_BYTES = 4 * 1024 * 1024;
const MAX_NAL_UNITS = 256;

function invalid(): never {
  throw new Error("NATIVE_FRAME_INVALID");
}

interface Description {
  codec: string;
  parameterSets: Buffer;
  lengthSize: number;
  key: string;
}

function parseDescription(avcc: Uint8Array): Description {
  const bytes = Buffer.from(avcc);
  if (bytes.length < 7 || bytes[0] !== 1) invalid();
  const lengthSize = (bytes[4]! & 3) + 1;
  if (lengthSize !== 4 && lengthSize !== 2 && lengthSize !== 1) invalid();
  let offset = 5;
  const sets: Buffer[] = [];
  const read = (count: number) => {
    for (let n = 0; n < count; n++) {
      if (offset + 2 > bytes.length) invalid();
      const size = bytes.readUInt16BE(offset);
      offset += 2;
      if (size < 1 || size > 64 * 1024 || offset + size > bytes.length)
        invalid();
      sets.push(START_CODE, bytes.subarray(offset, offset + size));
      offset += size;
    }
  };
  const spsCount = bytes[offset++]! & 31;
  read(spsCount);
  if (offset >= bytes.length) invalid();
  const ppsCount = bytes[offset++]!;
  read(ppsCount);
  if (spsCount < 1 || ppsCount < 1) invalid();
  const codec = `avc1.${[bytes[1], bytes[2], bytes[3]].map((n) => n!.toString(16).padStart(2, "0")).join("")}`;
  return {
    codec,
    parameterSets: Buffer.concat(sets),
    lengthSize,
    key: bytes.toString("base64"),
  };
}

function annexB(payload: Uint8Array, lengthSize: number): Buffer[] {
  const bytes = Buffer.from(
    payload.buffer,
    payload.byteOffset,
    payload.byteLength,
  );
  const parts: Buffer[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    if (offset + lengthSize > bytes.length || parts.length / 2 >= MAX_NAL_UNITS)
      invalid();
    const size = bytes.readUIntBE(offset, lengthSize);
    offset += lengthSize;
    if (size < 1 || offset + size > bytes.length) invalid();
    parts.push(START_CODE, bytes.subarray(offset, offset + size));
    offset += size;
  }
  if (!parts.length) invalid();
  return parts;
}

/** Stateful converter for one serve-sim subscription. Output is ready for the video channel. */
export function createServeSimVideoUnits(
  options: { nowMicros?: () => number } = {},
) {
  const now = options.nowMicros ?? (() => performance.now() * 1000);
  let description: Description | undefined;
  let admitted = false;
  let generation = 0;
  let sequence = 0;
  let lastTimestamp = -1;
  let discontinuity = true;
  let size = { width: 0, height: 0 };
  return {
    /** Returns the access unit for one chunk, or null for chunks that carry no picture. */
    push(
      chunk: Uint8Array,
      width: number,
      height: number,
    ): AndroidVideoAccessUnit | null {
      if (chunk.length < 6 || chunk.length > MAX_UNIT_BYTES) invalid();
      const view = Buffer.from(
        chunk.buffer,
        chunk.byteOffset,
        chunk.byteLength,
      );
      if (view.readUInt32BE(0) !== chunk.length - 4) invalid();
      const tag = view[4]!;
      const payload = view.subarray(5);
      if (tag === TAG_DESCRIPTION) {
        const next = parseDescription(payload);
        if (!description || description.key !== next.key) {
          generation += 1;
          admitted = false;
          discontinuity = true;
        }
        description = next;
        return null;
      }
      if (tag !== TAG_KEYFRAME && tag !== TAG_DELTA) return null;
      if (!description) return null;
      if (
        !Number.isSafeInteger(width) ||
        !Number.isSafeInteger(height) ||
        width < 1 ||
        height < 1
      )
        invalid();
      if (width !== size.width || height !== size.height) {
        size = { width, height };
        admitted = false;
        discontinuity = true;
      }
      const keyframe = tag === TAG_KEYFRAME;
      // A decoder can only start on a key frame; nothing before the first one is usable.
      if (!keyframe && !admitted) return null;
      const parts = annexB(payload, description.lengthSize);
      const bytes = keyframe
        ? Buffer.concat([description.parameterSets, ...parts])
        : Buffer.concat(parts);
      if (bytes.length > MAX_UNIT_BYTES)
        throw new Error("NATIVE_FRAME_TOO_LARGE");
      admitted = true;
      const timestampUs = Math.max(lastTimestamp + 1, Math.floor(now()));
      lastTimestamp = timestampUs;
      const unit: AndroidVideoAccessUnit = {
        codec: description.codec,
        format: "annex-b",
        width,
        height,
        bytes,
        keyframe,
        sequence: sequence++,
        timestampUs,
        timestampOrigin: "host-arrival",
        discontinuity,
        configurationGeneration: generation,
      };
      discontinuity = false;
      return unit;
    },
  };
}
