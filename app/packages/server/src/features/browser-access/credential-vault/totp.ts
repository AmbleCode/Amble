// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { createHmac } from "node:crypto";

export type TotpAlgorithm = "sha1" | "sha256" | "sha512";
export type TotpDigits = 6 | 8;

export interface GenerateTotpOptions {
  /** Unix time in milliseconds. Defaults to Date.now(). */
  timeMs?: number;
  /** Number of output digits. RFC 6238 permits 6 or 8. Defaults to 6. */
  digits?: TotpDigits;
  /** Time step in seconds. Defaults to 30. */
  period?: number;
  /** HMAC hash algorithm. Defaults to sha1. */
  algorithm?: TotpAlgorithm;
}

export interface GeneratedTotp {
  code: string;
  remainingMs: number;
}

export const TOTP_MIN_PERIOD_SECONDS = 1;
export const TOTP_MAX_PERIOD_SECONDS = 3600;
export const TOTP_MAX_SECRET_LENGTH = 256;

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const MAX_BASE32_DECODE_LENGTH = 1024;

function invalidBase32(): Error {
  return new Error("Invalid base32 secret.");
}

/** Decode RFC 4648 base32. Case and whitespace are ignored; padding is optional. */
// eslint-disable-next-line complexity -- one bounded decoder checks alphabet, padding and leftover bits.
export function decodeBase32(secretBase32: string): Buffer {
  if (typeof secretBase32 !== "string") throw invalidBase32();
  const compact = secretBase32.replace(/\s+/g, "").toUpperCase();
  if (compact.length === 0 || compact.length > MAX_BASE32_DECODE_LENGTH) throw invalidBase32();

  const firstPadding = compact.indexOf("=");
  let body = compact;
  let padding = 0;
  if (firstPadding !== -1) {
    body = compact.slice(0, firstPadding);
    const suffix = compact.slice(firstPadding);
    if (!/^=+$/.test(suffix)) throw invalidBase32();
    padding = suffix.length;
  }
  if (body.length === 0 || !/^[A-Z2-7]+$/.test(body)) throw invalidBase32();

  const remainder = body.length % 8;
  if (remainder === 1 || remainder === 3 || remainder === 6) throw invalidBase32();
  if (padding > 0 && (remainder === 0 || padding !== 8 - remainder)) throw invalidBase32();

  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const character of body) {
    const value = BASE32_ALPHABET.indexOf(character);
    if (value === -1) throw invalidBase32();
    buffer = (buffer << 5) | value;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
      buffer &= bits === 0 ? 0 : (1 << bits) - 1;
    }
  }
  if (bits > 0 && buffer !== 0) throw invalidBase32();
  if (bytes.length === 0) throw invalidBase32();
  return Buffer.from(bytes);
}

export function isValidBase32(secretBase32: string): boolean {
  try {
    decodeBase32(secretBase32);
    return true;
  } catch {
    return false;
  }
}

/** RFC 6238 TOTP from a base32 secret. */
export function generateTotp(
  secretBase32: string,
  options: GenerateTotpOptions = {},
): GeneratedTotp {
  const secret = decodeBase32(secretBase32);
  const digits = options.digits ?? 6;
  if (digits !== 6 && digits !== 8) throw new RangeError("TOTP digits must be 6 or 8.");
  const period = options.period ?? 30;
  if (
    !Number.isInteger(period) ||
    period < TOTP_MIN_PERIOD_SECONDS ||
    period > TOTP_MAX_PERIOD_SECONDS
  ) {
    throw new RangeError(
      "TOTP period must be an integer from " +
        TOTP_MIN_PERIOD_SECONDS +
        " to " +
        TOTP_MAX_PERIOD_SECONDS +
        " seconds.",
    );
  }
  const algorithm = options.algorithm ?? "sha1";
  if (algorithm !== "sha1" && algorithm !== "sha256" && algorithm !== "sha512") {
    throw new RangeError("TOTP algorithm must be sha1, sha256 or sha512.");
  }
  const timeMs = options.timeMs ?? Date.now();
  if (typeof timeMs !== "number" || !Number.isFinite(timeMs) || timeMs < 0) {
    throw new RangeError("TOTP time must be a non-negative finite number of milliseconds.");
  }
  const periodMs = period * 1000;
  const counter = Math.floor(timeMs / periodMs);
  if (!Number.isSafeInteger(counter)) throw new RangeError("TOTP time is out of range.");

  const counterBytes = Buffer.alloc(8);
  counterBytes.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac(algorithm, secret).update(counterBytes).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  const code = String(binary % 10 ** digits).padStart(digits, "0");
  const remainingMs = periodMs - (timeMs % periodMs);
  return { code, remainingMs };
}
