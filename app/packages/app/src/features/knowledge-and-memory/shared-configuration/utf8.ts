// Hermes does not guarantee TextEncoder. Count scalar UTF-8 bytes directly;
// lone surrogates consume three bytes, as the replacement character does.
export function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (const character of value) {
    const code = character.codePointAt(0)!;
    if (code < 0x80) bytes++;
    else if (code < 0x800) bytes += 2;
    else if (code < 0x10000) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}
