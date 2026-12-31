// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentAddress } from "@getpaseo/protocol/addresses";
import { isAgentBusy, isAgentTurnRunning } from "@getpaseo/protocol/agent-state-bucket";
import { memo, useCallback, useMemo, useRef, type ReactElement } from "react";
import type { View } from "react-native";
import { BackgroundWorkTrack, createHostBackgroundWorkModel } from "@/background-work";
import { WorkspaceDiffStatPill } from "@/composer/diff-stat-pill";
import { AgentTaskList } from "@/composer/task-list";
import {
  AgentArtifactsPill,
  useAgentArtifactsAvailable,
} from "@/features/agent-session/agent-artifacts";
import { AgentBrowserPreview } from "@/features/agent-session/agent-browser-preview";
import { AgentDesktopPreview } from "@/features/agent-session/agent-desktop-preview";
import { AutoRestartNotice } from "@/features/routing/auto-restart";
import { ComputerControlPill } from "@/features/safety/computer-use";
import { useQueuePill } from "@/features/queueing/host-queue/pill";
import type { HideableComposerPill } from "@/composer/pill-visibility";
import { ComposerTrackBar } from "@/composer/tracks";
import { useIsCompactFormFactor } from "@/constants/layout";
import { usePaneContext } from "@/panels/pane-context";
import { useSettings, type ComposerPillsPosition } from "@/hooks/use-settings";
import { PluginComposerPillItems, PluginComposerPills } from "@/plugins";
import { AgentHeartbeatsTrack } from "@/schedules/agent-heartbeats-track";
import { selectAgentTurnPresentation, useSessionStore } from "@/stores/session-store";
import {
  useArchiveFinishedSubagents,
  useArchiveProviderSubagent,
  useArchiveSubagent,
  useDetachSubagent,
  useCloseSubagent,
  useSubagentRowsWithCrossHost,
  useSubagentSheetTab,
  subagentsNeedAnswer,
  useSubagentsForParent,
} from "@/subagents";
import { useSubagentOpener } from "@/subagents/opener";
import { ParentAgentPill } from "@/subagents/parent";
import type { SubagentRow } from "@/subagents";
import { SubagentsTrack } from "@/subagents/track";
import { SubagentWaitingPill } from "@/subagents/waiting-pill";
import { isInOtherWorkspace } from "@/subagents/workspace-meta";
import type { TodoEntry } from "@/types/stream";
import { navigateToAgent } from "@/utils/navigate-to-agent";
import type { WorkspaceTabTarget } from "@/workspace-tabs/model";
import { openPreferredWorkspaceTarget } from "@/workspace-tabs/open-beside";
import { openComposerChanges } from "@/workspace-tabs/open-supporting-view";

/**
 * The pane's ambient context — workspace changes, subagents, and tasks — as a row of pills above
 * the composer.
 *
 * The row shares the composer's keyboard transform and owns the space between itself and the
 * transcript. Each pill owns its action while tab placement stays behind the workspace boundary.
 */
export const AgentTracks = memo(function AgentTracks({
  agentId,
  parentAgentId,
  parentServerId,
  placement,
  onHeightChange,
}: {
  agentId: string;
  parentAgentId: string | null;
  /** The parent's computer when it differs from this chat's. */
  parentServerId?: string;
  placement: ComposerPillsPosition;
  onHeightChange: (height: number) => void;
}): ReactElement {
  const { workspace, tabId, openFileInWorkspace } = usePaneContext();
  const { serverId, workspaceId } = workspace;
  const localSubagentRows = useSubagentsForParent({ serverId, parentAgentId: agentId });
  // Children this chat started on connected computers join the list; offline computers are hidden.
  const subagentRows = useSubagentRowsWithCrossHost(serverId, agentId, localSubagentRows);
  const tasks = useSessionStore((state): TodoEntry[] | undefined =>
    state.sessions[serverId]?.agentTasks.get(agentId),
  );
  const archiveFinishedSubagents = useArchiveFinishedSubagents({
    serverId,
    parentAgentId: agentId,
    rows: subagentRows,
  });
  const hasAgentArtifacts = useAgentArtifactsAvailable(serverId, agentId);
  const queuePill = useQueuePill(serverId, agentId);
  const backgroundWorkSummary = useSessionStore((state) => {
    const session = state.sessions[serverId];
    const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
    return agent?.backgroundWork;
  });
  // The same turn state the tab reads, so a follow-up being sent turns both marks to running.
  const backgroundWorkBucket = useSessionStore((state) => {
    const session = state.sessions[serverId];
    const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
    const turnRunning =
      selectAgentTurnPresentation(session, agentId).isActive ||
      isAgentTurnRunning({ status: agent?.status });
    if (turnRunning) return "running";
    return agent && isAgentBusy(agent) ? "waiting" : null;
  });
  const backgroundModel = useMemo(
    () => createHostBackgroundWorkModel(serverId, agentId),
    [serverId, agentId],
  );
  const hasBackgroundWork = (backgroundWorkSummary?.count ?? 0) > 0;
  const hiddenPills = useSettings((settings) => settings.composerHiddenPills);
  const shows = (pill: HideableComposerPill) => !hiddenPills.includes(pill);
  // A type that is off still comes back while one of its chats waits for the person's answer.
  const subagentNeedsAnswer = subagentsNeedAnswer(subagentRows);
  const isCompact = useIsCompactFormFactor();
  const openInSidePane = useSettings((settings) => settings.openInSidePane);
  const canDetachSubagents = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.agentDetach === true,
  );
  const archiveSubagent = useArchiveSubagent();
  const closeSubagent = useCloseSubagent({ serverId, workspaceId });
  const archiveProviderSubagent = useArchiveProviderSubagent(serverId);
  const detachSubagent = useDetachSubagent();
  // Bots shows subagents over its own chat; elsewhere they open in the workspace.
  const opener = useSubagentOpener();
  const openSubagentTarget = useCallback(
    (target: WorkspaceTabTarget) => {
      openPreferredWorkspaceTarget({
        workspaceKey: workspace.key,
        target,
        source: "subagents",
        preferences: openInSidePane,
        parentTabId: tabId,
      });
    },
    [openInSidePane, tabId, workspace.key],
  );
  const handleOpenSubagent = useCallback(
    ({ serverId: targetServerId, agentId: subagentId }: AgentAddress) => {
      const shown = opener?.({
        kind: "agent",
        serverId: targetServerId,
        agentId: subagentId,
        listed: true,
      });
      if (shown) return;
      const session = useSessionStore.getState().sessions[targetServerId];
      const agent = session?.agents.get(subagentId) ?? session?.agentDetails.get(subagentId);
      // A subagent in another workspace lives in that workspace's tabs.
      if (
        isInOtherWorkspace({
          serverId,
          workspaceId,
          rowServerId: targetServerId,
          rowWorkspaceId: agent?.workspaceId,
        })
      ) {
        navigateToAgent({ serverId: targetServerId, agentId: subagentId });
        return;
      }
      openSubagentTarget({ kind: "agent", agentId: subagentId });
    },
    [opener, openSubagentTarget, serverId, workspaceId],
  );
  const handleOpenProviderSubagent = useCallback(
    (ownerAgentId: string, subagentId: string) => {
      if (opener?.({ kind: "provider", serverId, parentAgentId: ownerAgentId, subagentId })) return;
      openSubagentTarget({
        kind: "provider_subagent",
        parentAgentId: ownerAgentId,
        subagentId,
      });
    },
    [opener, openSubagentTarget, serverId],
  );
  const localSheetTabFor = useSubagentSheetTab(workspace.key, tabId);
  // A child on another computer opens in that computer's workspace, never as a sheet here.
  const sheetTabFor = useCallback(
    (row: SubagentRow) =>
      opener || (row.kind === "paseo" && row.address.serverId !== serverId)
        ? null
        : localSheetTabFor(row),
    [localSheetTabFor, opener, serverId],
  );
  const trackViewportRef = useRef<View | null>(null);
  const handleOpenChanges = useCallback(() => {
    openComposerChanges({
      isCompact,
      workspaceKey: workspace.key,
      preferences: openInSidePane,
    });
  }, [isCompact, openInSidePane, workspace.key]);

  return (
    <ComposerTrackBar
      above={
        <>
          <AgentBrowserPreview serverId={serverId} agentId={agentId} />
          <AgentDesktopPreview serverId={serverId} agentId={agentId} />
        </>
      }
      queue={queuePill}
      trackViewportRef={trackViewportRef}
      placement={placement}
      onHeightChange={onHeightChange}
    >
      {parentAgentId ? (
        <ParentAgentPill
          serverId={serverId}
          parentAgentId={parentAgentId}
          parentServerId={parentServerId}
        />
      ) : null}
      <SubagentWaitingPill rows={subagentRows} onOpenSubagent={handleOpenSubagent} />
      <ComputerControlPill serverId={serverId} agentId={agentId} />
      {hasBackgroundWork ? <AutoRestartNotice model={backgroundModel} serverId={serverId} /> : null}
      {shows("heartbeats") ? <AgentHeartbeatsTrack serverId={serverId} agentId={agentId} /> : null}
      {shows("tasks") ? <AgentTaskList tasks={tasks} /> : null}
      {shows("subagents") || subagentNeedsAnswer ? (
        <SubagentsTrack
          serverId={serverId}
          workspaceId={workspaceId}
          rows={subagentRows}
          onOpenSubagent={handleOpenSubagent}
          onOpenProviderSubagent={handleOpenProviderSubagent}
          sheetTabFor={sheetTabFor}
          onArchiveSubagent={archiveSubagent}
          onCloseSubagent={closeSubagent.close}
          isSubagentOpen={closeSubagent.isOpen}
          onArchiveProviderSubagent={archiveProviderSubagent}
          onArchiveFinished={archiveFinishedSubagents.archiveFinished}
          archiveFinishedStatus={archiveFinishedSubagents.status}
          onDetachSubagent={canDetachSubagents ? detachSubagent : undefined}
        />
      ) : null}
      {shows("backgroundTasks") && hasBackgroundWork ? (
        <BackgroundWorkTrack
          model={backgroundModel}
          summary={backgroundWorkSummary}
          bucket={backgroundWorkBucket}
        />
      ) : null}
      {shows("plugins") ? (
        <>
          <PluginComposerPillItems
            serverId={serverId}
            workspaceId={workspaceId}
            agentId={agentId}
            fallbackAnchorRef={trackViewportRef}
          />
          <PluginComposerPills
            serverId={serverId}
            workspaceId={workspaceId}
            agentId={agentId}
            compact={isCompact}
          />
        </>
      ) : null}
      {shows("changes") ? (
        <WorkspaceDiffStatPill
          serverId={serverId}
          workspaceId={workspaceId}
          onPress={handleOpenChanges}
        />
      ) : null}
      {shows("artifacts") && hasAgentArtifacts ? (
        <AgentArtifactsPill
          serverId={serverId}
          agentId={agentId}
          onOpenWorkspaceFile={openFileInWorkspace}
        />
      ) : null}
    </ComposerTrackBar>
  );
});
