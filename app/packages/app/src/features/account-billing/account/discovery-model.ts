import type { HostDirectoryStatus } from "@getpaseo/protocol/host-directory";
import type { HostAppearance } from "@/hosts/appearance";
import { resolveHostDisplayName, type HostProfile } from "@/types/host-connection";

export type DiscoveredHostRelation = "discovered" | "saved" | "unverified" | "key-changed";
export type HostPlatform = "macos" | "windows" | "linux";

const HOST_PLATFORMS = new Set<string>(["macos", "windows", "linux"]);

export function resolveHostPlatform(source: unknown): HostPlatform | null {
  const value =
    source !== null && typeof source === "object"
      ? (source as { platform?: unknown }).platform
      : undefined;
  return typeof value === "string" && HOST_PLATFORMS.has(value) ? (value as HostPlatform) : null;
}

// Stable across lease renewals: a host that keeps checking in has a new expiry
// every poll, but the same serverId and pinned key. Identity must never include
// the expiry or any time-varying field, or every refresh looks like a new host
// and re-announces it (repeat pairing / double-pair).
export const hostIdentityKey = (entry: HostDirectoryStatus["entries"][number]): string =>
  JSON.stringify([entry.offer.serverId, entry.offer.daemonPublicKeyB64]);

export interface DiscoveredHost {
  entry: HostDirectoryStatus["entries"][number];
  relation: DiscoveredHostRelation;
  /** Never the bare server id. Saved label > directory OS hostname > fallback. */
  displayName: string;
  /** Host operating system for the icon, or null when the host did not say. */
  platform: HostPlatform | null;
  /** The icon and color chosen on this device, or null for a computer not saved here. */
  appearance: HostAppearance | null;
}

type SavedHostIdentity = Pick<HostProfile, "serverId" | "connections"> & {
  label?: string | null;
  hostname?: string | null;
  platform?: string | null;
  appearance?: HostAppearance;
};

function savedProfileForEntry(
  entry: HostDirectoryStatus["entries"][number],
  saved: readonly SavedHostIdentity[],
): SavedHostIdentity | undefined {
  return saved.find(
    (profile) =>
      profile.serverId === entry.offer.serverId &&
      profile.connections.some(
        (connection) =>
          connection.type === "relay" &&
          connection.daemonPublicKeyB64 === entry.offer.daemonPublicKeyB64,
      ),
  );
}

/** Retain only directory identities already pinned in the local saved registry. */
export function savedDirectoryEntries(
  entries: HostDirectoryStatus["entries"],
  saved: readonly SavedHostIdentity[],
): HostDirectoryStatus["entries"] {
  return entries.filter((entry) => savedProfileForEntry(entry, saved) !== undefined);
}

/** Expired directory leases cannot certify reachability, but saved identities stay visible. */
export function reconcileRetainedSavedHosts(
  entries: HostDirectoryStatus["entries"],
  saved: readonly SavedHostIdentity[],
): DiscoveredHost[] {
  return entries.flatMap((entry) => {
    const profile = savedProfileForEntry(entry, saved);
    if (!profile) return [];
    return [
      {
        entry,
        relation: "saved" as const,
        displayName: resolveHostDisplayName({
          label: profile.label,
          hostname: profile.hostname ?? entry.offer.hostname,
          serverId: entry.offer.serverId,
        }),
        platform: resolveHostPlatform(profile) ?? resolveHostPlatform(entry.offer),
        appearance: profile.appearance ?? null,
      },
    ];
  });
}

/** Presentation only. An ID match without a pinned key is never a saved identity match. */
export function reconcileDiscoveredHosts(
  entries: HostDirectoryStatus["entries"],
  saved: readonly SavedHostIdentity[],
  now = Date.now(),
): DiscoveredHost[] {
  const current = entries.filter((entry) => Date.parse(entry.expiresAt) > now);
  return current.map((entry) => {
    const { serverId, daemonPublicKeyB64 } = entry.offer;
    const profiles = saved.filter((profile) => profile.serverId === serverId);
    const keys = profiles.flatMap((profile) =>
      profile.connections.flatMap((connection) =>
        connection.type === "relay" ? [connection.daemonPublicKeyB64] : [],
      ),
    );
    const conflict =
      keys.some((key) => key !== daemonPublicKeyB64) ||
      current.some(
        (candidate) =>
          candidate.offer.serverId === serverId &&
          candidate.offer.daemonPublicKeyB64 !== daemonPublicKeyB64,
      );
    let relation: DiscoveredHostRelation = "discovered";
    if (profiles.length) relation = "unverified";
    if (keys.includes(daemonPublicKeyB64)) relation = "saved";
    if (conflict) relation = "key-changed";
    const displayName = resolveHostDisplayName({
      label: profiles[0]?.label,
      hostname: profiles[0]?.hostname ?? entry.offer.hostname,
      serverId,
    });
    const platform = resolveHostPlatform(entry.offer) ?? resolveHostPlatform(profiles[0]);
    return {
      entry: { ...entry, offer: { ...entry.offer } },
      relation,
      displayName,
      platform,
      appearance: profiles[0]?.appearance ?? null,
    };
  });
}
