import { z } from "zod";

/**
 * Live H.264 on the authenticated native preview channel (ADR-0431). The viewer asks, the host
 * pushes, and every picture is sent under the same lease and grant checks as a screenshot.
 * Only a session opened with NATIVE_PREVIEW_VIDEO_VERSION may send these messages.
 */
const Id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/u);
const Counter = z.number().int().nonnegative().max(0xffffffff);
const Binding = {
  sessionId: Id,
  grantId: Id,
  generation: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  /** Names one stream; records of a stopped stream carry its older number. */
  stream: Counter,
};

export const NativePreviewStreamRequestSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("lyre.native.stream.start"),
      ...Binding,
      /** Longest side the viewer can show, so the host need not send more. */
      maxDimension: z.number().int().min(240).max(7680).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("lyre.native.stream.ack"),
      ...Binding,
      /** Record payload bytes the viewer has finished with. */
      bytes: z
        .number()
        .int()
        .min(1)
        .max(64 * 1024 * 1024),
    })
    .strict(),
  z.object({ type: z.literal("lyre.native.stream.stop"), ...Binding }).strict(),
]);
export type NativePreviewStreamRequest = z.infer<typeof NativePreviewStreamRequestSchema>;

/** `unavailable` and `ended` leave the session and its screenshots as they were. */
export const NativePreviewStreamStateSchema = z
  .object({
    type: z.literal("lyre.native.stream.state"),
    ...Binding,
    state: z.enum(["started", "unavailable", "ended"]),
  })
  .strict();
export type NativePreviewStreamState = z.infer<typeof NativePreviewStreamStateSchema>;

/** One picture: Annex-B H.264, key pictures carrying their parameter sets. */
export interface NativePreviewStreamUnit {
  codec: string;
  keyframe: boolean;
  width: number;
  height: number;
  timestampUs: number;
  data: Uint8Array;
}

const MAGIC = 0x4c595256; // "LYRV"
const RECORD_HEADER_BYTES = 12;
export const NATIVE_PREVIEW_STREAM_UNIT_HEADER_BYTES = 20;
const UNIT_HEADER_BYTES = NATIVE_PREVIEW_STREAM_UNIT_HEADER_BYTES;
/** The direct route carries at most 64 KiB in one message, its own header included. */
export const NATIVE_PREVIEW_STREAM_MAX_RECORD_BYTES = 60 * 1024;
export const NATIVE_PREVIEW_STREAM_MAX_BATCH_BYTES = 4 * 1024 * 1024;
const MAX_BATCH_UNITS = 240;

function invalid(): never {
  throw new Error("NATIVE_FRAME_INVALID");
}

/**
 * Packs whole pictures into as few transport messages as possible, so a slow route can send
 * several pictures for the message cost of one.
 */
export function encodeNativePreviewStreamRecords(
  stream: number,
  units: readonly NativePreviewStreamUnit[],
): Uint8Array[] {
  if (!units.length || units.length > MAX_BATCH_UNITS) invalid();
  const total = units.reduce((sum, unit) => sum + UNIT_HEADER_BYTES + unit.data.byteLength, 0);
  if (total > NATIVE_PREVIEW_STREAM_MAX_BATCH_BYTES) invalid();
  const payload = new Uint8Array(total);
  const view = new DataView(payload.buffer);
  let offset = 0;
  for (const unit of units) {
    const profile = /^avc1\.([0-9a-f]{6})$/i.exec(unit.codec)?.[1];
    if (!profile || unit.data.byteLength < 1) invalid();
    view.setUint32(offset, unit.data.byteLength);
    view.setUint32(offset + 4, (parseInt(profile, 16) << 8) + (unit.keyframe ? 1 : 0), false);
    view.setUint16(offset + 8, unit.width);
    view.setUint16(offset + 10, unit.height);
    view.setFloat64(offset + 12, unit.timestampUs);
    payload.set(unit.data, offset + UNIT_HEADER_BYTES);
    offset += UNIT_HEADER_BYTES + unit.data.byteLength;
  }
  const chunk = NATIVE_PREVIEW_STREAM_MAX_RECORD_BYTES - RECORD_HEADER_BYTES;
  const count = Math.ceil(total / chunk);
  return Array.from({ length: count }, (_, index) => {
    const part = payload.subarray(index * chunk, (index + 1) * chunk);
    const record = new Uint8Array(RECORD_HEADER_BYTES + part.byteLength);
    const header = new DataView(record.buffer);
    header.setUint32(0, MAGIC);
    header.setUint32(4, stream);
    header.setUint16(8, index);
    header.setUint16(10, count);
    record.set(part, RECORD_HEADER_BYTES);
    return record;
  });
}

export function isNativePreviewStreamRecord(data: ArrayBuffer): boolean {
  return data.byteLength >= RECORD_HEADER_BYTES && new DataView(data).getUint32(0) === MAGIC;
}

function decodeUnits(payload: Uint8Array): NativePreviewStreamUnit[] {
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const units: NativePreviewStreamUnit[] = [];
  let offset = 0;
  while (offset < payload.byteLength) {
    if (offset + UNIT_HEADER_BYTES > payload.byteLength || units.length >= MAX_BATCH_UNITS)
      invalid();
    const length = view.getUint32(offset);
    const flags = view.getUint32(offset + 4);
    const width = view.getUint16(offset + 8);
    const height = view.getUint16(offset + 10);
    const timestampUs = view.getFloat64(offset + 12);
    const start = offset + UNIT_HEADER_BYTES;
    if (length < 1 || start + length > payload.byteLength) invalid();
    if (width < 1 || width > 7680 || height < 1 || height > 7680) invalid();
    if (!Number.isFinite(timestampUs) || timestampUs < 0) invalid();
    units.push({
      codec: `avc1.${(flags >>> 8).toString(16).padStart(6, "0")}`,
      keyframe: (flags & 1) === 1,
      width,
      height,
      timestampUs,
      data: payload.slice(start, start + length),
    });
    offset = start + length;
  }
  return units;
}

/** Reassembles one stream's records; a gap or a foreign stream number is refused. */
export function createNativePreviewStreamReader(stream: number) {
  let parts: Uint8Array[] = [];
  let count = 0;
  let size = 0;
  return {
    /** `bytes` is what the viewer acknowledges once it is done with `units`. */
    push(data: ArrayBuffer): { units: NativePreviewStreamUnit[]; bytes: number } | null {
      if (!isNativePreviewStreamRecord(data)) invalid();
      if (data.byteLength > NATIVE_PREVIEW_STREAM_MAX_RECORD_BYTES) invalid();
      const view = new DataView(data);
      if (view.getUint32(4) !== stream) return null;
      const index = view.getUint16(8);
      const total = view.getUint16(10);
      if (index !== parts.length || total < 1 || (index > 0 && total !== count)) invalid();
      count = total;
      const part = new Uint8Array(data.slice(RECORD_HEADER_BYTES));
      size += part.byteLength;
      if (size > NATIVE_PREVIEW_STREAM_MAX_BATCH_BYTES) invalid();
      parts.push(part);
      if (parts.length !== count) return null;
      const payload = new Uint8Array(size);
      let offset = 0;
      for (const piece of parts) {
        payload.set(piece, offset);
        offset += piece.byteLength;
      }
      const bytes = size;
      parts = [];
      size = 0;
      return { units: decodeUnits(payload), bytes };
    },
  };
}
