import { afterEach, expect, test, vi } from "vitest";
import { decodeCapturedSource } from "./decode-source";
afterEach(() => vi.unstubAllGlobals());

test.each([true, false])("strict UTF-8 is exact with TextDecoder available: %s", (available) => {
  const original = "\ufeffcafé 日本語 🐱\r\n";
  const bytes = new TextEncoder().encode(original);
  if (!available) vi.stubGlobal("TextDecoder", undefined);
  expect(decodeCapturedSource(bytes)).toBe(original);
  expect(decodeCapturedSource(new Uint8Array())).toBe("");
  for (const invalid of [
    [0xff],
    [0xc0, 0xaf],
    [0xed, 0xa0, 0x80],
    [0xf0, 0x80],
    [0xf4, 0x90, 0x80, 0x80],
  ]) {
    expect(() => decodeCapturedSource(new Uint8Array(invalid))).toThrow();
  }
});

test("the Hermes fallback decodes Unicode across chunk boundaries", () => {
  const original = "a".repeat(4095) + "日本語\r\n";
  const bytes = new TextEncoder().encode(original);
  vi.stubGlobal("TextDecoder", undefined);
  expect(decodeCapturedSource(bytes)).toBe(original);
});
