// Small deterministic codecs avoid relying on native TextDecoder's optional legacy encodings.
const cp1252 = [
  0x20ac, 0x81, 0x201a, 0x192, 0x201e, 0x2026, 0x2020, 0x2021, 0x2c6, 0x2030, 0x160, 0x2039, 0x152,
  0x8d, 0x17d, 0x8f, 0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x2dc, 0x2122,
  0x161, 0x203a, 0x153, 0x9d, 0x17e, 0x178,
];
export function decodeSingleByte(bytes: Uint8Array, word = false) {
  const parts: string[] = [];
  for (let at = 0; at < bytes.length; at += 4096) {
    const codes = Array.from(bytes.subarray(at, at + 4096), (byte) => {
      if (byte < 0x80 || byte > 0x9f || (word && [0x80, 0x8e, 0x9e].includes(byte))) return byte;
      return cp1252[byte - 0x80];
    });
    parts.push(String.fromCharCode(...codes));
  }
  return parts.join("");
}
export function decodeUtf16(bytes: Uint8Array) {
  const parts: string[] = [];
  for (let at = 0; at < bytes.length; at += 8192) {
    const codes: number[] = [];
    for (let i = at; i < Math.min(bytes.length, at + 8192); i += 2)
      codes.push(bytes[i] | (bytes[i + 1] << 8));
    parts.push(String.fromCharCode(...codes));
  }
  return parts.join("");
}
/** PPT TextBytesAtom stores the low byte of UTF-16, not an ANSI code page. */
export function decodeNarrowUnicode(bytes: Uint8Array) {
  const parts: string[] = [];
  for (let at = 0; at < bytes.length; at += 4096)
    parts.push(String.fromCharCode(...bytes.subarray(at, at + 4096)));
  return parts.join("");
}
