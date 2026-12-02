import type { FontObfuscation } from "../model";

const IDPF_BYTES = 1040;
const ADOBE_BYTES = 1024;

/** SHA-1 (RFC 3174). Only used to derive a font de-obfuscation key, never for security. */
export function sha1(data: Uint8Array): Uint8Array {
  const words = new Uint32Array(80);
  const padded = new Uint8Array(((data.length + 9 + 63) >> 6) << 6);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor((data.length * 8) / 0x100000000));
  view.setUint32(padded.length - 4, (data.length * 8) >>> 0);
  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const rotl = (value: number, bits: number) => (value << bits) | (value >>> (32 - bits));
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) words[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 80; i++)
      words[i] = rotl(words[i - 3] ^ words[i - 8] ^ words[i - 14] ^ words[i - 16], 1);
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    for (let i = 0; i < 80; i++) {
      let f: number;
      let k: number;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const next = (rotl(a, 5) + f + e + k + words[i]) >>> 0;
      e = d;
      d = c;
      c = rotl(b, 30) >>> 0;
      b = a;
      a = next;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }
  const out = new Uint8Array(20);
  const outView = new DataView(out.buffer);
  [h0, h1, h2, h3, h4].forEach((value, index) => outView.setUint32(index * 4, value));
  return out;
}

function idpfKey(identifier: string): Uint8Array {
  return sha1(new TextEncoder().encode(identifier.replace(/[ \t\r\n]/g, "")));
}

function adobeKey(identifier: string): Uint8Array | undefined {
  const hex = identifier.replace(/^urn:uuid:/i, "").replace(/-/g, "");
  if (!/^[\da-f]{32}$/i.test(hex)) return undefined;
  return Uint8Array.from({ length: 16 }, (_, i) =>
    Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16),
  );
}

/**
 * Undo IDPF or Adobe font obfuscation. Returns a new array, or undefined when the key cannot be
 * derived (for example an Adobe font in a publication whose identifier is not a UUID).
 */
export function deobfuscateFont(
  bytes: Uint8Array,
  method: FontObfuscation,
  identifier: string,
): Uint8Array | undefined {
  const key = method === "idpf" ? idpfKey(identifier) : adobeKey(identifier);
  if (!key || (method === "idpf" && !identifier.trim())) return undefined;
  const out = bytes.slice();
  const length = Math.min(out.length, method === "idpf" ? IDPF_BYTES : ADOBE_BYTES);
  for (let i = 0; i < length; i++) out[i] ^= key[i % key.length];
  return out;
}

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const toHex = hex;
