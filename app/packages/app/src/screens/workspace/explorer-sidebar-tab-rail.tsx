// Modified by Amble: retain Explorer configuration around the shared tab row.
import { useCallback, useMemo, type ComponentType, type ReactNode } from "react";
import ArrowLeftToLine from "lucide-react-native/icons/arrow-left-to-line";
import ArrowRightToLine from "lucide-react-native/icons/arrow-right-to-line";
import Plus from "lucide-react-native/icons/plus";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  useExplorerPlacementStore,
  type ExplorerSide,
} from "@/features/navigation/explorer-layout";
import { getPanelManifest } from "@/panels/panel-manifest";
import type { PanelIconProps } from "@/panels/panel-registry";
import type { WorkspaceTabDescriptor } from "@/screens/workspace/workspace-tabs-types";
import {
  useWorkspaceTabLaunchCatalog,
  type WorkspaceTabLaunchItem,
} from "@/workspace-tabs/launcher";
import { useGithubPanelAvailability } from "@/git/repository-panel";
import { useStorePublishAvailability } from "@/features/store-publishing/publish-availability";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import type { Theme } from "@/styles/theme";

const mutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const ThemedArrowLeft = withUnistyles(ArrowLeftToLine);
const ThemedArrowRight = withUnistyles(ArrowRightToLine);
const ThemedPlus = withUnistyles(Plus);
const ThemedReset = withUnistyles(RotateCcw);
const plusIcon = <ThemedPlus size={14} uniProps={mutedColorMapping} />;
const resetIcon = <ThemedReset size={14} uniProps={mutedColorMapping} />;
const ThemedCatalogIcon = withUnistyles(function CatalogIcon({
  Icon,
  color = "",
}: {
  Icon: ComponentType<PanelIconProps>;
  color?: string;
}) {
  return <Icon size={14} color={color} />;
});

function ConfigurationItem({
  item,
  paneId,
  tab,
  onCloseTab,
}: {
  item: WorkspaceTabLaunchItem;
  paneId: string;
  tab: WorkspaceTabDescriptor | null;
  onCloseTab: (tabId: string) => Promise<void> | void;
}) {
  const leading = useMemo(
    () => (item.Icon ? <ThemedCatalogIcon Icon={item.Icon} uniProps={mutedColorMapping} /> : null),
    [item.Icon],
  );
  const select = useCallback(() => {
    if (tab) {
      void onCloseTab(tab.tabId);
      return;
    }
    item.launch({ kind: "open", paneId });
  }, [item, onCloseTab, paneId, tab]);
  return (
    <ContextMenuItem
      leading={leading}
      selected={Boolean(tab)}
      showSelectedCheck
      disabled={!tab && item.disabled}
      onSelect={select}
    >
      {item.label}
    </ContextMenuItem>
  );
}

/** Placement and singleton visibility keep their existing settings and close guards. */
export function ExplorerSidebarTabConfiguration({
  side,
  paneId,
  tabs,
  serverId,
  workspaceId,
  onCloseTab,
  onCreateNewTab,
  children,
}: {
  side: ExplorerSide;
  paneId: string;
  tabs: WorkspaceTabDescriptor[];
  serverId: string;
  workspaceId: string;
  onCloseTab: (tabId: string) => Promise<void> | void;
  onCreateNewTab: (input: { paneId?: string }) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const workspaceKey = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
  const preferredSide = useExplorerPlacementStore((state) =>
    workspaceKey ? state.sideByWorkspace[workspaceKey] : undefined,
  );
  const setSide = useExplorerPlacementStore((state) => state.setSide);
  const moveSide = useCallback(() => {
    if (workspaceKey) setSide(workspaceKey, side === "right" ? "left" : "right");
  }, [workspaceKey, setSide, side]);
  const automatic = useCallback(() => {
    if (workspaceKey) setSide(workspaceKey, null);
  }, [workspaceKey, setSide]);
  const groups = useWorkspaceTabLaunchCatalog({
    serverId,
    purpose: "supporting",
    host: "explorer",
    surface: "panel",
  });
  const githubPluginAvailable = useGithubPanelAvailability(serverId).kind === "available";
  const publishAvailable = useStorePublishAvailability({ serverId, workspaceId });
  // The Agents attention tab is retired, GitHub needs its plugin and Publish needs permission;
  // each stays hidden here.
  const items = groups
    .flatMap((group) => group.items)
    .filter((item) => getPanelManifest(item.panelKind).singleton)
    .filter(
      (item) =>
        item.panelKind !== "workspace_attention" &&
        (githubPluginAvailable || item.panelKind !== "repository") &&
        (publishAvailable || item.panelKind !== "publish"),
    );
  const createNewTab = useCallback(() => onCreateNewTab({ paneId }), [onCreateNewTab, paneId]);
  const moveIcon = useMemo(
    () =>
      side === "right" ? (
        <ThemedArrowLeft size={14} uniProps={mutedColorMapping} />
      ) : (
        <ThemedArrowRight size={14} uniProps={mutedColorMapping} />
      ),
    [side],
  );
  return (
    <ContextMenu>
      <ContextMenuTrigger contextOnly style={styles.track} testID="explorer-sidebar-tab-rail">
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent align="start" minWidth={200} testID="explorer-sidebar-tab-configuration">
        <ContextMenuItem leading={plusIcon} onSelect={createNewTab}>
          {t("workspace.tabs.actions.newTab")}
        </ContextMenuItem>
        <ContextMenuSeparator />
        {items.map((item) => (
          <ConfigurationItem
            key={item.id}
            item={item}
            paneId={paneId}
            tab={tabs.find((tab) => tab.target.kind === item.panelKind) ?? null}
            onCloseTab={onCloseTab}
          />
        ))}
        <ContextMenuSeparator />
        <ContextMenuItem leading={moveIcon} onSelect={moveSide} disabled={!workspaceKey}>
          {t(
            side === "right"
              ? "workspace.tabs.explorerSidebar.moveLeft"
              : "workspace.tabs.explorerSidebar.moveRight",
          )}
        </ContextMenuItem>
        {preferredSide ? (
          <ContextMenuItem leading={resetIcon} onSelect={automatic}>
            {t("workspace.tabs.explorerSidebar.automaticPlacement")}
          </ContextMenuItem>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  );
}
const styles = StyleSheet.create({ track: { flex: 1, minWidth: 0 } });
