import { readAppleDirectory } from "./archive-directory.js";
import { Unzip, UnzipInflate } from "fflate";
import { APPLE_MAX_EXPANDED_BYTES, ApplePreviewError } from "./errors.js";
const crcTable = new Uint32Array(256).map((_, n) => {
  let value = n;
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value >>> 0;
});
export function appleCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

// All bytes stay in memory. Validate the central directory before handing data to
// the streaming inflater; enforce actual output size as well as declared sizes.
export function appleArchive(
  bytes: Uint8Array,
  budget = { expanded: 0, members: 0 },
): Map<string, Uint8Array> {
  const { declarations, checksums, count } = readAppleDirectory(bytes, budget);
  const result = new Map<string, Uint8Array>();
  let localCount = 0;
  const unzip = new Unzip((file) => {
    localCount++;
    if (!declarations.has(file.name) || result.has(file.name) || localCount > count)
      throw new ApplePreviewError("APPLE_LOAD_FAILED");
    const chunks: Uint8Array[] = [];
    let size = 0;
    let crc = 0xffffffff;
    file.ondata = (error, chunk, final) => {
      if (error) throw new ApplePreviewError("APPLE_LOAD_FAILED");
      size += chunk.length;
      budget.expanded += chunk.length;
      if (budget.expanded > APPLE_MAX_EXPANDED_BYTES || size > declarations.get(file.name)!)
        throw new ApplePreviewError("APPLE_TOO_LARGE");
      chunks.push(chunk);
      for (const byte of chunk) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
      if (final) {
        if (size !== declarations.get(file.name)) throw new ApplePreviewError("APPLE_LOAD_FAILED");
        if ((crc ^ 0xffffffff) >>> 0 !== checksums.get(file.name))
          throw new ApplePreviewError("APPLE_LOAD_FAILED");
        const data = new Uint8Array(size);
        let position = 0;
        for (const part of chunks) {
          data.set(part, position);
          position += part.length;
        }
        result.set(file.name, data);
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  // Small compressed chunks bound transient inflater output before callbacks can
  // enforce the cumulative expansion cap (DEFLATE's maximum ratio is finite).
  for (let start = 0; start < bytes.length; start += 256)
    unzip.push(bytes.subarray(start, start + 256), start + 256 >= bytes.length);
  if (localCount !== count || result.size !== count)
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
  return result;
}
