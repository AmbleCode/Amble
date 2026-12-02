import type { Family, PairingState } from "./schema.js";

/**
 * Resolve only a current host-owned grant, after its credential was authenticated.
 * This key deduplicates accounting; it never grants permissions or proves a request.
 */
export function resolveLiveClientIdentity(
  state: PairingState,
  family: Family,
  grantId: string,
): string {
  if ((family !== "owner" && family !== "preview") || !grantId)
    throw new Error("PAIRING_IDENTITY_DENIED");
  const grants = family === "owner" ? state.owners : state.previews;
  if (!grants.some((grant) => grant.id === grantId && !grant.revoked))
    throw new Error("PAIRING_IDENTITY_DENIED");
  const link = state.links.find((entry) => entry.family === family && entry.grantId === grantId);
  return link ? `key:${link.publicKey}` : `legacy:${family}:${grantId}`;
}
