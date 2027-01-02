import { gcm } from "@noble/ciphers/aes.js";
import { p256 } from "@noble/curves/nist.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import type { ElevatedDeviceKeyStore } from "@getpaseo/protocol/desktop-elevated-device";

/**
 * The elevated input cryptography for a phone, whose JavaScript engine has no
 * WebCrypto. The algorithms and bytes are those of `desktop-elevated-crypto.ts`;
 * only the calls that file and the device handshake make are answered, and the
 * tests hold them against WebCrypto. Random values come from the platform
 * (`polyfills/crypto.ts`).
 */

type PhoneKey =
  | { use: "ecdsa"; point: Uint8Array }
  | { use: "hkdf"; material: Uint8Array }
  | { use: "aes"; secret: Uint8Array };

const MAX_EPHEMERALS = 4;

export const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export function fromHex(text: string, length: number): Uint8Array | null {
  if (text.length !== length * 2 || !/^[0-9a-f]+$/.test(text)) return null;
  return Uint8Array.from({ length }, (_, i) => Number.parseInt(text.slice(i * 2, i * 2 + 2), 16));
}

const view = (data: ArrayBuffer | ArrayBufferView): Uint8Array =>
  ArrayBuffer.isView(data)
    ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    : new Uint8Array(data);
const buffer = (bytes: Uint8Array): ArrayBuffer => new Uint8Array(bytes).buffer;
const keyOf = <T extends PhoneKey["use"]>(key: PhoneKey, wanted: T) => {
  if (key.use !== wanted) throw new Error("wrong key");
  return key as Extract<PhoneKey, { use: T }>;
};

interface GcmParams {
  iv: ArrayBufferView;
  additionalData: ArrayBufferView;
}
const cipher = (key: PhoneKey, params: GcmParams) =>
  gcm(keyOf(key, "aes").secret, view(params.iv), view(params.additionalData));

const phoneSubtle = {
  async importKey(_format: "raw", data: ArrayBufferView, algorithm: string | { name: string }) {
    const name = typeof algorithm === "string" ? algorithm : algorithm.name;
    const bytes = new Uint8Array(view(data));
    if (name === "ECDSA") return { use: "ecdsa", point: bytes } satisfies PhoneKey;
    if (name === "HKDF") return { use: "hkdf", material: bytes } satisfies PhoneKey;
    throw new Error("unsupported algorithm");
  },
  async verify(
    _algorithm: unknown,
    key: PhoneKey,
    signature: ArrayBufferView,
    data: ArrayBufferView,
  ) {
    // WebCrypto and the Windows service may produce either half of the curve order.
    return p256.verify(view(signature), view(data), keyOf(key, "ecdsa").point, { lowS: false });
  },
  async digest(_algorithm: "SHA-256", data: ArrayBufferView) {
    return buffer(sha256(view(data)));
  },
  async deriveKey(
    params: { salt: ArrayBufferView; info: ArrayBufferView },
    key: PhoneKey,
  ): Promise<PhoneKey> {
    const { material } = keyOf(key, "hkdf");
    return {
      use: "aes",
      secret: hkdf(sha256, material, view(params.salt), view(params.info), 32),
    };
  },
  async encrypt(params: GcmParams, key: PhoneKey, data: ArrayBufferView) {
    return buffer(cipher(key, params).encrypt(view(data)));
  },
  async decrypt(params: GcmParams, key: PhoneKey, data: ArrayBufferView) {
    return buffer(cipher(key, params).decrypt(view(data)));
  },
};

export const phoneElevatedSubtle = phoneSubtle as unknown as SubtleCrypto;

export const newPhoneIdentitySecret = (): Uint8Array => p256.utils.randomSecretKey();

/** The device key store over a 32-byte identity secret the caller keeps. */
export function createPhoneElevatedDeviceKeyStore(
  identity: () => Promise<Uint8Array>,
): ElevatedDeviceKeyStore {
  const ephemerals = new Map<string, Uint8Array>();
  return {
    getPublicKey: async () => p256.getPublicKey(await identity(), false),
    signTranscript: async (transcript) => p256.sign(transcript, await identity()),
    newEphemeral: async () => {
      const secret = p256.utils.randomSecretKey();
      const point = p256.getPublicKey(secret, false);
      ephemerals.set(toHex(point), secret);
      while (ephemerals.size > MAX_EPHEMERALS) ephemerals.delete(ephemerals.keys().next().value!);
      return point;
    },
    ecdh: async (own, peer) => {
      const id = toHex(own);
      const secret = ephemerals.get(id);
      if (!secret) throw new Error("unknown ephemeral key");
      ephemerals.delete(id);
      // The shared point is compressed: one prefix byte, then the x coordinate.
      return p256.getSharedSecret(secret, peer).slice(1, 33);
    },
  };
}
