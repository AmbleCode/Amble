import { usePathname } from "expo-router";
import ChevronsUpDown from "lucide-react-native/icons/chevrons-up-down";
import Server from "lucide-react-native/icons/server";
import { useCallback, useMemo, type Ref } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { resolveHostPlatformIcon } from "@/components/icons/platform-mark-icons";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { useHostRuntimeConnectionStatus, useHosts } from "@/runtime/host-runtime";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { density } from "@/styles/density";
import { ICON_SIZE } from "@/styles/theme";
import { hostDisplayName } from "@/types/host-connection";
import { parseServerIdFromPathname } from "@/utils/host-routes";

const ThemedServer = withUnistyles(Server);
const ThemedChevrons = withUnistyles(ChevronsUpDown);

function ConnectionStatus({ serverId }: { serverId: string }) {
  const status = useHostRuntimeConnectionStatus(serverId);
  const connected = status === "online";
  let label = "Offline";
  if (connected) label = "Connected";
  else if (status === "connecting") label = "Connecting";
  return (
    <View
      accessible
      accessibilityLabel={label}
      testID="sidebar-host-connection-status"
      style={styles.connectionStatusRow}
    >
      <View
        style={[
          styles.connectionStatusIndicator,
          connected ? styles.connectionStatusConnected : styles.connectionStatusDisconnected,
        ]}
      />
      <Text style={styles.connectionStatus}>{label}</Text>
    </View>
  );
}

/**
 * The sidebar footer's computer card: the active computer's OS mark, name and connection
 * status. It is the trigger the host picker anchors to.
 */
export function SidebarHostCard({
  triggerRef,
  label,
  isOpen,
  compact,
  onPress,
}: {
  triggerRef: Ref<View>;
  label: string;
  isOpen: boolean;
  /** Shares the footer's line with the icon actions, so the card is as tall as they are. */
  compact: boolean;
  onPress: () => void;
}) {
  const hosts = useHosts();
  const activeWorkspace = useActiveWorkspaceSelection();
  // Plugin screens sit under /h/<serverId>/ but are not a workspace route, so the host in the URL
  // stands in for the active workspace; the first host is the last resort.
  const routeServerId = parseServerIdFromPathname(usePathname());
  const host =
    hosts.find((entry) => entry.serverId === activeWorkspace?.serverId) ??
    hosts.find((entry) => entry.serverId === routeServerId) ??
    hosts[0];
  // The card stands for one computer, so it shows that computer's OS; a host that never reported
  // a platform keeps the generic server icon.
  const triggerPlatform = host?.platform ?? null;
  const TriggerIcon = resolveHostPlatformIcon(triggerPlatform, ThemedServer);
  const connectionState = useMemo(() => ({ expanded: isOpen }), [isOpen]);
  const connectionStyle = useCallback(
    ({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
      styles.connectionCard,
      compact && styles.connectionCardCompact,
      (hovered || pressed || isOpen) && styles.connectionCardHighlighted,
    ],
    [isOpen, compact],
  );

  return (
    <Pressable
      ref={triggerRef}
      onPress={onPress}
      testID="sidebar-hosts-trigger"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={connectionState}
      style={connectionStyle}
    >
      <View testID={`sidebar-host-platform-${triggerPlatform ?? "generic"}`}>
        <TriggerIcon size={ICON_SIZE.md} uniProps={mutedIconColorMapping} />
      </View>
      <View style={styles.connectionText}>
        <Text numberOfLines={1} style={styles.connectionName}>
          {host ? hostDisplayName(host) : "Add a device"}
        </Text>
        {host ? (
          <ConnectionStatus serverId={host.serverId} />
        ) : (
          <Text style={styles.connectionStatus}>Connect a computer to get started</Text>
        )}
      </View>
      <ThemedChevrons size={14} uniProps={mutedIconColorMapping} />
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  connectionText: { flex: 1, minWidth: 0 },
  connectionStatusRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  connectionCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    minHeight: 52,
    borderRadius: theme.borderRadius.md,
  },
  // On a phone the card shares the footer's line, so it is as tall as the icon buttons beside it.
  connectionCardCompact: {
    minHeight: density.iconButton,
    paddingVertical: theme.spacing[1],
  },
  connectionCardHighlighted: { backgroundColor: theme.colors.surfaceSidebarHover },
  connectionName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  connectionStatus: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  connectionStatusIndicator: {
    width: 6,
    height: 6,
    borderRadius: theme.borderRadius.full,
  },
  connectionStatusConnected: { backgroundColor: theme.colors.statusSuccess },
  connectionStatusDisconnected: { backgroundColor: theme.colors.statusDanger },
}));
