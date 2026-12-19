import { createHmac } from "node:crypto";

export type TotpAlgorithm = "sha1" | "sha256" | "sha512";

export interface TotpConfig {
  /** Decoded secret bytes. */
  secret: Buffer;
  /** Canonical `otpauth://totp/...` value safe to store encrypted. */
  encoded: string;
  digits: number;
  period: number;
  algorithm: TotpAlgorithm;
}

const BASE32 = /^[A-Z2-7]+=*$/;

function decodeBase32(value: string): Buffer | null {
  const normalized = value.replace(/[\s-]/g, "").toUpperCase();
  if (!normalized || !BASE32.test(normalized)) return null;
  const withoutPadding = normalized.replace(/=+$/, "");
  if (withoutPadding.length % 8 === 1) return null;
  let bits = 0;
  let valueBits = 0;
  const bytes: number[] = [];
  for (const char of withoutPadding) {
    const index = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(char);
    if (index < 0) return null;
    valueBits = (valueBits << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((valueBits >>> bits) & 0xff);
    }
  }
  return bytes.length > 0 ? Buffer.from(bytes) : null;
}

function encodeBase32(bytes: Buffer): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      output += alphabet[(value >>> bits) & 31];
    }
  }
  if (bits > 0) output += alphabet[(value << (5 - bits)) & 31];
  return output;
}

function parseAlgorithm(value: string | null): TotpAlgorithm | null {
  if (!value) return "sha1";
  const normalized = value.trim().toLowerCase().replace("-", "");
  if (normalized === "sha1") return "sha1";
  if (normalized === "sha256") return "sha256";
  if (normalized === "sha512") return "sha512";
  return null;
}

function parseInteger(
  value: string | null,
  fallback: number,
  low: number,
  high: number,
): number | null {
  if (!value) return fallback;
  if (!/^\d+$/.test(value.trim())) return null;
  const number = Number(value.trim());
  return Number.isSafeInteger(number) && number >= low && number <= high ? number : null;
}

function fromParts(input: {
  secret: Buffer;
  digits: number;
  period: number;
  algorithm: TotpAlgorithm;
}): TotpConfig {
  const secret = encodeBase32(input.secret);
  const params = new URLSearchParams({
    secret,
    digits: String(input.digits),
    period: String(input.period),
    algorithm: input.algorithm.toUpperCase(),
  });
  return {
    ...input,
    encoded: `otpauth://totp/Amble?${params.toString()}`,
  };
}

/**
 * Reads a base32 secret or an `otpauth://totp/...` URI. Returns the canonical URI to store, or
 * null when the value is not a usable TOTP key. Defaults follow the common 6-digit/30s SHA-1 set.
 */
export function normalizeTotpInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^otpauth:\/\//i.test(trimmed)) {
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      return null;
    }
    if (url.protocol !== "otpauth:" || url.host.toLowerCase() !== "totp") return null;
    const secretText = url.searchParams.get("secret") ?? "";
    const secret = decodeBase32(secretText);
    if (!secret || secret.length < 10 || secret.length > 64) return null;
    const digits = parseInteger(url.searchParams.get("digits"), 6, 6, 8);
    const period = parseInteger(url.searchParams.get("period"), 30, 15, 120);
    const algorithm = parseAlgorithm(url.searchParams.get("algorithm"));
    if (digits === null || period === null || algorithm === null) return null;
    return fromParts({ secret, digits, period, algorithm }).encoded;
  }
  const secret = decodeBase32(trimmed);
  if (!secret || secret.length < 10 || secret.length > 64) return null;
  return fromParts({ secret, digits: 6, period: 30, algorithm: "sha1" }).encoded;
}

export function parseTotpConfig(input: string): TotpConfig | null {
  const encoded = normalizeTotpInput(input);
  if (!encoded) return null;
  const url = new URL(encoded);
  const secret = decodeBase32(url.searchParams.get("secret") ?? "");
  const digits = Number(url.searchParams.get("digits"));
  const period = Number(url.searchParams.get("period"));
  const algorithm = parseAlgorithm(url.searchParams.get("algorithm"));
  if (!secret || !Number.isFinite(digits) || !Number.isFinite(period) || !algorithm) return null;
  return { secret, encoded, digits, period, algorithm };
}

/** RFC 4226 HOTP value for one counter, with the configured digits. */
export function hotp(config: TotpConfig, counter: number): string {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac(config.algorithm, config.secret).update(buffer).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary =
    ((digest[offset]! & 0x7f) << 24) |
    (digest[offset + 1]! << 16) |
    (digest[offset + 2]! << 8) |
    digest[offset + 3]!;
  return String(binary % 10 ** config.digits).padStart(config.digits, "0");
}

/** RFC 6238 TOTP value for a point in time. Null when the stored input is unusable. */
export function generateTotp(storedSecret: string, now = Date.now()): string | null {
  const config = parseTotpConfig(storedSecret);
  if (!config) return null;
  const counter = Math.floor(now / 1000 / config.period);
  return hotp(config, counter);
}
