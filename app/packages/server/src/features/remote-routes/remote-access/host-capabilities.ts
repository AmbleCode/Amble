import type { HostRemoteAccess } from "@getpaseo/protocol/messages";

/** Effective current-host policy; never persists defaults or enables the legacy peer gate. */
export function resolveHostRemoteAccessPolicy(
  policy: HostRemoteAccess | undefined,
  legacyPeerEnabled?: boolean,
): HostRemoteAccess {
  return {
    ...policy,
    orchestration: policy?.orchestration ?? {
      enabled: legacyPeerEnabled ?? true,
      minimumRole: "owner",
    },
  };
}

export type RemoteRole = "owner" | "viewer";
export type HostCapability = keyof HostRemoteAccess;

/**
 * Owner decision (2026-11-12): there are no per-action host rules. Any paired Owner
 * connection may use every capability; only a viewer (an app-only share) is
 * confined to its shared app. The saved `features.remoteAccess` policy is still parsed and
 * persisted so older hosts and clients keep working (`COMPAT(hostRulesRetired)`), but it no
 * longer gates anything. `capability` stays in the signature for those callers.
 */
export function allowsHostCapability(
  _policy: HostRemoteAccess | undefined,
  _capability: HostCapability,
  role: RemoteRole,
): boolean {
  return role !== "viewer";
}

export type HostCapabilityDenial = "disabled" | "role";

/**
 * Why `allowsHostCapability` refuses. Only a viewer is ever refused, and only because of its
 * role. Null when the capability is allowed.
 */
export function hostCapabilityDenial(
  policy: HostRemoteAccess | undefined,
  capability: HostCapability,
  role: RemoteRole,
): HostCapabilityDenial | null {
  return allowsHostCapability(policy, capability, role) ? null : "role";
}
