/**
 * Reference cryptography for the elevated input session (stage 1 of
 * `desktop/src/features/remote-desktop/elevated-input/README.md`). It fixes the
 * exact algorithms so the native service can be checked against the same bytes:
 *
 * - identity and transcript signatures: ECDSA P-256 over SHA-256, raw 64-byte r||s
 * - session key: ECDH P-256 of the two ephemeral keys, then HKDF-SHA-256 with
 *   the service challenge as salt and a fixed label bound to both ephemeral points
 * - input frames: AES-256-GCM with the 12-byte nonce from `elevatedInputNonce`,
 *   direction and counter authenticated as associated data
 *
 * Nothing here is wired to input. It uses only standard WebCrypto calls. A viewer
 * whose engine has no WebCrypto (a phone) supplies the same calls with
 * `setElevatedSubtle`; without either it cannot take part.
 */
import {
  acceptElevatedCounter,
  elevatedEnrollmentCode,
  elevatedInputNonce,
  elevatedSessionTranscript,
  type ElevatedSessionValues,
} from "./desktop-elevated-session.js";

const LABEL = "amble-elevated-input-v1\0key\0";
const MAX_FRAME = 4096;
let supplied: SubtleCrypto | null = null;
/**
 * For an engine without WebCrypto. The object must answer `importKey`, `verify`,
 * `digest`, `deriveKey`, `encrypt` and `decrypt` as WebCrypto does for the
 * algorithms above. Its keys never mix with WebCrypto keys.
 */
export function setElevatedSubtle(api: SubtleCrypto | null): void {
  supplied = api;
}
const subtle = () => {
  const api = supplied ?? globalThis.crypto?.subtle;
  if (!api) throw new Error("WebCrypto unavailable");
  return api;
};
const copy = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(bytes.length);
  out.set(bytes);
  return out;
};
const concat = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

export async function importElevatedPublicKey(point: Uint8Array): Promise<CryptoKey> {
  if (point.length !== 65 || point[0] !== 4) throw new Error("invalid P-256 point");
  const ecdsa = await subtle().importKey(
    "raw",
    copy(point),
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["verify"],
  );
  return ecdsa;
}

/** Signs this side's transcript with its identity private key. */
export async function signElevatedTranscript(
  identityPrivate: CryptoKey,
  signer: "device" | "service",
  values: ElevatedSessionValues,
): Promise<Uint8Array> {
  const signature = await subtle().sign(
    { name: "ECDSA", hash: "SHA-256" },
    identityPrivate,
    copy(elevatedSessionTranscript(signer, values)),
  );
  return new Uint8Array(signature);
}

/** True only for a 64-byte signature by the claimed identity over the exact transcript. */
export async function verifyElevatedTranscript(
  identityPublic: Uint8Array,
  signer: "device" | "service",
  values: ElevatedSessionValues,
  signature: Uint8Array,
): Promise<boolean> {
  if (signature.length !== 64) return false;
  try {
    const key = await importElevatedPublicKey(identityPublic);
    return await subtle().verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      copy(signature),
      copy(elevatedSessionTranscript(signer, values)),
    );
  } catch {
    return false;
  }
}

/** Derives the one AES-256-GCM key both sides use after both signatures verified. */
export async function deriveElevatedSessionKey(
  ownEphemeralPrivate: CryptoKey,
  peerEphemeralPublic: Uint8Array,
  values: ElevatedSessionValues,
): Promise<CryptoKey> {
  const peer = await subtle().importKey(
    "raw",
    copy(peerEphemeralPublic),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const shared = await subtle().deriveBits(
    { name: "ECDH", public: peer },
    ownEphemeralPrivate,
    256,
  );
  return deriveElevatedSessionKeyFromSecret(new Uint8Array(shared), values);
}

/**
 * The same derivation from an ECDH shared secret already computed elsewhere, for
 * a device whose ephemeral private key lives in a native key store.
 */
export async function deriveElevatedSessionKeyFromSecret(
  sharedSecret: Uint8Array,
  values: ElevatedSessionValues,
): Promise<CryptoKey> {
  if (sharedSecret.length !== 32) throw new Error("invalid shared secret");
  const material = await subtle().importKey("raw", copy(sharedSecret), "HKDF", false, [
    "deriveKey",
  ]);
  const info = concat(
    new TextEncoder().encode(LABEL),
    values.deviceEphemeral,
    values.serviceEphemeral,
  );
  return subtle().deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: copy(values.challenge), info },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

type Direction = "to-service" | "to-device";
const associated = (direction: Direction, counter: number) =>
  new TextEncoder().encode(`${direction}:${counter}`);

export async function sealElevatedInput(
  key: CryptoKey,
  direction: Direction,
  counter: number,
  plaintext: Uint8Array,
): Promise<Uint8Array> {
  if (plaintext.length > MAX_FRAME) throw new Error("frame too large");
  const sealed = await subtle().encrypt(
    {
      name: "AES-GCM",
      iv: copy(elevatedInputNonce(direction, counter)),
      additionalData: associated(direction, counter),
    },
    key,
    copy(plaintext),
  );
  return new Uint8Array(sealed);
}

/**
 * Opens one frame. The counter must be strictly greater than `last`; a replayed,
 * reordered, wrong-direction or altered frame returns null and changes nothing.
 */
export async function openElevatedInput(
  key: CryptoKey,
  direction: Direction,
  last: number,
  counter: number,
  sealed: Uint8Array,
): Promise<Uint8Array | null> {
  if (!acceptElevatedCounter(last, counter) || sealed.length > MAX_FRAME + 16) return null;
  try {
    const opened = await subtle().decrypt(
      {
        name: "AES-GCM",
        iv: copy(elevatedInputNonce(direction, counter)),
        additionalData: associated(direction, counter),
      },
      key,
      copy(sealed),
    );
    return new Uint8Array(opened);
  } catch {
    return null;
  }
}

/**
 * The code both screens show: the first 120 bits of SHA-256 over the two identity keys. The
 * relay is untrusted and may swap the service key, so the code must be too long to collide.
 */
export async function enrollmentCodeFor(
  deviceKey: Uint8Array,
  serviceKey: Uint8Array,
): Promise<string> {
  const digest = await subtle().digest("SHA-256", concat(deviceKey, serviceKey));
  return elevatedEnrollmentCode(new Uint8Array(digest));
}
