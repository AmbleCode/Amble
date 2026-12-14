import { workspaceShareLanProofMessage } from "@getpaseo/protocol/workspace-share";

/** The host keeps SHA-256(secret), so a browser can prove the link without sending the secret. */
export async function guestLanProof(secret: string, serverId: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("WORKSPACE_SHARE_UNAVAILABLE");
  const encoder = new TextEncoder();
  const digest = await subtle.digest("SHA-256", encoder.encode(secret));
  const key = await subtle.importKey("raw", digest, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const signature = await subtle.sign(
    "HMAC",
    key,
    encoder.encode(workspaceShareLanProofMessage(serverId)),
  );
  return btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
