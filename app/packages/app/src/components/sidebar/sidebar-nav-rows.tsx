// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { router } from "expo-router";
import { useCallback, useMemo, useRef, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { SidebarHeaderRow } from "@/components/sidebar/sidebar-header-row";
import {
  useSidebarNavActions,
  type SidebarNavAction,
} from "@/components/sidebar/use-sidebar-nav-actions";
import { useSharedAppsNavState } from "@/components/sidebar/use-shared-apps-nav";
import { useActivityCounts } from "@/features/navigation/activity/hooks";
import { PluginSidebarItem } from "@/plugins/sidebar-items";
import { canCreateWorktreeForProjectKind } from "@/projects/host-projects";
import { selectHostFeature } from "@/runtime/host-features";
import { useSidebarNavItems, type SidebarNavItem } from "@/sidebar-nav";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { useSessionStore } from "@/stores/session-store";
import { selectWorkspace } from "@/stores/session-store-hooks/selectors";
import { buildNewWorkspaceRoute } from "@/utils/host-routes";

interface SidebarNavRowProps {
  onBeforeNavigate?: () => void;
}

interface SidebarNavRowsProps extends SidebarNavRowProps {
  /** Style for the group wrapper, which the sidebar owns. */
  style?: StyleProp<ViewStyle>;
  /** Sits to the right of the first row, which shrinks to make room. */
  firstRowTrailing?: ReactNode;
  /** Desktop composes the first visible row with other chrome, such as the sidebar toggle. */
  renderFirstRow?: (row: ReactNode) => ReactNode;
  /** Shows only the first row. The other items keep their order and visibility. */
  collapsed?: boolean;
}

/**
 * User-ordered navigation. Every item keeps its saved order and visibility. Shared apps keeps its
 * saved position like any other row; it is absent, not disabled, when this device has saved no
 * app-only connections. Renders nothing, not even the bordered group wrapper, when every item is
 * hidden and there is no `firstRowTrailing`.
 */
export function SidebarNavRows({
  style,
  onBeforeNavigate,
  firstRowTrailing,
  renderFirstRow,
  collapsed = false,
}: SidebarNavRowsProps) {
  const { items } = useSidebarNavItems("header");
  const actions = useSidebarNavActions();
  const { t } = useTranslation();
  // The same real Activity attention count as the project badge, from the shared selector.
  const counts = useActivityCounts();
  const sharedApps = useSharedAppsNavState();
  const groupRef = useRef<View | null>(null);
  const visibleItems = useMemo(
    () =>
      items.filter(
        (item) =>
          item.visible &&
          // Hidden rather than disabled when this device has saved none: an invitation nobody
          // can use yet is not a destination, and the viewer's own empty state asks for one.
          !(item.kind === "builtin" && item.id === "shared-apps" && !sharedApps.available),
      ),
    [items, sharedApps.available],
  );

  // A trailing control such as the compact close button stays reachable with every row hidden.
  if (visibleItems.length === 0 && !firstRowTrailing) return null;

  const renderRow = (item: SidebarNavItem<"header">, trailing?: ReactNode) => {
    if (item.kind === "plugin") {
      return (
        <PluginSidebarItem
          key={item.key}
          group={item.group}
          section="header"
          fallbackAnchorRef={groupRef}
          onBeforeNavigate={onBeforeNavigate}
        />
      );
    }
    return (
      <SidebarActionRow
        key={item.key}
        action={actions[item.id]}
        badge={item.id === "activity" ? counts.total : 0}
        trailingCount={item.id === "shared-apps" ? sharedApps.count : 0}
        trailing={trailing}
        onBeforeNavigate={onBeforeNavigate}
      />
    );
  };

  const [firstItem, ...remainingItems] = visibleItems;
  // The compact sidebar's close and collapse controls belong inside the first row's trailing
  // slot: the row's button then flexes against them instead of running beneath an overlay.
  const firstRowOwnsTrailing =
    Boolean(firstRowTrailing) && !renderFirstRow && firstItem?.kind === "builtin";
  const firstRow = firstItem
    ? renderRow(firstItem, firstRowOwnsTrailing ? firstRowTrailing : undefined)
    : null;
  const presentedFirstRow = firstRow && renderFirstRow ? renderFirstRow(firstRow) : firstRow;
  const remainingRows = remainingItems.map((item) => renderRow(item));
  return (
    <View
      ref={groupRef}
      collapsable={false}
      style={style}
      role="navigation"
      accessibilityLabel={t("sidebar.actions.navigation")}
    >
      {firstRowTrailing && !firstRowOwnsTrailing ? (
        <View style={styles.firstRow}>
          <View style={styles.firstRowItem}>{presentedFirstRow}</View>
          {firstRowTrailing}
        </View>
      ) : (
        presentedFirstRow
      )}
      {collapsed ? null : remainingRows}
    </View>
  );
}

function SidebarActionRow({
  action,
  badge,
  trailingCount = 0,
  trailing,
  onBeforeNavigate,
}: SidebarNavRowProps & {
  action: SidebarNavAction;
  badge: number;
  trailingCount?: number;
  trailing?: ReactNode;
}) {
  const { t } = useTranslation();
  const handlePress = useCallback(() => {
    // Search opens over the current screen, so canceling it returns to the open sidebar.
    if (action.id !== "search") onBeforeNavigate?.();
    action.onPress();
  }, [action, onBeforeNavigate]);
  return (
    <SidebarHeaderRow
      icon={action.icon}
      label={action.label}
      tooltip={t(`sidebar.tooltips.${action.id}`)}
      onPress={handlePress}
      isActive={action.isActive}
      testID={action.testID}
      variant="compact"
      shortcutKeys={action.shortcutKeys}
      badge={badge}
      trailingCount={trailingCount}
      trailing={trailing}
    />
  );
}

const styles = StyleSheet.create({
  // A definite width lets the first item give up room to the trailing controls instead of
  // running underneath them.
  firstRow: { flexDirection: "row", alignItems: "center", width: "100%" },
  firstRowItem: { flex: 1, minWidth: 0 },
});

export function resolveOpenNewWorkspaceRoute(
  sessionState: ReturnType<typeof useSessionStore.getState>,
  serverId: string | null,
  workspaceId: string | null,
) {
  if (!serverId) {
    return buildNewWorkspaceRoute();
  }

  const activeWorkspace = selectWorkspace(sessionState, serverId, workspaceId);
  // The next workspace starts where the active one is: with no project when it has none.
  if (activeWorkspace?.projectId === null) {
    const noProject = selectHostFeature(sessionState, serverId, "projectlessWorkspaces");
    return buildNewWorkspaceRoute({ serverId, noProject });
  }
  if (!activeWorkspace?.projectId || !activeWorkspace.projectRootPath) {
    return buildNewWorkspaceRoute({ serverId });
  }
  const supportsWorkspaceMultiplicity = selectHostFeature(
    sessionState,
    serverId,
    "workspaceMultiplicity",
  );
  if (
    !supportsWorkspaceMultiplicity &&
    !canCreateWorktreeForProjectKind(activeWorkspace.projectKind)
  ) {
    return buildNewWorkspaceRoute({ serverId });
  }
  return buildNewWorkspaceRoute({
    serverId,
    sourceDirectory: activeWorkspace.projectRootPath,
    projectId: activeWorkspace.projectId,
  });
}

/**
 * Opens New workspace in the active workspace's project when its host can make another one, or
 * with no project when the active workspace has none.
 */
export function useOpenNewWorkspace(onBeforeNavigate?: () => void): () => void {
  const activeWorkspaceSelection = useActiveWorkspaceSelection();
  const activeWorkspaceServerId = activeWorkspaceSelection?.serverId ?? null;
  const activeWorkspaceId = activeWorkspaceSelection?.workspaceId ?? null;

  return useCallback(() => {
    onBeforeNavigate?.();
    router.navigate(
      resolveOpenNewWorkspaceRoute(
        useSessionStore.getState(),
        activeWorkspaceServerId,
        activeWorkspaceId,
      ),
    );
  }, [activeWorkspaceId, activeWorkspaceServerId, onBeforeNavigate]);
}
