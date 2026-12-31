import {
  OWNER_BROWSER_LAN_PROOF_WINDOW_MS,
  ownerBrowserLanProofMessage,
} from "@getpaseo/protocol/owner-lan";
import { readBrowserOwnerRecord } from "./store.browser";

/**
 * The same proof the control connection presents, for a preview's direct route. Absent when
 * this browser holds no pairing with that exact computer; the preview then uses its other route.
 */
export async function ownerPreviewLanProof(offer: {
  serverId: string;
  daemonPublicKeyB64: string;
}): Promise<string | undefined> {
  try {
    const record = await readBrowserOwnerRecord(offer.serverId);
    if (record.offer.daemonPublicKeyB64 !== offer.daemonPublicKeyB64) return undefined;
    return await browserLanProof(record.credential, offer.serverId);
  } catch {
    return undefined;
  }
}

/** The host stores SHA-256(credential), so a browser can prove pairing without sending it. */
export async function browserLanProof(credential: string, serverId: string, now = Date.now()) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("OWNER_NATIVE_CLIENT_REQUIRED");
  const encoder = new TextEncoder();
  const digest = await subtle.digest("SHA-256", encoder.encode(credential));
  const key = await subtle.importKey("raw", digest, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const window = Math.floor(now / OWNER_BROWSER_LAN_PROOF_WINDOW_MS);
  const signature = await subtle.sign(
    "HMAC",
    key,
    encoder.encode(ownerBrowserLanProofMessage(serverId, window)),
  );
  return btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
