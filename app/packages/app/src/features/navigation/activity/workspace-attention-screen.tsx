import { useCallback, useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import { useIsFocused } from "expo-router/react-navigation";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import Monitor from "lucide-react-native/icons/monitor";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { BackHeader } from "@/components/headers/back-header";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { DestinationHeader } from "@/components/headers/destination-header";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { hostDisplayName } from "@/types/host-connection";
import { buildHostAgentDetailRoute, buildHostWorkspaceRoute } from "@/utils/host-routes";
import { clearAgentAttentionOnSelect } from "@/workspace/clear-agent-attention";
import {
  ActivityGroupedSections,
  ActivityNoMatchState,
  ActivityNoticeCard,
} from "./activity-screen";
import { useActivityAvailability } from "./availability";
import { useActivityItems } from "./hooks";
import { ClearNotificationsButton } from "./clear-notifications-button";
import {
  filterActivityItems,
  groupActivitySections,
  scopeActivityItems,
  type ActivityItem,
} from "./model";

interface WorkspaceAttentionProps {
  serverId: string;
  workspaceId: string;
  explorer?: boolean;
}

const ThemedMonitor = withUnistyles(Monitor);
const scopeIconMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.md,
});

/** A workspace destination independent of Activity navigation and persisted view filters. */
export function WorkspaceAttentionScreen(props: WorkspaceAttentionProps) {
  const focused = useIsFocused();
  return focused ? <WorkspaceAttentionContent {...props} /> : <View style={styles.container} />;
}

/** The retained Explorer host owns visibility and releases directory demand while hidden. */
export function WorkspaceAttentionExplorer(props: WorkspaceAttentionProps) {
  const active = useRetainedPanelActive();
  return active ? (
    <WorkspaceAttentionContent {...props} explorer />
  ) : (
    <View style={styles.container} />
  );
}

function WorkspaceAttentionContent({
  serverId,
  workspaceId,
  explorer = false,
}: WorkspaceAttentionProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const compact = useIsCompactFormFactor();
  const items = useActivityItems();
  const hosts = useHosts();
  const workspaceName = useSessionStore(
    (state) => state.sessions[serverId]?.workspaces.get(workspaceId)?.name,
  );
  const hostName = hosts.find((host) => host.serverId === serverId);
  const hostLabel = hostName ? hostDisplayName(hostName) : serverId;
  const scopedItems = useMemo(
    () => scopeActivityItems(items, { serverId, workspaceId }),
    [items, serverId, workspaceId],
  );
  const sections = useMemo(
    () => groupActivitySections(filterActivityItems(scopedItems, "needs_attention")),
    [scopedItems],
  );
  const serverIds = useMemo(() => [serverId], [serverId]);
  const hostLabels = useMemo(() => new Map([[serverId, hostLabel]]), [serverId, hostLabel]);
  const availability = useActivityAvailability(serverIds, scopedItems.length);
  const scopeLabel =
    workspaceName || scopedItems[0]?.workspaceName || t("activity.filter.selectedWorkspace");
  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(buildHostWorkspaceRoute(serverId, workspaceId));
  }, [router, serverId, workspaceId]);
  const openItem = useCallback(
    (item: ActivityItem) => {
      clearAgentAttentionOnSelect(item.serverId, item.agentId);
      router.push(buildHostAgentDetailRoute(item.serverId, item.agentId, item.workspaceId));
    },
    [router],
  );
  const title = t("sidebar.workspace.actions.agentsNeedingAttention");
  const showNotice =
    availability === "loading" ||
    availability === "offline" ||
    availability === "no-hosts" ||
    availability === "stale";
  const showEmpty = sections.length === 0 && (availability === "ready" || availability === "empty");

  return (
    <View
      style={[styles.container, explorer && styles.explorer]}
      testID={explorer ? "workspace-attention-explorer" : "workspace-attention-screen"}
    >
      {!explorer ? <BackHeader title={compact ? title : undefined} onBack={back} /> : null}
      <ScrollView contentContainerStyle={explorer ? styles.explorerBody : styles.scrollBody}>
        <View style={[styles.content, explorer && styles.explorerContent]}>
          <WorkspaceAttentionHeading
            explorer={explorer}
            compact={compact}
            title={title}
            scopeLabel={scopeLabel}
            hostLabel={hostLabel}
            serverId={serverId}
            workspaceId={workspaceId}
            clearDisabled={
              showNotice ||
              !scopedItems.some((item) => item.state === "ready" || item.state === "failed")
            }
          />
          <ActivityGroupedSections
            sections={sections}
            showHost={false}
            hostLabels={hostLabels}
            onOpen={openItem}
            dense={explorer}
            showProjectHeaders={false}
          />
          {showNotice ? <ActivityNoticeCard availability={availability} /> : null}
          {showEmpty ? (
            <ActivityNoMatchState computer={hostLabel} scopeLabel={scopeLabel} dense={explorer} />
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

function WorkspaceAttentionHeading({
  explorer,
  compact,
  title,
  scopeLabel,
  hostLabel,
  serverId,
  workspaceId,
  clearDisabled,
}: {
  explorer: boolean;
  compact: boolean;
  title: string;
  scopeLabel: string;
  hostLabel: string;
  serverId: string;
  workspaceId: string;
  clearDisabled: boolean;
}) {
  const clearAction = useMemo(
    () => (
      <ClearNotificationsButton
        key={JSON.stringify([serverId, workspaceId])}
        serverId={serverId}
        workspaceId={workspaceId}
        disabled={clearDisabled}
      />
    ),
    [serverId, workspaceId, clearDisabled],
  );
  return (
    <>
      {!explorer ? (
        <DestinationHeader
          title={title}
          subtitle={`${scopeLabel} · ${hostLabel}`}
          testID="workspace-attention-title"
          actions={clearAction}
        />
      ) : null}
      {compact || explorer ? (
        <View style={styles.scope} testID="workspace-attention-scope">
          <View style={styles.scopeContext}>
            <ThemedMonitor uniProps={scopeIconMapping} />
            <Text style={styles.computer} numberOfLines={1}>
              {hostLabel}
            </Text>
            <View style={styles.scopeDivider} />
            <Text style={explorer ? styles.explorerWorkspace : styles.workspace}>{scopeLabel}</Text>
          </View>
          {clearAction}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, backgroundColor: theme.colors.background },
  explorer: { backgroundColor: theme.colors.surfaceSidebar },
  explorerBody: { padding: theme.spacing[3] },
  explorerContent: { gap: theme.spacing[4] },
  explorerWorkspace: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    flexShrink: 1,
  },
  scrollBody: { paddingVertical: theme.spacing[6], paddingHorizontal: theme.spacing[4] },
  content: { width: "100%", maxWidth: 1120, alignSelf: "center", gap: theme.spacing[6] },
  scope: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    paddingBottom: theme.spacing[3],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  scopeDivider: {
    width: theme.borderWidth[1],
    height: theme.iconSize.md,
    backgroundColor: theme.colors.border,
  },
  scopeContext: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  workspace: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    flexShrink: 1,
  },
  computer: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
}));
