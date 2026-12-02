import { useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import type { WorkspaceCleanupHostClient } from "./contracts";
import { createDaemonWorkspaceCleanupBridge } from "./host-bridge";
import { WorkspaceCleanupPanel, type WorkspaceCleanupPanelProps } from "./panel";

export interface HostWorkspaceCleanupPanelProps {
  serverId: string;
  projectId: string;
  /** Context workspace from the Workspace tools entry; never preselected. */
  workspaceId?: string;
  /** False while the host panel is hidden; pauses automatic scanning. */
  active?: boolean;
}

/**
 * Public host-bound panel. The shared workspace route renders this component;
 * it composes the existing host runtime client, connection status, host label
 * and `server_info.features.workspaceCleanup` flag. It adds no navigation or
 * settings registration of its own.
 */
export function HostWorkspaceCleanupPanel(props: HostWorkspaceCleanupPanelProps) {
  const client = useHostRuntimeClient(props.serverId);
  const connected = useHostRuntimeIsConnected(props.serverId);
  const supported = useHostFeature(props.serverId, "workspaceCleanup");
  const host = useHosts().find((entry) => entry.serverId === props.serverId);
  const bridge = useMemo(
    () =>
      createDaemonWorkspaceCleanupBridge(client as unknown as WorkspaceCleanupHostClient | null),
    [client],
  );

  if (!supported) {
    return (
      <View style={styles.panel}>
        <Text style={styles.title}>Clean up workspaces</Text>
        <Text style={settingsStyles.rowHint}>
          Workspace cleanup needs a newer Amble host on this computer. Update the host, then reopen
          Workspace tools. (WORKSPACE_CLEANUP_UNAVAILABLE)
        </Text>
      </View>
    );
  }

  const panelProps: WorkspaceCleanupPanelProps = {
    bridge,
    computerName: host?.label || host?.hostname || "This computer",
    availability: connected ? "connected" : "disconnected",
    active: props.active ?? true,
    projectId: props.projectId,
    ...(props.workspaceId ? { focusWorkspaceId: props.workspaceId } : {}),
  };
  // A different computer or project must not reuse the previous model's
  // selection. The model also rebinds, but the key makes the boundary explicit.
  return <WorkspaceCleanupPanel key={`${props.serverId}:${props.projectId}`} {...panelProps} />;
}

const styles = StyleSheet.create((theme) => ({
  panel: { flexShrink: 1, minWidth: 0, gap: theme.spacing[3] },
  title: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
  },
}));
