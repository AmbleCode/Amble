import { createHash } from "node:crypto";
export const LIBARCHIVE_WASM_SHA256 =
  "4fa0babfbd59e4aa00b952e94292d8071332f9eac378b34f1deb5b6cb92ac557";
export const MAXIMUM_PAGES = 2048; // 128 MiB; hard WebAssembly memory ceiling.
export function capArchiveWasm(input) {
  if (createHash("sha256").update(input).digest("hex") !== LIBARCHIVE_WASM_SHA256)
    throw new Error(
      "Unexpected libarchive decoder input hash; re-audit before changing the ceiling.",
    );
  let position = 8,
    found = false;
  const sections = [input.subarray(0, 8)];
  const read = (bytes, cursor) => {
    let value = 0,
      shift = 0,
      byte;
    do {
      if (cursor.offset >= bytes.length || shift > 28) throw new Error("Malformed WASM length");
      byte = bytes[cursor.offset++];
      value |= (byte & 127) << shift;
      shift += 7;
    } while (byte & 128);
    return value >>> 0;
  };
  const write = (value) => {
    const bytes = [];
    do {
      let byte = value & 127;
      value >>>= 7;
      if (value) byte |= 128;
      bytes.push(byte);
    } while (value);
    return Buffer.from(bytes);
  };
  while (position < input.length) {
    const start = position,
      id = input[position++],
      cursor = { offset: position },
      length = read(input, cursor);
    position = cursor.offset + length;
    if (position > input.length) throw new Error("Malformed WASM section");
    if (id !== 5) {
      sections.push(input.subarray(start, position));
      continue;
    }
    if (found) throw new Error("Duplicate WASM memory section");
    found = true;
    const payload = input.subarray(cursor.offset, position),
      memory = { offset: 0 };
    if (read(payload, memory) !== 1 || read(payload, memory) !== 1)
      throw new Error("Unexpected libarchive WASM memory layout");
    const initial = read(payload, memory),
      maximum = read(payload, memory);
    if (memory.offset !== payload.length || initial > MAXIMUM_PAGES || maximum !== 32768)
      throw new Error("Unexpected libarchive WASM memory bounds");
    const replacement = Buffer.concat([write(1), write(1), write(initial), write(MAXIMUM_PAGES)]);
    sections.push(Buffer.from([5]), write(replacement.length), replacement);
  }
  if (!found) throw new Error("Missing WASM memory section");
  const output = Buffer.concat(sections);
  if (!WebAssembly.validate(output)) throw new Error("Capped WASM does not validate");
  return output;
}
