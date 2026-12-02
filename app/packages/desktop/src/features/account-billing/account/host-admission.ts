import type { RemoteOffer } from "@getpaseo/protocol/remote-access";
import type { HostDirectoryReader } from "./directory-reader.js";
import type { HostBindingAuthorization } from "./host-binding.js";

export interface AccountHostAdmission {
  /** Canonical Main-owned routing metadata, never the caller's object. */
  offer: RemoteOffer;
  signal: AbortSignal;
  isCurrent(): boolean;
}

const sameOffer = (a: RemoteOffer, b: RemoteOffer) =>
  a.serverId === b.serverId &&
  a.daemonPublicKeyB64 === b.daemonPublicKeyB64 &&
  a.relayEndpoint === b.relayEndpoint &&
  a.relayUseTls === b.relayUseTls;

/** Main-only composition of the existing authenticated directory and account lifetime. */
export function createAccountHostAdmission(deps: {
  authorization(): HostBindingAuthorization | null;
  directory: HostDirectoryReader;
  now?(): number;
}) {
  const now = deps.now ?? Date.now;
  return async (requested: RemoteOffer): Promise<AccountHostAdmission> => {
    const identity = deps.authorization();
    const currentIdentity = () => {
      const current = deps.authorization();
      return (
        !!identity &&
        !!current &&
        !identity.signal.aborted &&
        current.signal === identity.signal &&
        current.userId === identity.userId &&
        current.generation === identity.generation &&
        current.expiresAt > now()
      );
    };
    if (!currentIdentity()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const status = await deps.directory.refresh();
    if (!currentIdentity()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (status.phase !== "available" || status.userId !== identity!.userId)
      throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
    const entry = status.entries.find(
      (row) => sameOffer(row.offer, requested) && Date.parse(row.expiresAt) > now(),
    );
    if (!entry) throw new Error("ACCOUNT_ACCESS_PROOF_INVALID");
    const offer = {
      serverId: entry.offer.serverId,
      daemonPublicKeyB64: entry.offer.daemonPublicKeyB64,
      relayEndpoint: entry.offer.relayEndpoint,
      relayUseTls: entry.offer.relayUseTls,
    };
    const isCurrent = () => {
      if (!currentIdentity() || Date.parse(entry.expiresAt) <= now()) return false;
      const latest = deps.directory.status();
      return (
        latest.userId === identity!.userId &&
        latest.entries.some(
          (row) => sameOffer(row.offer, offer) && Date.parse(row.expiresAt) > now(),
        )
      );
    };
    if (!isCurrent()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    return { offer, signal: identity!.signal, isCurrent };
  };
}
