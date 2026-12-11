// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { hostDisplayName } from "@/types/host-connection";

export const ADD_HOST_OPTION_ID = "__add_host__";
export const ALL_HOSTS_OPTION_ID = "__all_hosts__";
export const ENABLE_BUILT_IN_DAEMON_OPTION_ID = "__enable_built_in_daemon__";
export const MANAGE_HOSTS_OPTION_ID = "__manage_hosts__";

export function getHostPickerLabel(
  hosts: Array<{ label: string; hostname?: string | null; serverId: string }>,
  value: string,
  config?: { includeAllHost?: boolean; includeAddHost?: boolean; allHostLabel?: string },
): string {
  const allHostLabel = config?.allHostLabel ?? "All computers";
  if (config?.includeAllHost && value === ALL_HOSTS_OPTION_ID) {
    return allHostLabel;
  }
  if (config?.includeAddHost && value === ADD_HOST_OPTION_ID) {
    return "Add host";
  }
  const host = hosts.find((candidate) => candidate.serverId === value);
  if (host) return hostDisplayName(host);
  return config?.includeAllHost ? allHostLabel : "Host";
}
