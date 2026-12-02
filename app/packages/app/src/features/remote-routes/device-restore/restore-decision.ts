import type { HostDirectoryStatus } from "@getpaseo/protocol/host-directory";
import {
  resolveHostDisplayName,
  type HostConnection,
  type HostProfile,
} from "@/types/host-connection";

/**
 * The reconciliation decision for one account host directory read. It is pure:
 * it reads the existing directory metadata and the hosts already saved on this
 * device, and says exactly which hosts are safe to restore and which are
 * deliberately withheld, with a bounded reason. It never carries a credential,
 * an invitation code or a lease id, and it never invents a host.
 */

/** Bounded relay routing metadata only. Mirrors the fields admission already accepts. */
export interface RestoreOffer {
  serverId: string;
  daemonPublicKeyB64: string;
  relayEndpoint: string;
  relayUseTls: boolean;
}

export type SavedHostIdentity = Pick<HostProfile, "serverId" | "connections"> & {
  label?: string | null;
  hostname?: string | null;
};

export type RestoreWithholdReason =
  /** The directory lease lapsed before this read; it is no longer current metadata. */
  | "expired"
  /** A saved host advertises the same id with a different pinned key. Review only. */
  | "key-changed"
  /** A saved host matches the id but has no relay key to confirm against. Review only. */
  | "unverified-identity"
  /** The directory answered for a different account than the one being restored. */
  | "different-account";

export interface RestoreTarget {
  offer: RestoreOffer;
  displayName: string;
  platform: HostDirectoryStatus["entries"][number]["offer"]["platform"] | null;
}

export interface WithheldHost {
  serverId: string;
  displayName: string;
  reason: RestoreWithholdReason;
}

/** `unavailable` is this feature's own phase: the directory could not be read at all. */
export type RestoreDirectoryPhase = HostDirectoryStatus["phase"] | "unavailable";

export interface RestoreDecision {
  phase: RestoreDirectoryPhase;
  code: string | null;
  /** Discovered, account-owned hosts this device has not saved: safe to restore. */
  restore: RestoreTarget[];
  /** Directory rows this decision refuses to restore, with the reason. */
  withhold: WithheldHost[];
  /** Hosts already saved on this device with a matching pinned key. */
  alreadyLinked: string[];
}

export const DIRECTORY_UNAVAILABLE_CODE = "ACCOUNT_ACCESS_UNAVAILABLE";
export const ACCOUNT_AUTH_REQUIRED_CODE = "ACCOUNT_AUTH_REQUIRED";
export const ACCOUNT_ACCESS_SETUP_REQUIRED_CODE = "ACCOUNT_ACCESS_SETUP_REQUIRED";

export function unavailableRestoreDecision(): RestoreDecision {
  return {
    phase: "unavailable",
    code: DIRECTORY_UNAVAILABLE_CODE,
    restore: [],
    withhold: [],
    alreadyLinked: [],
  };
}

function relayKeys(connections: readonly HostConnection[]): string[] {
  return connections.flatMap((connection) =>
    connection.type === "relay" ? [connection.daemonPublicKeyB64] : [],
  );
}

/**
 * Never auto-restore a host whose saved identity only partly matches. A matching
 * server id with an unconfirmed key is the shape of an impersonation attempt, so
 * it is withheld for explicit review rather than silently admitted.
 */
export function decideRestore(input: {
  status: HostDirectoryStatus | null;
  savedHosts: readonly SavedHostIdentity[];
  accountUserId: string | null;
  now?: number;
}): RestoreDecision {
  const { status, savedHosts, accountUserId, now = Date.now() } = input;
  if (!status) return unavailableRestoreDecision();
  if (status.phase === "unconfigured" || status.phase === "signed-out") {
    return { phase: status.phase, code: status.code, restore: [], withhold: [], alreadyLinked: [] };
  }
  // An account switch between the sign-in and this read must not replay the old
  // account's hosts onto this device.
  const foreignAccount = accountUserId !== null && status.userId !== accountUserId;
  const seen = new Set<string>();
  const restore: RestoreTarget[] = [];
  const withhold: WithheldHost[] = [];
  const alreadyLinked: string[] = [];
  for (const entry of status.entries) {
    const { offer } = entry;
    const identity = JSON.stringify([offer.serverId, offer.daemonPublicKeyB64]);
    if (seen.has(identity)) continue;
    seen.add(identity);
    const saved = savedHosts.find((host) => host.serverId === offer.serverId);
    const displayName = resolveHostDisplayName({
      label: saved?.label,
      hostname: saved?.hostname ?? offer.hostname,
      serverId: offer.serverId,
    });
    if (foreignAccount) {
      withhold.push({ serverId: offer.serverId, displayName, reason: "different-account" });
      continue;
    }
    if (Date.parse(entry.expiresAt) <= now) {
      withhold.push({ serverId: offer.serverId, displayName, reason: "expired" });
      continue;
    }
    if (saved) {
      const keys = relayKeys(saved.connections);
      if (keys.includes(offer.daemonPublicKeyB64)) {
        alreadyLinked.push(offer.serverId);
        continue;
      }
      withhold.push({
        serverId: offer.serverId,
        displayName,
        reason: keys.length > 0 ? "key-changed" : "unverified-identity",
      });
      continue;
    }
    restore.push({
      offer: {
        serverId: offer.serverId,
        daemonPublicKeyB64: offer.daemonPublicKeyB64,
        relayEndpoint: offer.relayEndpoint,
        relayUseTls: offer.relayUseTls,
      },
      displayName,
      platform: offer.platform ?? null,
    });
  }
  return { phase: status.phase, code: status.code, restore, withhold, alreadyLinked };
}
