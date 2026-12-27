import { useCallback, useEffect, useState } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { RetainedPanel } from "@/components/retained-panel";
import {
  useHasHydratedWorkspaces,
  useWorkspace,
  useWorkspaceExists,
} from "@/stores/session-store-hooks";
import type { WorkspaceRef } from "@/workspace/ref";
import type { WorkspaceScreenModel } from "@/workspace/screen-model";
import { ShellLayoutFreezeBoundary } from "@/shell-layout/provider";
import { shouldKeepWorkspaceDeckEntryMounted } from "./workspace-deck-retention";
import { WorkspaceScreen } from "./workspace-screen";
import { WorkspacePairExplorerRegion } from "./workspace-pair-explorer-region";
import { WorkspaceCloseBesideButton } from "./workspace-close-beside-button";
import { WorkspaceCloseBesideProvider } from "./workspace-close-beside-context";
import { SidebarMenuToggle } from "@/components/headers/sidebar-menu-toggle";
import type { WorkspacePairSide } from "./workspace-pair-store";
import { WindowChromeRegion, WindowChromeSafeArea } from "@/utils/desktop-window";
import { getIsElectronRuntime } from "@/constants/layout";
import {
  TitlebarDragRegion,
  titlebarDragSurfaceStyle,
} from "@/components/desktop/titlebar-drag-region";
import {
  toolbarLabelTriggerStyle,
  type ToolbarLabelTriggerState,
} from "@/components/ui/toolbar-label-trigger";

const ThemedWindowChromeSafeArea = withUnistyles(WindowChromeSafeArea);
const headingPadding = (theme: Theme) => ({ horizontalPadding: theme.spacing[3] });
const paneSelectorStyle = (state: ToolbarLabelTriggerState) => [
  toolbarLabelTriggerStyle(state),
  styles.paneSelector,
];

export function WorkspacePairDeckEntry({
  selection,
  model,
  visible,
  focused,
  side,
  paired,
  fraction = 0.5,
  position = "left",
  onFocus,
  onCloseBeside,
  recoveryRequested,
  onUnmountInactive,
}: {
  selection: WorkspaceRef;
  model: WorkspaceScreenModel;
  visible: boolean;
  focused: boolean;
  side: WorkspacePairSide;
  paired: boolean;
  fraction?: number;
  position?: "left" | "right";
  onFocus(side: WorkspacePairSide): void;
  onCloseBeside(): void;
  recoveryRequested: boolean;
  onUnmountInactive(selection: WorkspaceRef): void;
}) {
  const hasHydratedWorkspaces = useHasHydratedWorkspaces(selection.serverId);
  const workspaceExists = useWorkspaceExists(selection.serverId, selection.workspaceId);
  const workspace = useWorkspace(selection.serverId, selection.workspaceId);
  const handleFocus = useCallback(() => onFocus(side), [onFocus, side]);
  const [paneWidth, setPaneWidth] = useState(0);
  const measurePane = useCallback(({ nativeEvent }: LayoutChangeEvent) => {
    if (nativeEvent.layout.width > 0) setPaneWidth(nativeEvent.layout.width);
  }, []);
  const shouldKeepMounted = shouldKeepWorkspaceDeckEntryMounted({
    isActive: visible,
    hasHydratedWorkspaces,
    workspaceExists,
  });

  useEffect(() => {
    if (!shouldKeepMounted) onUnmountInactive(selection);
  }, [onUnmountInactive, selection, shouldKeepMounted]);

  if (!shouldKeepMounted) return null;
  const pairedCorners = position === "left" ? "top-left" : "top-right";
  const workspaceName = workspace?.name ?? "Workspace";

  const screen = (
    <WorkspaceScreen
      workspace={selection}
      model={model}
      isRouteVisible={visible}
      isFocused={focused}
      recoveryRequested={focused && recoveryRequested}
    />
  );

  return (
    <WindowChromeRegion corners={paired ? pairedCorners : "both"}>
      <View
        style={visible ? [styles.deckPane, paired && { flexGrow: fraction }] : styles.hiddenPane}
        onPointerDown={visible ? handleFocus : undefined}
        onLayout={measurePane}
      >
        {visible && paired ? (
          <ThemedWindowChromeSafeArea
            uniProps={headingPadding}
            placement="inline"
            testID={`workspace-pair-heading-${selection.serverId}:${selection.workspaceId}`}
            style={[
              styles.paneHeading,
              focused && styles.paneHeadingFocused,
              getIsElectronRuntime() && (titlebarDragSurfaceStyle as never),
            ]}
          >
            <TitlebarDragRegion />
            {/* Neither screen owns the window corner in a pair, so the left heading does. */}
            <SidebarMenuToggle />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={workspaceName}
              aria-pressed={focused}
              onPress={handleFocus}
              style={paneSelectorStyle}
            >
              <Text style={styles.paneTitle} numberOfLines={1}>
                {workspaceName}
              </Text>
            </Pressable>
            {/* Keep a drag target even when a long title fills a minimum-width pane. */}
            <View style={styles.paneDragSpace} testID="workspace-pair-drag-space" />
            {side === "secondary" ? <WorkspaceCloseBesideButton onPress={onCloseBeside} /> : null}
          </ThemedWindowChromeSafeArea>
        ) : null}
        <WindowChromeRegion corners={paired ? "none" : "both"}>
          <RetainedPanel
            active={visible}
            testID={`workspace-deck-entry-${selection.serverId}:${selection.workspaceId}`}
          >
            <WorkspaceCloseBesideProvider value={side === "secondary" ? onCloseBeside : null}>
              <ShellLayoutFreezeBoundary frozen={!visible}>
                <WorkspacePairExplorerRegion
                  workspace={selection}
                  paired={paired && visible}
                  paneWidth={paneWidth}
                >
                  {screen}
                </WorkspacePairExplorerRegion>
              </ShellLayoutFreezeBoundary>
            </WorkspaceCloseBesideProvider>
          </RetainedPanel>
        </WindowChromeRegion>
      </View>
    </WindowChromeRegion>
  );
}

const styles = StyleSheet.create((theme) => ({
  deckPane: { flex: 1, minWidth: 0 },
  hiddenPane: { display: "none" },
  paneHeading: {
    position: "relative",
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    backgroundColor: theme.colors.surface1,
    borderBottomWidth: 1,
    borderColor: theme.colors.border,
  },
  paneHeadingFocused: { borderBottomWidth: 2, borderColor: theme.colors.foreground },
  paneSelector: { minHeight: theme.spacing[8] },
  paneDragSpace: { flex: 1, minWidth: theme.spacing[12], alignSelf: "stretch" },
  paneTitle: {
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
}));
