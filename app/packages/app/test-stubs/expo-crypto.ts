// WebCrypto implementation of the expo-crypto surface the app uses. The real package loads
// Expo's native runtime, which cannot be required from Node or the browser test project.
export enum CryptoDigestAlgorithm {
  SHA1 = "SHA-1",
  SHA256 = "SHA-256",
  SHA384 = "SHA-384",
  SHA512 = "SHA-512",
  MD5 = "MD5",
}

export enum CryptoEncoding {
  HEX = "hex",
  BASE64 = "base64",
}

export async function digest(
  algorithm: CryptoDigestAlgorithm,
  data: ArrayBuffer | ArrayBufferView,
): Promise<ArrayBuffer> {
  const bytes = ArrayBuffer.isView(data)
    ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    : new Uint8Array(data);
  return globalThis.crypto.subtle.digest(algorithm, bytes as BufferSource);
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function digestStringAsync(
  algorithm: CryptoDigestAlgorithm,
  data: string,
  options?: { encoding?: CryptoEncoding },
): Promise<string> {
  const bytes = new Uint8Array(await digest(algorithm, new TextEncoder().encode(data)));
  return options?.encoding === CryptoEncoding.BASE64
    ? toBase64(bytes)
    : Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function randomUUID(): string {
  return globalThis.crypto.randomUUID();
}

export function getRandomBytes(byteCount: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(byteCount));
}

export async function getRandomBytesAsync(byteCount: number): Promise<Uint8Array> {
  return getRandomBytes(byteCount);
}

export function getRandomValues<T extends ArrayBufferView>(typedArray: T): T {
  return globalThis.crypto.getRandomValues(typedArray as never) as T;
}
