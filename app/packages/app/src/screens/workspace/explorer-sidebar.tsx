// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { useWorkspaceTabDrag } from "@/components/workspace-tab-drag-context";
import { StyleSheet } from "react-native-unistyles";
import { RetainedPanel } from "@/components/retained-panel";
import type { ExplorerSide } from "@/features/navigation/explorer-layout";
import { ExplorerSidebarTabConfiguration } from "@/screens/workspace/explorer-sidebar-tab-rail";
import { TitlebarDragSurface } from "@/components/desktop/titlebar-drag-surface";
import { WorkspacePanelHost } from "@/screens/workspace/workspace-panel-host";
import { deriveWorkspacePaneState } from "@/screens/workspace/workspace-pane-state";
import {
  WorkspaceDesktopTabsRow,
  type WorkspaceDesktopTabRowItem,
  type WorkspaceDesktopTabsRowProps,
} from "@/screens/workspace/workspace-desktop-tabs-row";
import type { WorkspacePaneContentModel } from "@/screens/workspace/workspace-pane-content";
import type { WorkspaceTabDescriptor } from "@/screens/workspace/workspace-tabs-types";
import type { SplitPane } from "@/stores/workspace-layout-store";
import type { WorkspaceTab } from "@/workspace-tabs/model";
import { controlSizingForLayout, ICON_BUTTON_SIZES } from "@/components/ui/control-geometry";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useTrailingRegionLayout } from "@/shell-layout/provider";
import { SPACING } from "@/styles/theme";
import { WindowChromeRegion, WindowChromeSafeArea } from "@/utils/desktop-window";
import { useWorkspaceScreenModel } from "@/workspace/context";
import type { WorkspaceRef } from "@/workspace/ref";

interface ExplorerSidebarDockProps extends Pick<
  WorkspaceDesktopTabsRowProps,
  | "setHoveredCloseTabKey"
  | "onCopyResumeCommand"
  | "onCopyAgentId"
  | "onCopyTerminalId"
  | "onReloadAgent"
  | "onCloseFinishedAgents"
  | "finishedAgentCount"
  | "onRenameTab"
  | "onExitFocusMode"
> {
  hoveredCloseTabKey: string | null;
  pane: SplitPane;
  uiTabs: WorkspaceTab[];
  workspace: WorkspaceRef;
  isWorkspaceFocused: boolean;
  paneFocusSuspended: boolean;
  closingTabIds: ReadonlySet<string>;
  onDetachTab?: (tabId: string) => Promise<void> | void;
  buildPaneContentModel: (input: {
    paneId: string;
    tab: WorkspaceTabDescriptor;
  }) => WorkspacePaneContentModel;
  /** Shows or hides the dock. Leads the tab row, away from the window buttons. */
  toggleAction?: ReactNode;
  /** The edge of the workspace the dock sits on. */
  side: ExplorerSide;
}

/** A dock shell over the shared panel host. It owns no workspace-pane capabilities. */
export function ExplorerSidebarDock({
  pane,
  uiTabs,
  workspace,
  isWorkspaceFocused,
  paneFocusSuspended,
  closingTabIds,
  onDetachTab,
  hoveredCloseTabKey,
  setHoveredCloseTabKey,
  onCopyResumeCommand,
  onCopyAgentId,
  onCopyTerminalId,
  onReloadAgent,
  onCloseFinishedAgents,
  finishedAgentCount,
  onRenameTab,
  onExitFocusMode,
  buildPaneContentModel,
  toggleAction,
  side,
}: ExplorerSidebarDockProps) {
  const { commands } = useWorkspaceScreenModel();
  const { activeDragTabId, tabDropPreview, externalDndContext } = useWorkspaceTabDrag();
  const isCompact = useIsCompactFormFactor();
  const trailing = useTrailingRegionLayout();
  const toggleActionWidth = toggleAction
    ? ICON_BUTTON_SIZES.large[controlSizingForLayout(isCompact)] + SPACING[1]
    : 0;
  const explorerTabRailWidth = Math.max(0, trailing.tabRailWidth - toggleActionWidth);
  const paneState = useMemo(() => deriveWorkspacePaneState({ pane, tabs: uiTabs }), [pane, uiTabs]);
  const tabs = useMemo(() => paneState.tabs.map((tab) => tab.descriptor), [paneState.tabs]);
  const activeTabId = paneState.activeTabId;
  const tabItems = useMemo<WorkspaceDesktopTabRowItem[]>(
    () =>
      tabs.map((tab) => ({
        tab,
        isActive: tab.tabId === activeTabId,
        isCloseHovered: hoveredCloseTabKey === tab.key,
        isClosingTab: closingTabIds.has(tab.tabId),
      })),
    [activeTabId, closingTabIds, hoveredCloseTabKey, tabs],
  );
  const handleSelectTab = useCallback(
    (tabId: string) => commands.tabs.selectInPane(pane.id, tabId),
    [commands, pane.id],
  );
  const handleReorderTabs = useCallback(
    (nextTabs: WorkspaceTabDescriptor[]) => {
      commands.tabs.reorder(
        pane.id,
        nextTabs.map((tab) => tab.tabId),
      );
    },
    [commands, pane.id],
  );

  const handleCloseTabsToLeft = useCallback(
    (tabId: string) => commands.tabs.closeToLeft(tabId, pane.id),
    [commands, pane.id],
  );
  const handleCloseTabsToRight = useCallback(
    (tabId: string) => commands.tabs.closeToRight(tabId, pane.id),
    [commands, pane.id],
  );
  const handleCloseOtherTabs = useCallback(
    (tabId: string) => commands.tabs.closeOthers(tabId, pane.id),
    [commands, pane.id],
  );

  const tabsRow = (
    <WorkspaceDesktopTabsRow
      host="explorer"
      launchPurpose="supporting"
      isFocused={isWorkspaceFocused}
      ownsKeyboardShortcuts={false}
      setHoveredCloseTabKey={setHoveredCloseTabKey}
      onCopyResumeCommand={onCopyResumeCommand}
      onCopyAgentId={onCopyAgentId}
      onCopyTerminalId={onCopyTerminalId}
      onReloadAgent={onReloadAgent}
      onCloseFinishedAgents={onCloseFinishedAgents}
      finishedAgentCount={finishedAgentCount}
      onRenameTab={onRenameTab}
      onCloseTabsToLeft={handleCloseTabsToLeft}
      onCloseTabsToRight={handleCloseTabsToRight}
      onCloseOtherTabs={handleCloseOtherTabs}
      focusModeEnabled={false}
      onExitFocusMode={onExitFocusMode}
      externalDndContext={externalDndContext}
      paneId={pane.id}
      tabs={tabItems}
      workspace={workspace}
      activeDragTabId={activeDragTabId}
      tabDropPreviewIndex={
        tabDropPreview?.paneId === pane.id ? tabDropPreview.indicatorIndex : null
      }
      onNavigateTab={handleSelectTab}
      onCloseTab={commands.tabs.close}
      onDetachTab={onDetachTab}
      onCreateNewTab={commands.tabs.openNewTab}
      onReorderTabs={handleReorderTabs}
      availableWidth={explorerTabRailWidth}
    />
  );

  return (
    <RetainedPanel active>
      <WindowChromeRegion corners={side === "left" ? "top-left" : "top-right"}>
        <View style={styles.dock} testID="workspace-explorer-sidebar">
          <TitlebarDragSurface style={styles.tabRailDragSurface}>
            <WindowChromeSafeArea placement="inline" style={styles.tabRail}>
              {toggleAction ? <View style={styles.toggleAction}>{toggleAction}</View> : null}
              <View style={styles.tabRow}>
                <ExplorerSidebarTabConfiguration
                  side={side}
                  paneId={pane.id}
                  tabs={tabs}
                  serverId={workspace.serverId}
                  workspaceId={workspace.workspaceId}
                  onCloseTab={commands.tabs.close}
                  onCreateNewTab={commands.tabs.openNewTab}
                >
                  {tabsRow}
                </ExplorerSidebarTabConfiguration>
              </View>
              <View pointerEvents="none" style={styles.tabRailDivider} />
            </WindowChromeSafeArea>
          </TitlebarDragSurface>
          <View style={styles.content}>
            <WorkspacePanelHost
              paneId={pane.id}
              tabs={tabs}
              activeTabId={activeTabId}
              workspace={workspace}
              isWorkspaceFocused={isWorkspaceFocused}
              isPaneFocused={!paneFocusSuspended}
              buildPaneContentModel={buildPaneContentModel}
            />
          </View>
        </View>
      </WindowChromeRegion>
    </RetainedPanel>
  );
}

const styles = StyleSheet.create((theme) => ({
  dock: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    backgroundColor: theme.colors.surfaceSidebar,
  },
  tabRailDragSurface: {
    position: "relative",
    flexShrink: 0,
  },
  tabRail: {
    position: "relative",
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    backgroundColor: theme.colors.surfaceSidebar,
  },
  tabRow: {
    flex: 1,
    minWidth: 0,
  },
  toggleAction: {
    marginLeft: theme.spacing[1],
  },
  tabRailDivider: {
    position: "absolute",
    right: 0,
    bottom: 0,
    left: 0,
    height: theme.borderWidth[1],
    backgroundColor: theme.colors.border,
  },
  content: {
    flex: 1,
    minHeight: 0,
    backgroundColor: theme.colors.surfaceSidebar,
  },
}));
