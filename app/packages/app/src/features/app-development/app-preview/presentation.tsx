import {
  createContext,
  useContext,
  useCallback,
  useLayoutEffect,
  useState,
  useMemo,
  type ReactNode,
} from "react";
import { View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { create } from "zustand";
import { Button } from "@/components/ui/button";
import { getIsElectron } from "@/constants/platform";
import {
  collectAllPanes,
  collectAllTabs,
  findPaneById,
  findPaneContainingTab,
  useWorkspaceLayoutStore,
} from "@/stores/workspace-layout-store";
import type { WorkspaceTab } from "@/workspace-tabs/model";

import { StudioFrame } from "./presentation-frame";
import { resolveStudioDockPaneId } from "./studio-dock";

const ExpansionContext = createContext({
  available: false,
  expanded: false,
  toggle: () => {},
  controlsOpen: false,
  openControls: () => {},
  closeControls: () => {},
  registerToolbarControls: (): (() => void) => () => {},
  showAgent: () => {},
});
export const useStudioExpansion = () => useContext(ExpansionContext);
const CornerContext = createContext(false);
export const useStudioCorner = () => useContext(CornerContext);

export function isStudioTab(tab: Pick<WorkspaceTab, "target" | "state">): boolean {
  const state = tab.state;
  return (
    tab.target.kind === "browser" &&
    typeof state === "object" &&
    state !== null &&
    !Array.isArray(state) &&
    state.ambleView === "studio"
  );
}

interface StudioFullScreenRequest {
  /** The tab that asked, focused again when the person leaves full screen. */
  returnTabId: string | null;
}

const useStudioFullScreenRequests = create<{
  byKey: Record<string, StudioFullScreenRequest>;
}>(() => ({ byKey: {} }));

function fullScreenRequestKey(workspaceKey: string, tabId: string) {
  return `${workspaceKey}\u0000${tabId}`;
}

/**
 * Shows an existing Studio tab full screen, in place: the tab, its browser and any
 * private guest keep their identity, because the retained panel renders it as usual.
 * In memory only; nothing is persisted, started or opened. The request is consumed
 * when that tab's presentation mounts or is already mounted.
 */
export function presentStudioFullScreen(input: {
  workspaceKey: string;
  studioTabId: string;
  returnTabId: string | null;
}): boolean {
  const store = useWorkspaceLayoutStore.getState();
  const tab = store
    .getWorkspaceTabs(input.workspaceKey)
    .find((entry) => entry.tabId === input.studioTabId);
  if (!tab || !isStudioTab(tab)) return false;
  useStudioFullScreenRequests.setState((state) => ({
    byKey: {
      ...state.byKey,
      [fullScreenRequestKey(input.workspaceKey, input.studioTabId)]: {
        returnTabId: input.returnTabId,
      },
    },
  }));
  store.focusTab(input.workspaceKey, input.studioTabId);
  return true;
}

function consumeStudioFullScreenRequest(key: string) {
  useStudioFullScreenRequests.setState((state) => {
    if (!(key in state.byKey)) return state;
    const { [key]: _consumed, ...rest } = state.byKey;
    return { byKey: rest };
  });
}

/** Changes presentation only: the retained panel and its resident guest keep their identity. */
export function StudioPresentation({
  enabled,
  visible,
  corner,
  workspaceKey,
  tabId,
  children,
}: {
  enabled: boolean;
  visible: boolean;
  corner: boolean;
  workspaceKey: string;
  tabId: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [toolbarControls, setToolbarControls] = useState(0);
  const registerToolbarControls = useCallback(() => {
    setToolbarControls((count) => count + 1);
    return () => setToolbarControls((count) => Math.max(0, count - 1));
  }, []);
  // Set only by a full-screen request, e.g. from this computer's app view.
  const [returnTabId, setReturnTabId] = useState<string | null>(null);
  const requestKey = fullScreenRequestKey(workspaceKey, tabId);
  const request = useStudioFullScreenRequests((state) => state.byKey[requestKey]);
  useLayoutEffect(() => {
    if (!request || !enabled) return;
    setExpanded(true);
    setControlsOpen(false);
    setReturnTabId(request.returnTabId);
    consumeStudioFullScreenRequest(requestKey);
  }, [request, requestKey, enabled]);
  const openControls = useCallback(() => setControlsOpen(true), []);
  const closeControls = useCallback(() => setControlsOpen(false), []);
  /** Leaves full screen for the view that asked, when it still exists. */
  const returnToOrigin = useCallback(() => {
    setExpanded(false);
    setControlsOpen(false);
    setReturnTabId(null);
    const store = useWorkspaceLayoutStore.getState();
    if (
      returnTabId &&
      store.getWorkspaceTabs(workspaceKey).some((tab) => tab.tabId === returnTabId)
    )
      store.focusTab(workspaceKey, returnTabId);
  }, [returnTabId, workspaceKey]);
  const toggle = useCallback(() => {
    if (expanded && returnTabId) {
      returnToOrigin();
      return;
    }
    setExpanded((value) => !value);
    setControlsOpen(false);
  }, [expanded, returnTabId, returnToOrigin]);
  const showAgent = useCallback(() => {
    setExpanded(false);
    setControlsOpen(false);
    setReturnTabId(null);
    const store = useWorkspaceLayoutStore.getState();
    const layout = store.layoutByWorkspace[workspaceKey];
    const agent =
      layout &&
      collectAllTabs(layout.root).find(
        (tab) => tab.target.kind === "agent" || tab.target.kind === "draft",
      );
    if (agent) store.focusTab(workspaceKey, agent.tabId);
  }, [workspaceKey]);
  const expansion = useMemo(
    () => ({
      available: enabled && getIsElectron(),
      expanded,
      toggle,
      controlsOpen,
      openControls,
      closeControls,
      registerToolbarControls,
      showAgent,
    }),
    [
      enabled,
      expanded,
      toggle,
      controlsOpen,
      openControls,
      closeControls,
      registerToolbarControls,
      showAgent,
    ],
  );
  const sidePaneId = useWorkspaceLayoutStore(
    (state) => state.sidePaneIdByWorkspace[workspaceKey] ?? null,
  );
  /**
   * Expands the Studio into a standard pane below the agent panel. The tab keeps
   * its identity, so the resident guest is parked and re-presented rather than
   * recreated. A layout that cannot split (depth or host gate) keeps the old
   * reveal behavior instead of leaving the button inert.
   */
  const dockStudio = useCallback(() => {
    const store = useWorkspaceLayoutStore.getState();
    const layout = store.layoutByWorkspace[workspaceKey];
    const studioPane = layout ? findPaneContainingTab(layout.root, tabId) : null;
    const sidePaneIdForWorkspace = store.sidePaneIdByWorkspace[workspaceKey] ?? null;
    const targetPaneId = resolveStudioDockPaneId({
      studioPaneId: studioPane?.id ?? null,
      sidePane:
        layout && sidePaneIdForWorkspace ? findPaneById(layout.root, sidePaneIdForWorkspace) : null,
    });
    const dockedPaneId = targetPaneId
      ? store.splitPane(workspaceKey, { tabId, targetPaneId, position: "bottom" })
      : null;
    if (!dockedPaneId) {
      store.focusTab(workspaceKey, tabId);
    }
  }, [workspaceKey, tabId]);
  return (
    <ExpansionContext value={expansion}>
      <CornerContext value={corner && !expanded}>
        <StudioFrame
          enabled={enabled}
          visible={visible}
          corner={corner}
          expanded={expanded}
          onExitExpanded={toggle}
          onShowAgent={showAgent}
          onShowControls={openControls}
          showFloatingActions={toolbarControls === 0}
          {...(returnTabId ? { exitLabel: t("localApps.backToApps") } : {})}
          sidePaneId={sidePaneId}
        >
          <View
            style={corner && !expanded ? styles.corner : styles.center}
            testID={corner && !expanded ? "studio-corner" : undefined}
          >
            {corner && !expanded ? (
              <View style={styles.header}>
                <Button size="sm" variant="ghost" testID="studio-expand" onPress={dockStudio}>
                  Expand Studio
                </Button>
              </View>
            ) : null}
            {children}
          </View>
        </StudioFrame>
      </CornerContext>
    </ExpansionContext>
  );
}
const styles = StyleSheet.create((theme) => ({
  center: { flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 },
  corner: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    overflow: "hidden",
    boxShadow: "0 8px 32px rgba(0,0,0,0.25)",
  },
  header: {
    flexDirection: "row",
    justifyContent: "flex-start",
    paddingHorizontal: 12,
    gap: 12,
    minHeight: 46,
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
}));

export function useStudioSidePanel(workspaceKey: string, paneId: string) {
  const layout = useWorkspaceLayoutStore((state) => state.layoutByWorkspace[workspaceKey]);
  const sideId = useWorkspaceLayoutStore((state) => state.sidePaneIdByWorkspace[workspaceKey]);
  const { height } = useWindowDimensions();
  const panes = layout ? collectAllPanes(layout.root) : [];
  const tabs = layout ? collectAllTabs(layout.root) : [];
  const studio = tabs.find(isStudioTab);
  const source = studio ? panes.find((pane) => pane.tabIds.includes(studio.tabId)) : undefined;
  const active = tabs.find((tab) => tab.tabId === source?.focusedTabId);
  const enabled = getIsElectron() && !!source && sideId === paneId;
  return {
    enabled,
    bottomSpace: enabled && active?.target.kind === "file" ? Math.min(height * 0.48, 480) + 12 : 0,
  };
}
