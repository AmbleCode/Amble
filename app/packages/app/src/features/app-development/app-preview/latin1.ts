// Preview headers and handshake lines arrive as opaque bytes that must survive
// round-tripping, so they are decoded as ISO-8859-1: each byte maps to the code
// point of the same value. Hermes' TextDecoder implements no single-byte label,
// and `iso-8859-1` throws "Unknown encoding" there at construction time, so the
// mapping is explicit instead of delegated to the runtime's encoding table.
const CHUNK_SIZE = 0x2000;

export function decodeLatin1(bytes: Uint8Array): string {
  let text = '';
  for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
    // Chunked because a single call would exceed the engine's argument limit.
    text += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK_SIZE));
  }
  return text;
}
