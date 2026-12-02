import { Buffer } from "node:buffer";
/** Compile once per private auth value. Scan bytes without decoding binary/media frames. */
export function createAuthReflectionDetector(
  secret: string,
): (data: string | Uint8Array | ArrayBuffer) => boolean {
  const needle = Buffer.from(secret, "utf8");
  const escaped = JSON.stringify(secret).slice(1, -1);
  const escapedNeedle = escaped === secret ? null : Buffer.from(escaped, "utf8");
  return (data) => {
    if (!needle.length) return false;
    if (typeof data === "string")
      return data.includes(secret) || (escapedNeedle !== null && data.includes(escaped));
    // Zero-copy views; Buffer.indexOf uses Node's native byte search instead of allocating a UTF-16 frame.
    const bytes =
      data instanceof Uint8Array
        ? Buffer.from(data.buffer, data.byteOffset, data.byteLength)
        : Buffer.from(data);
    return (
      bytes.indexOf(needle) >= 0 || (escapedNeedle !== null && bytes.indexOf(escapedNeedle) >= 0)
    );
  };
}
