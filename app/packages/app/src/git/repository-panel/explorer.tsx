import { useCallback, useMemo } from "react";
import { useIsCompactFormFactor } from "@/constants/layout";
import { usePanelStore } from "@/stores/panel-store";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { openPreferredWorkspaceTarget } from "@/workspace-tabs/open-beside";
import { useSettings } from "@/hooks/use-settings";
import { RepositoryView } from "./panel";
import { GithubPanelGate } from "./plugin-required";
import { defaultRepositoryState, repositoryStateSchema, type RepositoryState } from "./state";

/** Compact Explorer adapts the same persisted tab state without manufacturing a pane context. */
export function RepositoryExplorerPanel({
  serverId,
  workspaceId,
}: {
  serverId: string;
  workspaceId: string;
}) {
  const workspaceKey = `${serverId}:${workspaceId}`;
  const layout = useWorkspaceLayoutStore((state) => state.layoutByWorkspace[workspaceKey]);
  const tab = useMemo(
    () =>
      layout
        ? collectAllTabs(layout.root).find((entry) => entry.target.kind === "repository")
        : undefined,
    [layout],
  );
  const parsed = useMemo(() => repositoryStateSchema.safeParse(tab?.state), [tab?.state]);
  const state = parsed.success ? parsed.data : defaultRepositoryState;
  const isCompact = useIsCompactFormFactor();
  const preferences = useSettings((value) => value.openInSidePane);
  const onStateChange = useCallback(
    (next: RepositoryState) => {
      const store = useWorkspaceLayoutStore.getState();
      const tabId =
        tab?.tabId ??
        store.openTab({
          workspaceKey,
          target: { kind: "repository" },
          intent: "background",
          placement: { mode: "prefer", paneId: "explorer" },
        });
      if (tabId) store.setTabState(workspaceKey, tabId, next);
    },
    [workspaceKey, tab?.tabId],
  );
  const onOpenCommit = useCallback(
    (sha: string) => {
      const opened = openPreferredWorkspaceTarget({
        workspaceKey,
        target: { kind: "commit_diff", sha },
        isCompact,
        source: "diffs",
        preferences,
      });
      if (opened && isCompact) usePanelStore.getState().showMobileAgent();
    },
    [workspaceKey, isCompact, preferences],
  );
  return (
    <GithubPanelGate serverId={serverId}>
      <RepositoryView
        serverId={serverId}
        workspaceId={workspaceId}
        state={state}
        onStateChange={onStateChange}
        onOpenCommit={onOpenCommit}
      />
    </GithubPanelGate>
  );
}
