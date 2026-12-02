import type { HostPlatform } from "@getpaseo/protocol/host-directory";
import type { ReactElement } from "react";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { defaultHostAppearance, type HostAppearance } from "@/hosts/appearance";
import { HostConnectionLine } from "@/hosts/host-icon";
import { useHostRuntimeSnapshot, useHosts, type ActiveConnection } from "@/runtime/host-runtime";

/** A picker row's stored look and platform; the registry fills a caller's absent value. */
export function useHostPickerProfile(
  serverId: string,
  appearance?: HostAppearance,
): { appearance: HostAppearance; platform?: HostPlatform | null } {
  const profile = useHosts().find((candidate) => candidate.serverId === serverId);
  return {
    appearance: appearance ?? profile?.appearance ?? defaultHostAppearance(),
    platform: profile?.platform,
  };
}

/**
 * "Connected · <route>" when online and the caller asked for the route; otherwise just the
 * connection state, so every row says whether the computer is reachable.
 */
export function useHostConnectionDescription(
  serverId: string,
  showActiveConnection: boolean,
  formatActiveConnection: (connection: ActiveConnection) => string,
): string {
  const snapshot = useHostRuntimeSnapshot(serverId);
  const activeConnection = snapshot?.activeConnection ?? null;
  let statusLabel = "Offline";
  if (snapshot?.connectionStatus === "online") statusLabel = "Connected";
  else if (snapshot?.connectionStatus === "connecting") statusLabel = "Connecting";
  return showActiveConnection && activeConnection && snapshot?.connectionStatus === "online"
    ? `${statusLabel} · ${formatActiveConnection(activeConnection)}`
    : statusLabel;
}

// Omit standard web ports from direct connection labels.
function formatConnectionEndpoint(endpoint: string): string {
  return endpoint.replace(/:(?:443|80)$/, "");
}

// Socket/pipe transports have no host:port, so they read as "Local"; relays name their transport.
export function formatActiveConnectionLabel(connection: ActiveConnection): string {
  if (connection.type === "relay") return "Encrypted relay";
  if (connection.type === "directSocket" || connection.type === "directPipe") return "Local";
  return formatConnectionEndpoint(connection.endpoint);
}

/**
 * The "Connected · endpoint" line a host picker row shows when it was asked for the route.
 * Offline rows show nothing here: the trailing latency slot already says "Offline".
 */
export function HostConnectionDescription({ serverId }: { serverId: string }): ReactElement | null {
  const snapshot = useHostRuntimeSnapshot(serverId);
  const description = useHostConnectionDescription(serverId, true, formatActiveConnectionLabel);
  const status = snapshot?.connectionStatus;
  if (status !== "online" && status !== "connecting") return null;
  return (
    <Text style={styles.connectionDescription} numberOfLines={1}>
      {description}
    </Text>
  );
}

/** The row's second line: the route when asked for, otherwise the connection state. */
export function HostPickerConnectionLine({
  serverId,
  showActiveConnection,
}: {
  serverId: string;
  showActiveConnection?: boolean;
}): ReactElement {
  return showActiveConnection ? (
    <HostConnectionDescription serverId={serverId} />
  ) : (
    <HostConnectionLine serverId={serverId} />
  );
}

const styles = StyleSheet.create((theme) => ({
  connectionDescription: {
    fontSize: theme.fontSize.sm,
    lineHeight: 16,
    color: theme.colors.foregroundMuted,
    minWidth: 0,
  },
}));
