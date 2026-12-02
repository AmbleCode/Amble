import * as Crypto from "expo-crypto";

// Native adapter for tssrp6a's platform hook. Keep its SRP implementation intact;
// randomness and digest operations come from the existing Expo native module.
const digest = (algorithm: Crypto.CryptoDigestAlgorithm) => (data: BufferSource) => {
  // The iOS native module requires TypedArray, including for SRP's ArrayBuffer
  // self-check. Preserve a view's byte bounds when presenting its bytes.
  const bytes =
    data instanceof ArrayBuffer
      ? new Uint8Array(data)
      : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  return Crypto.digest(algorithm, bytes);
};
export const crossEnvCrypto = {
  randomBytes: <T extends Uint8Array>(bytes: T): T => Crypto.getRandomValues(bytes),
  hashFunctions: {
    SHA1: digest(Crypto.CryptoDigestAlgorithm.SHA1),
    SHA256: digest(Crypto.CryptoDigestAlgorithm.SHA256),
    SHA384: digest(Crypto.CryptoDigestAlgorithm.SHA384),
    SHA512: digest(Crypto.CryptoDigestAlgorithm.SHA512),
  },
};
