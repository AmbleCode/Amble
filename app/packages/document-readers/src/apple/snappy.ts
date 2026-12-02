import { APPLE_MAX_EXPANDED_BYTES, ApplePreviewError } from "./errors.js";
import { uint, uintByte, take } from "./iwa-wire.js";
// Independent implementation of the Snappy block specification. Allocation is
// checked against a shared document budget before reading literals or copies.
export function snappy(bytes: Uint8Array, budget: { expanded: number }): Uint8Array {
  const cursor = { bytes, offset: 0 };
  const length = uint(cursor);
  budget.expanded += length;
  if (budget.expanded > APPLE_MAX_EXPANDED_BYTES) throw new ApplePreviewError("APPLE_TOO_LARGE");
  const output = new Uint8Array(length);
  let position = 0;
  while (cursor.offset < bytes.length) {
    const tag = uintByte(cursor),
      kind = tag & 3;
    let size: number,
      distance = 0;
    if (!kind) {
      size = tag >>> 2;
      if (size < 60) size++;
      else {
        const n = size - 59;
        size = 0;
        for (let i = 0; i < n; i++) size += uintByte(cursor) * 2 ** (8 * i);
        size++;
      }
    } else if (kind === 1) {
      size = 4 + ((tag >>> 2) & 7);
      distance = ((tag & 224) << 3) + uintByte(cursor);
    } else {
      size = 1 + (tag >>> 2);
      for (let i = 0; i < (kind === 2 ? 2 : 4); i++) distance += uintByte(cursor) * 2 ** (8 * i);
    }
    if (size > output.length - position) throw new ApplePreviewError("APPLE_LOAD_FAILED");
    if (!kind) {
      output.set(take(cursor, size), position);
      position += size;
    } else {
      if (!distance || distance > position) throw new ApplePreviewError("APPLE_LOAD_FAILED");
      for (let i = 0; i < size; i++) {
        output[position] = output[position - distance];
        position++;
      }
    }
  }
  if (position !== length) throw new ApplePreviewError("APPLE_LOAD_FAILED");
  return output;
}
