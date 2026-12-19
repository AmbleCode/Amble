import { describe, expect, test } from "vitest";
import { generateTotp, hotp, normalizeTotpInput, parseTotpConfig } from "./totp.js";

// Base32 of the RFC 6238 / RFC 4226 SHA-1 test secret "12345678901234567890".
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

describe("TOTP", () => {
  test("matches the RFC 6238 SHA-1 test vectors for 8 digits", () => {
    const parsed = parseTotpConfig(
      `otpauth://totp/test?secret=${RFC_SECRET}&digits=8&period=30&algorithm=SHA1`,
    );
    expect(parsed).not.toBeNull();
    expect(hotp(parsed!, 1)).toBe("94287082");
    expect(hotp(parsed!, 37037036)).toBe("07081804");
    expect(hotp(parsed!, 41152263)).toBe("89005924");
    expect(hotp(parsed!, 66666666)).toBe("69279037");
  });

  test("normalizes a raw base32 secret to a 6-digit 30s SHA-1 URI", () => {
    const encoded = normalizeTotpInput(RFC_SECRET);
    expect(encoded).toContain("secret=");
    expect(encoded).toContain("digits=6");
    expect(encoded).toContain("period=30");
    expect(encoded).toContain("algorithm=SHA1");
    expect(generateTotp(encoded!, 59_000)).toBe("287082");
  });

  test("accepts spaces and dashes in the setup key", () => {
    const spaced = RFC_SECRET.match(/.{1,4}/g)!.join(" ");
    const dashed = RFC_SECRET.match(/.{1,4}/g)!.join("-");
    expect(normalizeTotpInput(spaced)).toBe(normalizeTotpInput(RFC_SECRET));
    expect(normalizeTotpInput(dashed)).toBe(normalizeTotpInput(RFC_SECRET));
  });

  test("rejects unusable keys and parameters", () => {
    expect(normalizeTotpInput("")).toBeNull();
    expect(normalizeTotpInput("not base32!")).toBeNull();
    expect(normalizeTotpInput("ABCD")).toBeNull();
    expect(
      normalizeTotpInput(`otpauth://totp/test?secret=${RFC_SECRET}&digits=9`),
    ).toBeNull();
    expect(
      normalizeTotpInput(`otpauth://totp/test?secret=${RFC_SECRET}&period=5`),
    ).toBeNull();
    expect(
      normalizeTotpInput(`otpauth://hotp/test?secret=${RFC_SECRET}`),
    ).toBeNull();
    expect(
      normalizeTotpInput(`otpauth://totp/test?secret=${RFC_SECRET}&algorithm=SHA3`),
    ).toBeNull();
  });
});
