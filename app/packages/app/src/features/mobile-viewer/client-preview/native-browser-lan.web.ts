import {
  NATIVE_PREVIEW_CREDENTIAL_CONTEXT,
  NATIVE_BROWSER_LAN_PROOF_WINDOW_MS,
  nativeBrowserLanProofMessage,
  nativeBrowserLanProofToken,
  type NativeBrowserLanBinding,
} from "@getpaseo/protocol/native-browser-lan";

/** Local saved app credential proves only its existing exact native grant. */
export async function nativeBrowserLanProof(
  credential: string,
  binding: NativeBrowserLanBinding,
  now = Date.now(),
): Promise<string> {
  if (!Number.isSafeInteger(now) || now < 0 || credential.length < 1 || credential.length > 128)
    throw new Error("PREVIEW_ACCESS_DENIED");
  const window = Math.floor(now / NATIVE_BROWSER_LAN_PROOF_WINDOW_MS);
  const message = nativeBrowserLanProofMessage(binding, window);
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("PREVIEW_SECURE_STORAGE_UNAVAILABLE");
  const encoder = new TextEncoder();
  const digest = await subtle.digest(
    "SHA-256",
    encoder.encode(`${NATIVE_PREVIEW_CREDENTIAL_CONTEXT}\0${credential}`),
  );
  const key = await subtle.importKey("raw", digest, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const signed = await subtle.sign("HMAC", key, encoder.encode(message));
  const signature = btoa(String.fromCharCode(...new Uint8Array(signed)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return nativeBrowserLanProofToken(binding.deviceId, window, signature);
}
