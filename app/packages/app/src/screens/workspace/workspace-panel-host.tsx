// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { RetainedPanel, useRetainedPanelActive } from "@/components/retained-panel";
import { useModifiedPanelTabIds } from "@/panels/panel-instance-attributes";
import {
  WorkspacePaneContent,
  type WorkspacePaneContentModel,
} from "@/screens/workspace/workspace-pane-content";
import type { WorkspaceTabDescriptor } from "@/screens/workspace/workspace-tabs-types";
import { useMountedTabSet } from "@/screens/workspace/use-mounted-tab-set";
import { workspaceTabTargetsEqual } from "@/workspace-tabs/identity";
import { RenderProfile } from "@/utils/render-profiler";

import { getIsElectron } from "@/constants/platform";
import {
  isStudioTab,
  StudioPresentation,
  collectPreviewTabResources,
} from "@/features/app-development/app-preview";

interface WorkspacePanelHostProps {
  paneId: string;
  tabs: WorkspaceTabDescriptor[];
  activeTabId: string | null;
  normalizedServerId: string;
  normalizedWorkspaceId: string;
  isWorkspaceFocused: boolean;
  isPaneFocused: boolean;
  onFocusPane?: (paneId: string) => void;
  buildPaneContentModel: (input: {
    paneId: string;
    tab: WorkspaceTabDescriptor;
  }) => WorkspacePaneContentModel;
}

interface MountedTabProps {
  tab: WorkspaceTabDescriptor;
  paneId: string;
  visible: boolean;
  corner: boolean;
  workspaceKey: string;
  interactive: boolean;
  isWorkspaceFocused: boolean;
  isWorkspaceVisible: boolean;
  onFocusPane?: (paneId: string) => void;
  buildPaneContentModel: WorkspacePanelHostProps["buildPaneContentModel"];
}

const MountedTab = memo(function MountedTab({
  tab,
  paneId,
  visible,
  corner,
  workspaceKey,
  interactive,
  isWorkspaceFocused,
  isWorkspaceVisible,
  onFocusPane,
  buildPaneContentModel,
}: MountedTabProps) {
  const content = useMemo(
    () => buildPaneContentModel({ paneId, tab }),
    [buildPaneContentModel, paneId, tab],
  );
  const handleFocusPane = useCallback(() => onFocusPane?.(paneId), [onFocusPane, paneId]);
  // A unified preview owns its native screen whichever side of the switch is
  // showing, so it keeps the Studio presentation and the retained-visibility
  // contract the standalone native screen already had.
  const ownsNativePreview = collectPreviewTabResources(tab).ownsNative;
  const presented = isStudioTab(tab) || ownsNativePreview;
  return (
    <RenderProfile id={`DesktopMountedTab:${tab.kind}:${tab.tabId}`}>
      <StudioPresentation
        enabled={presented}
        visible={(visible || corner) && (!presented || isWorkspaceVisible)}
        corner={corner}
        workspaceKey={workspaceKey}
        tabId={tab.tabId}
      >
        <RetainedPanel active={visible || corner}>
          <WorkspacePaneContent
            content={content}
            isWorkspaceFocused={isWorkspaceFocused}
            isPaneFocused={interactive}
            onFocusPane={onFocusPane ? handleFocusPane : undefined}
          />
        </RetainedPanel>
      </StudioPresentation>
    </RenderProfile>
  );
});

function useStableTabs(tabs: WorkspaceTabDescriptor[]) {
  const cacheRef = useRef(new Map<string, WorkspaceTabDescriptor>());
  const stableTabs = useMemo(() => {
    const next = new Map<string, WorkspaceTabDescriptor>();
    for (const tab of tabs) {
      const cached = cacheRef.current.get(tab.tabId);
      next.set(
        tab.tabId,
        cached &&
          cached.key === tab.key &&
          cached.kind === tab.kind &&
          cached.state === tab.state &&
          workspaceTabTargetsEqual(cached.target, tab.target)
          ? cached
          : tab,
      );
    }
    return next;
  }, [tabs]);
  useEffect(() => {
    cacheRef.current = stableTabs;
  }, [stableTabs]);
  return stableTabs;
}

/** Mounts panel implementations behind the shared host contract and retains modified tabs. */
export function WorkspacePanelHost({
  paneId,
  tabs,
  activeTabId,
  normalizedServerId,
  normalizedWorkspaceId,
  isWorkspaceFocused,
  isPaneFocused,
  onFocusPane,
  buildPaneContentModel,
}: WorkspacePanelHostProps) {
  const isWorkspaceVisible = useRetainedPanelActive();
  const tabIds = useMemo(() => tabs.map((tab) => tab.tabId), [tabs]);
  const retainedTabIds = useModifiedPanelTabIds({
    serverId: normalizedServerId,
    workspaceId: normalizedWorkspaceId,
    tabIds,
  });
  const stableTabs = useStableTabs(tabs);
  const activeTab = stableTabs.get(activeTabId ?? "");
  const cornerTab =
    getIsElectron() && isWorkspaceFocused && activeTab?.target.kind === "file"
      ? tabs.find(isStudioTab)
      : undefined;
  const retainedWithStudio = useMemo(
    () =>
      new Set([
        ...retainedTabIds,
        ...(cornerTab ? [cornerTab.tabId] : []),
        // A preview that owns a simulator stays mounted beyond the eviction cap:
        // unmounting it would release its host reservation.
        ...tabs.filter((tab) => collectPreviewTabResources(tab).ownsNative).map((tab) => tab.tabId),
      ]),
    [retainedTabIds, cornerTab, tabs],
  );
  const { mountedTabIds } = useMountedTabSet({
    activeTabId,
    allTabIds: tabIds,
    retainedTabIds: retainedWithStudio,
    cap: 3,
  });
  const mountedIds = useMemo(
    () => tabIds.filter((tabId) => mountedTabIds.has(tabId)),
    [mountedTabIds, tabIds],
  );

  return mountedIds.map((tabId) => {
    const tab = stableTabs.get(tabId);
    if (!tab) return null;
    const visible = tabId === activeTabId;
    return (
      <MountedTab
        key={tabId}
        tab={tab}
        paneId={paneId}
        visible={visible}
        corner={tabId === cornerTab?.tabId}
        workspaceKey={normalizedServerId + ":" + normalizedWorkspaceId}
        interactive={isPaneFocused && visible}
        isWorkspaceFocused={isWorkspaceFocused}
        isWorkspaceVisible={isWorkspaceVisible}
        onFocusPane={onFocusPane}
        buildPaneContentModel={buildPaneContentModel}
      />
    );
  });
}
