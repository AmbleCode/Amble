import { useCallback, useMemo, useRef, useState } from "react";
import { useRouter } from "expo-router";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useHostFeatureAvailabilityMap } from "@/runtime/host-features";
import { generateMessageId } from "@/types/stream";
import { NativePreviewStartPanel, type NativePreviewStartPanelProps } from "./native-panel";
import { NativeEmptyState, NativeStatusIcon } from "./native-status";
import { NativeBuildDestination } from "./native-build-destination";
import type { ConnectedBuildPreviewInput } from "@/features/native-builds/connected-build";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { createWorkspaceFileTabTarget, type WorkspaceFileLocation } from "@/workspace/file-open";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { FOCUSED_PANE_PLACEMENT, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";

interface NativePreviewScreenProps extends NativePreviewStartPanelProps {
  allowConnectedBuild?: boolean;
}

function ConnectedNativePreview(input: ConnectedBuildPreviewInput) {
  const router = useRouter();
  const active = useRetainedPanelActive();
  const openSource = useCallback(
    (location: WorkspaceFileLocation) => {
      if (!active) return;
      const workspaceKey = buildWorkspaceTabPersistenceKey({
        serverId: input.serverId,
        workspaceId: input.workspaceId,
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
      router.push(buildHostWorkspaceRoute(input.serverId, input.workspaceId));
    },
    [active, input.serverId, input.workspaceId, router],
  );
  return <NativePreviewScreen {...input} allowConnectedBuild={false} onOpenSource={openSource} />;
}

function renderConnectedPreview(input: ConnectedBuildPreviewInput) {
  return (
    <ConnectedNativePreview
      key={JSON.stringify([input.serverId, input.workspaceId, input.projectId])}
      {...input}
    />
  );
}

/** One screen owns one app. Device-local workspace tabs supply distinct durable identities. */
export function NativePreviewScreen({
  allowConnectedBuild = true,
  ...props
}: NativePreviewScreenProps) {
  const hosts = useMemo(() => [props.serverId], [props.serverId]);
  const supported =
    useHostFeatureAvailabilityMap(hosts, "nativePreviewTabs").get(props.serverId) ?? null;
  const [instanceId] = useState(generateMessageId);
  const mode = useRef<boolean | null>(null);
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
  const local = (
    <NativePreviewStartPanel
      {...props}
      previewId={props.previewId ?? (mode.current ? instanceId : undefined)}
    />
  );
  return allowConnectedBuild ? (
    <NativeBuildDestination
      serverId={props.serverId}
      workspaceId={props.workspaceId}
      projectId={props.projectId}
      renderPreview={renderConnectedPreview}
    >
      {local}
    </NativeBuildDestination>
  ) : (
    local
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
