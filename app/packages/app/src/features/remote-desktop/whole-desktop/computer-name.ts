import {
  HOST_DISPLAY_NAME_FALLBACK,
  hostDisplayName,
  resolveHostDisplayName,
  type HostProfile,
} from "@/types/host-connection";

/** Use the same saved host profile as the workspace header, including local aliases. */
export function desktopComputerName(
  host: Pick<HostProfile, "serverId" | "label" | "hostname"> | null | undefined,
  advertisedName: string | null,
): string {
  if (host) {
    const name = hostDisplayName(host);
    if (name !== HOST_DISPLAY_NAME_FALLBACK) return name;
  }
  if (advertisedName) {
    // server_info.hostname may be a raw .local hostname, not a display name.
    return resolveHostDisplayName({ advertisedName, hostname: advertisedName });
  }
  return "Computer";
}
