import { ApplePreviewError } from "./errors.js";
export interface Cursor {
  bytes: Uint8Array;
  offset: number;
}
export function uint(cursor: Cursor): number {
  let value = 0;
  for (let i = 0; i < 10; i++) {
    const byte = cursor.bytes[cursor.offset++];
    if (byte === undefined) throw new ApplePreviewError("APPLE_LOAD_FAILED");
    value += (byte & 127) * 2 ** (i * 7);
    if (!(byte & 128)) {
      if (!Number.isSafeInteger(value)) throw new ApplePreviewError("APPLE_LOAD_FAILED");
      return value;
    }
  }
  throw new ApplePreviewError("APPLE_LOAD_FAILED");
}
export function take(cursor: Cursor, length: number): Uint8Array {
  if (length > cursor.bytes.length - cursor.offset)
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
  const data = cursor.bytes.subarray(cursor.offset, cursor.offset + length);
  cursor.offset += length;
  return data;
}
export function fields(bytes: Uint8Array): Map<number, (number | Uint8Array)[]> {
  const cursor = { bytes, offset: 0 };
  const result = new Map<number, (number | Uint8Array)[]>();
  let count = 0;
  while (cursor.offset < bytes.length) {
    if (++count > 100000) throw new ApplePreviewError("APPLE_TOO_LARGE");
    const key = uint(cursor),
      tag = Math.floor(key / 8),
      wire = key % 8;
    if (!tag || tag > 0x1fffffff) throw new ApplePreviewError("APPLE_LOAD_FAILED");
    let value: number | Uint8Array;
    if (wire === 0) value = uint(cursor);
    else if (wire === 2) value = take(cursor, uint(cursor));
    else if (wire === 1 || wire === 5) value = take(cursor, wire === 1 ? 8 : 4);
    else throw new ApplePreviewError("APPLE_LOAD_FAILED");
    const list = result.get(tag) ?? [];
    list.push(value);
    result.set(tag, list);
  }
  return result;
}

export function uintByte(cursor: Cursor): number {
  const value = cursor.bytes[cursor.offset++];
  if (value === undefined) throw new ApplePreviewError("APPLE_LOAD_FAILED");
  return value;
}
