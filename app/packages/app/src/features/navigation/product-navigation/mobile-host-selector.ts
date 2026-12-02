import type { HostRuntimeSnapshot } from "@/runtime/host-runtime";
import { hostDisplayName, type HostProfile } from "@/types/host-connection";
import {
  resolveHostConnectionPresentation,
  type HostConnectionPresentation,
} from "@/utils/host-connection-presentation";

/**
 * The mobile host card's summary: the one selected host's name, an aggregate
 * count for a real multi-select, the default first host while nothing has been
 * chosen yet, or the empty-state invitation.
 */
export function resolveMobileHostSelectorLabel(
  selectedHosts: readonly Pick<HostProfile, "serverId" | "label" | "hostname">[],
  hosts: readonly Pick<HostProfile, "serverId" | "label" | "hostname">[],
): string {
  if (selectedHosts.length === 1) {
    const host = selectedHosts[0];
    return host ? hostDisplayName(host) : "Choose computer";
  }
  if (selectedHosts.length > 1) return `${selectedHosts.length} computers`;
  const host = hosts[0];
  return host ? hostDisplayName(host) : "Choose computer";
}

/**
 * Which host the collapsed mobile host selector reports state for:
 * the single selected host, or the default first host while nothing
 * has been chosen yet. A mixed multi-select has no single state and
 * stays an aggregate label ("N computers").
 */
export function resolveMobileHostSelectorTarget(
  selectedHosts: readonly HostProfile[],
  hosts: readonly HostProfile[],
): HostProfile | null {
  if (selectedHosts.length === 1) return selectedHosts[0] ?? null;
  if (selectedHosts.length === 0 && hosts.length > 0) return hosts[0] ?? null;
  return null;
}

export function resolveMobileHostSelectorPresentation(input: {
  selectedHosts: readonly HostProfile[];
  hosts: readonly HostProfile[];
  snapshots: ReadonlyMap<string, HostRuntimeSnapshot | null>;
}): HostConnectionPresentation | null {
  const { selectedHosts, hosts, snapshots } = input;
  const host = resolveMobileHostSelectorTarget(selectedHosts, hosts);
  if (!host) return null;
  return resolveHostConnectionPresentation({
    host,
    snapshot: snapshots.get(host.serverId) ?? null,
  });
}
