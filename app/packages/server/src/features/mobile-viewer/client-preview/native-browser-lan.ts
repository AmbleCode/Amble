import { createHmac, timingSafeEqual } from "node:crypto";
import {
  NativeBrowserLanBindingSchema,
  NativeBrowserLanProofSchema,
  NATIVE_BROWSER_LAN_PROOF_WINDOW_MS,
  nativeBrowserLanProofMessage,
  type NativeBrowserLanBinding,
} from "@getpaseo/protocol/native-browser-lan";

/** Upgrade barrier only. Encrypted identity and exact native admission still apply. */
export function allowsNativeBrowserLanProof(input: {
  proof: unknown;
  binding: NativeBrowserLanBinding;
  credentialHash: string;
  now: number;
}): boolean {
  const proof = NativeBrowserLanProofSchema.safeParse(input.proof);
  const binding = NativeBrowserLanBindingSchema.safeParse(input.binding);
  if (
    !proof.success ||
    !binding.success ||
    !Number.isSafeInteger(input.now) ||
    input.now < 0 ||
    !/^[a-f0-9]{64}$/.test(input.credentialHash)
  )
    return false;
  const currentWindow = Math.floor(input.now / NATIVE_BROWSER_LAN_PROOF_WINDOW_MS);
  if (
    proof.data.deviceId !== binding.data.deviceId ||
    Math.abs(proof.data.window - currentWindow) > 1
  )
    return false;
  const supplied = Buffer.from(proof.data.signature, "base64url");
  if (supplied.length !== 32 || supplied.toString("base64url") !== proof.data.signature)
    return false;
  const expected = createHmac("sha256", Buffer.from(input.credentialHash, "hex"))
    .update(nativeBrowserLanProofMessage(binding.data, proof.data.window))
    .digest();
  return timingSafeEqual(supplied, expected);
}
