/** Small in-memory fixtures; never writes extracted members to disk. */
import { zlibSync, strToU8 } from "fflate";
import { crc32 } from "./archive-core";
function pngChunk(type: string, data: Uint8Array) {
  const bytes = new Uint8Array(data.length + 12),
    view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(strToU8(type), 4);
  bytes.set(data, 8);
  view.setUint32(bytes.length - 4, crc32(bytes.subarray(4, bytes.length - 4)));
  return bytes;
}
/** Authored red pixel, plus opt-in animation/malformed-raster fixtures. */
export function pngFixture(animated = false, malformedRaster = false) {
  const header = new Uint8Array(13),
    view = new DataView(header.buffer);
  view.setUint32(0, 1);
  view.setUint32(4, 1);
  header[8] = 8;
  header[9] = 6;
  header[10] = malformedRaster ? 1 : 0; // PNG defines compression method zero; one is undecodable.
  const chunks = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk("IHDR", header)];
  if (animated) {
    const animation = new Uint8Array(8);
    new DataView(animation.buffer).setUint32(0, 100000);
    chunks.push(pngChunk("acTL", animation));
  }
  chunks.push(
    pngChunk("IDAT", zlibSync(new Uint8Array([0, 255, 0, 0, 255]))),
    pngChunk("IEND", new Uint8Array()),
  );
  const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
export function tarFixture(
  name = "notes/readme.txt",
  text = "Archive chapter\nSafe text",
  type = "0",
): Uint8Array {
  const encoded = new TextEncoder().encode(text);
  const bytes = new Uint8Array(512 + Math.ceil(encoded.length / 512) * 512 + 1024);
  const put = (offset: number, value: string) => bytes.set(new TextEncoder().encode(value), offset);
  put(0, name);
  put(100, "0000644\0");
  put(108, "0000000\0");
  put(116, "0000000\0");
  put(124, encoded.length.toString(8).padStart(11, "0") + "\0");
  put(136, "00000000000\0");
  put(148, "        ");
  put(156, type);
  put(257, "ustar\0");
  put(263, "00");
  const checksum = bytes.subarray(0, 512).reduce((sum, b) => sum + b, 0);
  put(148, checksum.toString(8).padStart(6, "0") + "\0 ");
  bytes.set(encoded, 512);
  return bytes;
}
