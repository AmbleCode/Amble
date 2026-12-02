import { officeZipDirectory } from "./package-directory.js";
import { OFFICE_LIMITS as limits, OfficeReadError } from "./model.js";

function invalid(): never {
  throw new OfficeReadError("OFFICE_INVALID");
}
function bounded(value: number, max: number) {
  if (value > max) throw new OfficeReadError("OFFICE_LIMIT");
}

function crc32(data: Uint8Array) {
  let crc = -1;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ -1) >>> 0;
}

/** All members are validated; only explicitly selected XML members are inflated. */
export async function readOfficePackage(bytes: Uint8Array, select: (name: string) => boolean) {
  const entries = officeZipDirectory(bytes);
  const { Inflate } = await import("fflate");
  const result = new Map<string, Uint8Array>();
  for (const entry of entries) {
    if (!select(entry.name)) continue;
    const raw = bytes.subarray(entry.offset, entry.offset + entry.compressed);
    let data: Uint8Array;
    if (entry.method === 0) data = raw.slice();
    else {
      const chunks: Uint8Array[] = [];
      let length = 0;
      const stream = new Inflate((chunk) => {
        bounded((length += chunk.length), Math.min(entry.size, limits.memberBytes));
        chunks.push(chunk);
      });
      for (let i = 0; i < raw.length; i += 256)
        stream.push(raw.subarray(i, i + 256), i + 256 >= raw.length);
      if (!raw.length) stream.push(raw, true);
      data = new Uint8Array(length);
      let at = 0;
      for (const chunk of chunks) {
        data.set(chunk, at);
        at += chunk.length;
      }
    }
    if (data.length !== entry.size || crc32(data) !== entry.crc) invalid();
    result.set(entry.name, data);
  }
  return result;
}
