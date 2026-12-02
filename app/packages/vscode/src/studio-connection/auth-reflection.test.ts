import { expect, it } from "vitest";
import { createAuthReflectionDetector } from "./auth-reflection";
it("detects private token bytes at beginning/middle/end, including Uint8Array offsets", () => {
  const secret = "private-owner-token";
  const detects = createAuthReflectionDetector(secret);
  for (const text of [secret, `abc${secret}xyz`, `abc${secret}`]) {
    expect(detects(text)).toBe(true);
    expect(detects(new TextEncoder().encode(text))).toBe(true);
  }
  const backing = new TextEncoder().encode(`prefix${secret}suffix`);
  expect(detects(backing.subarray(0, 6))).toBe(false);
  expect(detects(backing.subarray(6, 6 + secret.length))).toBe(true);
  expect(detects(new Uint8Array([0, 255, 128, 0]).buffer)).toBe(false);
});
it("retains Unicode and escaped JSON auth exclusion without media decoding", () => {
  const secret = "private\nπ";
  const detects = createAuthReflectionDetector(secret);
  expect(detects(new TextEncoder().encode(secret))).toBe(true);
  expect(detects(new TextEncoder().encode(JSON.stringify({ password: secret })))).toBe(true);
  expect(detects(new Uint8Array([255, 128, 0]))).toBe(false);
});
