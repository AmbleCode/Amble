/**
 * An `ElevatedDeviceKeyStore` over WebCrypto. The identity comes from the
 * caller, who decides where its private key lives. Ephemeral keys are held in
 * memory, non-extractable, and discarded on first use.
 */
import type { ElevatedDeviceKeyStore } from "./desktop-elevated-device.js";

const MAX_EPHEMERALS = 4;
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const copy = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(bytes.length);
  out.set(bytes);
  return out;
};

export interface ElevatedDeviceIdentity {
  privateKey: CryptoKey;
  publicKey: Uint8Array;
}

/** A new identity. `extractable` lets a desktop store persist it encrypted. */
export async function generateElevatedDeviceIdentity(
  extractable = false,
): Promise<ElevatedDeviceIdentity & { pkcs8: Uint8Array | null }> {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const pkcs8 = extractable
    ? new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey))
    : null;
  const privateKey = extractable
    ? pair.privateKey
    : await crypto.subtle.importKey(
        "pkcs8",
        await crypto.subtle.exportKey("pkcs8", pair.privateKey),
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["sign"],
      );
  return { privateKey, publicKey, pkcs8 };
}

/** Rebuilds a non-extractable identity from stored PKCS#8 and its public point. */
export async function importElevatedDeviceIdentity(
  pkcs8: Uint8Array,
  publicKey: Uint8Array,
): Promise<ElevatedDeviceIdentity> {
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    copy(pkcs8),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  return { privateKey, publicKey: publicKey.slice() };
}

export function createWebCryptoElevatedDeviceKeyStore(
  identity: ElevatedDeviceIdentity,
): ElevatedDeviceKeyStore {
  const ephemerals = new Map<string, CryptoKey>();
  return {
    getPublicKey: () => Promise.resolve(identity.publicKey.slice()),
    async signTranscript(transcript) {
      const signature = await crypto.subtle.sign(
        { name: "ECDSA", hash: "SHA-256" },
        identity.privateKey,
        copy(transcript),
      );
      return new Uint8Array(signature);
    },
    async newEphemeral() {
      const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, [
        "deriveBits",
      ]);
      const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
      ephemerals.set(hex(publicKey), pair.privateKey);
      while (ephemerals.size > MAX_EPHEMERALS) ephemerals.delete(ephemerals.keys().next().value!);
      return publicKey;
    },
    async ecdh(ephemeralPublic, peerEphemeralPublic) {
      const id = hex(ephemeralPublic);
      const privateKey = ephemerals.get(id);
      if (!privateKey) throw new Error("unknown ephemeral key");
      ephemerals.delete(id);
      const peer = await crypto.subtle.importKey(
        "raw",
        copy(peerEphemeralPublic),
        { name: "ECDH", namedCurve: "P-256" },
        false,
        [],
      );
      return new Uint8Array(
        await crypto.subtle.deriveBits({ name: "ECDH", public: peer }, privateKey, 256),
      );
    },
  };
}
