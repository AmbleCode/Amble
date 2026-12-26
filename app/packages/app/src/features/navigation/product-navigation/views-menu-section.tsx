import { createElement, useCallback, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import Monitor from "lucide-react-native/icons/monitor";
import MonitorSmartphone from "lucide-react-native/icons/monitor-smartphone";
import { View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import type { Theme } from "@/styles/theme";
import { useWorkspaceViewActions } from "./view-actions-store";

const ThemedMonitor = withUnistyles(Monitor);
const ThemedMonitorSmartphone = withUnistyles(MonitorSmartphone);

const mutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const iconProps = { size: 16, uniProps: mutedMapping };
const appLeading = createElement(ThemedMonitorSmartphone, iconProps);
const desktopLeading = createElement(ThemedMonitor, iconProps);

const viewOpenState = { expanded: true, selected: true } as const;

/**
 * What the Play button needs from the views host: whether the menu carries Views (the host is
 * publishing a workspace), and, while the app or simulator is showing, the state for its trigger.
 */
export function useWorkspaceViewsMenu() {
  const hasViews = useWorkspaceViewActions((state) => !!state.actions?.hasWorkspace);
  const viewOpen = useWorkspaceViewActions(
    (state) => (state.actions?.selected ?? "agent") !== "agent",
  );
  return { hasViews, viewOpen, triggerState: viewOpen ? viewOpenState : undefined };
}

/** The accent dot on the Play icon while the app or simulator is open. */
export function ViewOpenDot({ open }: { open: boolean }): ReactElement | null {
  return open ? <View style={styles.dot} testID="workspace-scripts-view-dot" /> : null;
}

/**
 * One row that opens the destination sheet: the app preview, the simulator or a computer's whole
 * desktop. The sheet lists every place the app can open, so the menus carry this single row
 * instead of one row per destination. Choosing there saves the destination and opens it.
 */
export function WorkspaceOpenAppMenuItem(): ReactElement | null {
  const { t } = useTranslation();
  const actions = useWorkspaceViewActions((state) => state.actions);
  const setTargetPickerOpen = useWorkspaceViewActions((state) => state.setTargetPickerOpen);
  const openDestinations = useCallback(() => setTargetPickerOpen(true), [setTargetPickerOpen]);
  if (!actions?.hasWorkspace) return null;
  return (
    <DropdownMenuItem
      testID="workspace-open-app"
      leading={actions.opensDesktop ? desktopLeading : appLeading}
      disabled={!actions.hasAppTarget}
      onSelect={openDestinations}
    >
      {t("workspaceChrome.nav.openApp", { defaultValue: "Open app or desktop" })}
    </DropdownMenuItem>
  );
}

const styles = StyleSheet.create((theme) => ({
  dot: {
    position: "absolute",
    top: -3,
    left: 10,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.accentBright,
  },
}));
