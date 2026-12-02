import { describe, expect, it } from "vitest";
import { deobfuscateFont, sha1, toHex } from "./obfuscation";

const text = (value: string) => new TextEncoder().encode(value);

describe("sha1", () => {
  it("matches the RFC 3174 test vectors", () => {
    expect(toHex(sha1(text("abc")))).toBe("a9993e364706816aba3e25717850c26c9cd0d89d");
    expect(toHex(sha1(text("")))).toBe("da39a3ee5e6b4b0d3255bfef95601890afd80709");
    expect(toHex(sha1(text("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")))).toBe(
      "84983e441c3bd26ebaae4aa1f95129e5e54670f1",
    );
  });

  it("handles inputs that straddle the padding boundary", () => {
    expect(toHex(sha1(text("a".repeat(55))))).toBe("c1c8bbdc22796e28c0e15163d20899b65621d65a");
    expect(toHex(sha1(text("a".repeat(56))))).toBe("c2db330f6083854c99d4b5bfb6e8f29f201be699");
    expect(toHex(sha1(text("a".repeat(64))))).toBe("0098ba824b5c16427bd7a1122a5a442a25ec644d");
  });
});

describe("deobfuscateFont", () => {
  const original = Uint8Array.from({ length: 2000 }, (_, i) => (i * 7 + 3) & 255);

  it("is its own inverse for IDPF and only touches the first 1040 bytes", () => {
    const id = "urn:uuid:12345678-90ab-cdef-1234-567890abcdef";
    const scrambled = deobfuscateFont(original, "idpf", id)!;
    expect(scrambled.slice(0, 1040)).not.toEqual(original.slice(0, 1040));
    expect(scrambled.slice(1040)).toEqual(original.slice(1040));
    expect(deobfuscateFont(scrambled, "idpf", id)).toEqual(original);
  });

  it("ignores whitespace in the IDPF identifier", () => {
    expect(deobfuscateFont(original, "idpf", " urn:x \n")).toEqual(
      deobfuscateFont(original, "idpf", "urn:x"),
    );
  });

  it("uses the UUID bytes for Adobe and touches the first 1024 bytes", () => {
    const id = "urn:uuid:00112233-4455-6677-8899-aabbccddeeff";
    const scrambled = deobfuscateFont(original, "adobe", id)!;
    expect(scrambled[0]).toBe(original[0] ^ 0x00);
    expect(scrambled[1]).toBe(original[1] ^ 0x11);
    expect(scrambled[15]).toBe(original[15] ^ 0xff);
    expect(scrambled[16]).toBe(original[16] ^ 0x00);
    expect(scrambled.slice(1024)).toEqual(original.slice(1024));
  });

  it("returns undefined when no key can be derived and never mutates its input", () => {
    const copy = original.slice();
    expect(deobfuscateFont(original, "adobe", "isbn:123")).toBeUndefined();
    expect(deobfuscateFont(original, "idpf", "   ")).toBeUndefined();
    expect(deobfuscateFont(original, "idpf", "urn:x")).not.toBe(original);
    expect(original).toEqual(copy);
  });

  it("handles fonts shorter than the obfuscated span", () => {
    expect(deobfuscateFont(new Uint8Array(10), "idpf", "urn:x")).toHaveLength(10);
  });
});
