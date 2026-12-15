import { useCallback, useMemo, useRef, useState } from "react";
import { useRouter } from "expo-router";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useHostFeatureAvailabilityMap } from "@/runtime/host-features";
import { generateMessageId } from "@/types/stream";
import { NativePreviewStartPanel, type NativePreviewStartPanelProps } from "./native-panel";
import { NativeConnectedPublish } from "./native-connected-publish";
import { NativeEmptyState, NativeStatusIcon } from "./native-status";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { createWorkspaceFileTabTarget, type WorkspaceFileLocation } from "@/workspace/file-open";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { FOCUSED_PANE_PLACEMENT, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";

interface NativePreviewScreenProps extends NativePreviewStartPanelProps {
  /** Retained for older callers; the same native panel owns local and connected targets. */
  allowConnectedBuild?: boolean;
}

/** One screen owns one app. Device-local workspace tabs supply distinct durable identities. */
export function NativePreviewScreen(props: NativePreviewScreenProps) {
  const router = useRouter();
  const panelActive = useRetainedPanelActive();
  const hosts = useMemo(() => [props.serverId], [props.serverId]);
  const supported =
    useHostFeatureAvailabilityMap(hosts, "nativePreviewTabs").get(props.serverId) ?? null;
  const [instanceId] = useState(generateMessageId);
  const mode = useRef<boolean | null>(null);
  const openConnectedSource = useCallback(
    (
      location: WorkspaceFileLocation,
      peer: { serverId: string; workspaceId: string; projectId: string },
    ) => {
      if (!panelActive) return;
      const workspaceKey = buildWorkspaceTabPersistenceKey({
        serverId: peer.serverId,
        workspaceId: peer.workspaceId,
      });
      if (!workspaceKey) return;
      const store = useWorkspaceLayoutStore.getState();
      const tabId = store.openTab({
        workspaceKey,
        target: createWorkspaceFileTabTarget(location),
        intent: "reveal",
        placement: FOCUSED_PANE_PLACEMENT,
      });
      if (!tabId) return;
      store.focusTab(workspaceKey, tabId);
      router.push(buildHostWorkspaceRoute(peer.serverId, peer.workspaceId));
    },
    [panelActive, router],
  );
  if (mode.current === null && supported !== null) mode.current = supported;
  if (props.previewId && supported === false) return <NativeEmptyState kind="outdated" />;
  if (mode.current === null)
    return (
      <View style={styles.connecting}>
        <NativeStatusIcon tone="busy" />
        <Text style={styles.note} accessibilityLiveRegion="polite">
          Connecting to native preview...
        </Text>
      </View>
    );
  return (
    <NativePreviewStartPanel
      {...props}
      onConnectedOpenSource={openConnectedSource}
      renderConnectedPublish={({ model, active: publishActive }) => (
        <NativeConnectedPublish model={model} active={publishActive} />
      )}
      previewId={props.previewId ?? (mode.current ? instanceId : undefined)}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  connecting: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[4],
  },
  note: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
