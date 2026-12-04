import type { SecureDesktopKeyCandidate, SecureDesktopKeyProvider } from "./key-policy";

/**
 * A WebCrypto key for a viewer without a platform presence-gated keystore.
 *
 * The private key is generated non-extractable, but WebCrypto cannot require a
 * biometric gesture for each signature. This provider therefore reports
 * `presence: "none"` and `keyProtection: "software"`, and the policy refuses it
 * for control. A platform provider with Secure Enclave, Android Keystore or
 * Windows Hello biometrics replaces it on devices that have one.
 */
export function createWebSecureDesktopKeyProvider(
  implementation: Pick<Crypto, "subtle" | "randomUUID"> | undefined = globalThis.crypto,
): SecureDesktopKeyProvider | undefined {
  if (!implementation?.subtle) return undefined;
  const subtle = implementation.subtle;
  return {
    async create(): Promise<SecureDesktopKeyCandidate> {
      const pair = (await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, [
        "sign",
        "verify",
      ])) as CryptoKeyPair;
      const raw = await subtle.exportKey("raw", pair.publicKey);
      const bytes = new Uint8Array(raw);
      if (bytes.byteLength !== 65 || bytes[0] !== 4) throw new Error("SECURE_DESKTOP_KEY_INVALID");
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return {
        keyId: implementation.randomUUID(),
        algorithm: "p256",
        publicKey: btoa(binary),
        presence: "none",
        keyProtection: "software",
        attestation: "none",
        exportable: false,
      };
    },
  };
}
