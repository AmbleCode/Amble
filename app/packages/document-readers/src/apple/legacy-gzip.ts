import { Gunzip } from "fflate";
import { APPLE_MAX_EXPANDED_BYTES, ApplePreviewError } from "./errors.js";
import { appleCrc32 } from "./archive.js";
export function expandLegacyGzip(bytes: Uint8Array, budget: { expanded: number }): Uint8Array {
  if (bytes.length < 18) throw new ApplePreviewError("APPLE_LOAD_FAILED");
  const trailer = new DataView(bytes.buffer, bytes.byteOffset + bytes.length - 8, 8);
  const checksum = trailer.getUint32(0, true),
    expectedSize = trailer.getUint32(4, true);
  if (expectedSize + budget.expanded > APPLE_MAX_EXPANDED_BYTES)
    throw new ApplePreviewError("APPLE_TOO_LARGE");
  const chunks: Uint8Array[] = [];
  let size = 0;
  const gzip = new Gunzip((chunk) => {
    size += chunk.length;
    budget.expanded += chunk.length;
    if (budget.expanded > APPLE_MAX_EXPANDED_BYTES) throw new ApplePreviewError("APPLE_TOO_LARGE");
    chunks.push(chunk);
  });
  for (let start = 0; start < bytes.length; start += 256)
    gzip.push(bytes.subarray(start, start + 256), start + 256 >= bytes.length);
  bytes = new Uint8Array(size);
  let position = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, position);
    position += chunk.length;
  }
  if (size !== expectedSize || appleCrc32(bytes) !== checksum)
    throw new ApplePreviewError("APPLE_LOAD_FAILED");

  return bytes;
}
