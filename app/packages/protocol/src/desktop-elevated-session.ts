/**
 * Byte encodings shared by a viewing device and the elevated input service.
 * This module only encodes and bounds values; it performs no cryptography.
 * The native service must produce the same bytes.
 */
const DOMAIN = "amble-elevated-input-v1";
const POINT_LENGTH = 65;
const CHALLENGE_LENGTH = 32;
const DIGEST_LENGTH = 32;
const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_CHARACTERS = 24;

export interface ElevatedSessionValues {
  /** Uncompressed P-256 points. */
  deviceKey: Uint8Array;
  serviceKey: Uint8Array;
  deviceEphemeral: Uint8Array;
  serviceEphemeral: Uint8Array;
  challenge: Uint8Array;
}

function point(value: Uint8Array): Uint8Array {
  if (value.length !== POINT_LENGTH || value[0] !== 4) throw new Error("invalid P-256 point");
  return value;
}

/** What one side signs. Every field has a fixed length, so none can run into the next. */
export function elevatedSessionTranscript(
  signer: "device" | "service",
  values: ElevatedSessionValues,
): Uint8Array {
  if (values.challenge.length !== CHALLENGE_LENGTH) throw new Error("invalid challenge");
  const parts = [
    new TextEncoder().encode(`${DOMAIN}\0${signer}\0`),
    point(values.deviceKey),
    point(values.serviceKey),
    point(values.deviceEphemeral),
    point(values.serviceEphemeral),
    values.challenge,
  ];
  const transcript = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    transcript.set(part, offset);
    offset += part.length;
  }
  return transcript;
}

const isCounter = (value: number) => Number.isSafeInteger(value) && value > 0;

/** The 12-byte AES-GCM nonce: direction, then the big-endian message counter. */
export function elevatedInputNonce(
  direction: "to-service" | "to-device",
  counter: number,
): Uint8Array {
  if (!isCounter(counter)) throw new Error("invalid counter");
  const nonce = new Uint8Array(12);
  const view = new DataView(nonce.buffer);
  view.setUint32(0, direction === "to-service" ? 1 : 2);
  view.setUint32(4, Math.floor(counter / 0x1_0000_0000));
  view.setUint32(8, counter % 0x1_0000_0000);
  return nonce;
}

export function acceptElevatedCounter(last: number, next: number): boolean {
  return isCounter(next) && next > last;
}

/**
 * The code a person compares at enrollment. `digest` is the SHA-256 of the two
 * identity keys; the code carries its first 120 bits.
 */
export function elevatedEnrollmentCode(digest: Uint8Array): string {
  if (digest.length !== DIGEST_LENGTH) throw new Error("invalid digest");
  let code = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of digest) {
    buffer = ((buffer << 8) | byte) & 0x1fff;
    bits += 8;
    while (bits >= 5 && code.length < CODE_CHARACTERS) {
      bits -= 5;
      code += CODE_ALPHABET[(buffer >> bits) & 31];
    }
    if (code.length === CODE_CHARACTERS) break;
  }
  return code.match(/.{4}/g)!.join("-");
}
