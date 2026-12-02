/** Preserve the BOM and reject malformed UTF-8 on Hermes as well as browsers. */
export function decodeCapturedSource(bytes: Uint8Array): string {
  if (typeof TextDecoder === "function") {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  }
  // ECMAScript's URI decoder validates UTF-8, including overlong encodings and
  // surrogate sequences. Chunk construction keeps temporary arrays bounded.
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 4096) {
    chunks.push(
      Array.from(
        bytes.subarray(offset, offset + 4096),
        (byte) => `%${byte.toString(16).padStart(2, "0")}`,
      ).join(""),
    );
  }
  return decodeURIComponent(chunks.join(""));
}
