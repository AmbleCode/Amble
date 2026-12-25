import { Suspense, useCallback, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { RepositoryMessage, repositoryStyles } from "./list-kit";
import { Button } from "@/components/ui/button";
import { Text, View } from "react-native";
import { useIsCompactFormFactor } from "@/constants/layout";
import { openExplorerSidebarView } from "@/workspace-tabs/explorer-sidebar";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { PullRequestContent } from "@/panels/pull-request/content";
import { usePullRequestData } from "@/panels/pull-request/data";
import type { WorkspaceDescriptor } from "@/stores/session-store";
import { GitHubFeedback } from "@/features/diagnostics/pr-repair";
import { RepositoryDependencyAlerts } from "@/features/diagnostics/dependency-alerts";
import {
  GitToolsWorkbench,
  type GitToolsModel,
  type GitToolsState,
  type GitReviewSelection,
  type GitConfirmation,
} from "@/git/native-tools";
import type { GitOperationKind } from "@/git/native-tools";
import { RepositoryHistory } from "./native-history";
import { RepositoryWorktrees } from "./worktrees";
import { RepositoryEmptyWorktree } from "./empty-worktree";
import type { RepositorySection, RepositoryState } from "./state";

function reviewView(
  section: RepositorySection,
  view: RepositoryState["gitToolsView"],
): GitReviewSelection["view"] {
  if (section === "changes") return "changes";
  return view === "changes" ? "branches" : view;
}

function LegacyChanges({
  serverId,
  workspace,
}: {
  serverId: string;
  workspace: WorkspaceDescriptor;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const open = useCallback(
    () =>
      openExplorerSidebarView({
        isCompact: compact,
        workspaceKey: `${serverId}:${workspace.id}`,
        view: "changes",
      }),
    [compact, serverId, workspace],
  );
  return (
    <View style={repositoryStyles.message}>
      <Text style={repositoryStyles.muted}>
        {t("workspaceChrome.panels.repository.changesNeedUpdate", {
          defaultValue:
            "Update Amble on this computer to review and stage files here. Changes remain available in Explorer.",
        })}
      </Text>
      <Button
        variant="outline"
        size={compact ? "md" : "sm"}
        onPress={open}
        testID="repository-legacy-changes"
      >
        {t("workspaceChrome.panels.repository.openChanges", {
          defaultValue: "Open Changes in Explorer",
        })}
      </Button>
    </View>
  );
}

function RepositoryPullRequest({
  workspace,
  serverId,
  workspaceId,
  git,
  tools = false,
}: {
  workspace: WorkspaceDescriptor;
  serverId: string;
  workspaceId: string;
  git: GitToolsState;
  tools?: boolean;
}) {
  const active = useRetainedPanelActive();
  const prPane = usePullRequestData({
    serverId,
    cwd: workspace.workspaceDirectory,
    enabled: active,
  });
  const prUrl = prPane.data?.url ?? "";
  const feedbackScope = useMemo(
    () => ({ serverId, workspaceId, cwd: workspace.workspaceDirectory, prUrl }),
    [serverId, workspaceId, workspace.workspaceDirectory, prUrl],
  );
  const feedback =
    prPane.data?.forge === "github" ? (
      <GitHubFeedback
        key={JSON.stringify([serverId, workspaceId, workspace.workspaceDirectory, prPane.data.url])}
        scope={feedbackScope}
        data={prPane.data}
        git={git}
        loading={prPane.activityLoading || prPane.isRefreshing}
        failed={!!prPane.error}
        tools={tools}
      />
    ) : null;
  if (tools) return feedback;
  return (
    <PullRequestContent
      serverId={serverId}
      workspaceId={workspaceId}
      cwd={workspace.workspaceDirectory}
      prPane={prPane}
    >
      {feedback}
    </PullRequestContent>
  );
}

export function RepositorySectionContent({
  serverId,
  workspaceId,
  onOpenCommit,
  section,
  workspace,
  state,
  onStateChange,
  nativeModel,
  nativeState,
  nativeEnabled,
  nativeSupported,
  onReviewSelectionChange,
  onOpenOperation,
  onConfirmOperation,
  onOpenFile,
  railHeader,
}: {
  serverId: string;
  workspaceId: string;
  onOpenCommit: (sha: string) => void;
  section: RepositorySection;
  workspace: WorkspaceDescriptor;
  state: RepositoryState;
  onStateChange: (state: RepositoryState) => void;
  nativeModel: GitToolsModel;
  nativeState: GitToolsState;
  nativeEnabled: boolean;
  nativeSupported: boolean;
  onReviewSelectionChange: (selection: GitReviewSelection) => void;
  onOpenOperation: (kind: GitOperationKind, seed?: Record<string, string>) => void;
  onConfirmOperation: (confirmation: GitConfirmation) => void;
  onOpenFile: (path: string) => void;
  railHeader?: ReactNode;
}) {
  const { t } = useTranslation();
  const reviewSelection = useMemo(
    () => ({
      view: reviewView(section, state.gitToolsView),
      path: state.gitToolsPath,
      side: state.gitToolsSide,
      reviewOpen: state.gitToolsReviewOpen,
      stash: {
        oid: state.gitToolsStashOid,
        side: state.gitToolsStashSide,
        path: state.gitToolsStashPath,
        reviewOpen: state.gitToolsStashReviewOpen,
      },
      stashRecoveryOpen: state.gitToolsStashRecoveryOpen,
    }),
    [
      section,
      state.gitToolsView,
      state.gitToolsPath,
      state.gitToolsSide,
      state.gitToolsReviewOpen,
      state.gitToolsStashOid,
      state.gitToolsStashSide,
      state.gitToolsStashPath,
      state.gitToolsStashReviewOpen,
      state.gitToolsStashRecoveryOpen,
    ],
  );
  const toolsFallback = useMemo(
    () => <RepositoryMessage message={t("workspaceChrome.panels.repository.loading")} />,
    [t],
  );
  const readScope = useMemo(() => ({ serverId, workspaceId }), [serverId, workspaceId]);
  const fileHistory = useCallback(
    (path: string) =>
      onStateChange({
        ...state,
        section: "history",
        historyScope: "recent",
        historyReadView: "history",
        historyPath: path,
        historyFollowRenames: false,
      }),
    [onStateChange, state],
  );
  const fileBlame = useCallback(
    (path: string) => {
      const oid = nativeState.snapshot?.head;
      if (!oid) return;
      onStateChange({
        ...state,
        section: "history",
        historyScope: "recent",
        historyReadView: "blame",
        selectedCommitSha: oid,
        historySelectedFile: path,
        historyParent: null,
        historyBlameCommit: oid,
        historyBlamePath: path,
        historyBlameSelectedFile: path,
        historyBlameParent: null,
        historyBlameStart: "1",
      });
    },
    [onStateChange, state, nativeState.snapshot?.head],
  );
  const changesQuery = useCallback(
    (query: string) => onStateChange({ ...state, changesQuery: query }),
    [onStateChange, state],
  );
  const history = useCallback(
    () => onStateChange({ ...state, section: "history" }),
    [onStateChange, state],
  );
  const pullRequest = useCallback(
    () => onStateChange({ ...state, section: "pullRequest" }),
    [onStateChange, state],
  );
  const empty = useMemo(
    () => (
      <RepositoryEmptyWorktree
        serverId={serverId}
        workspace={workspace}
        clean={nativeState.snapshot?.files.length === 0}
        branch={nativeState.snapshot?.branch}
        remoteUrl={nativeState.snapshot?.remotes[0]?.fetchUrl}
        onHistory={history}
        onPullRequest={pullRequest}
      />
    ),
    [serverId, workspace, nativeState.snapshot, history, pullRequest],
  );
  switch (section) {
    case "dependencyAlerts":
      return (
        <RepositoryDependencyAlerts
          key={JSON.stringify([serverId, workspaceId, workspace.workspaceDirectory])}
          serverId={serverId}
          workspaceId={workspaceId}
          cwd={workspace.workspaceDirectory}
        />
      );
    case "history":
      return (
        <RepositoryHistory
          serverId={serverId}
          cwd={workspace.workspaceDirectory}
          workspaceId={workspaceId}
          state={state}
          onStateChange={onStateChange}
          onOpenCommit={onOpenCommit}
          nativeSupported={nativeSupported}
          nativeEnabled={nativeEnabled}
          onOpenOperation={onOpenOperation}
          railHeader={railHeader}
        />
      );
    case "changes":
      if (!nativeSupported) return <LegacyChanges serverId={serverId} workspace={workspace} />;
    // Same model, draft and selection owner as the advanced tool section.
    case "gitTools":
      return (
        <View style={repositoryStyles.container}>
          {section === "gitTools" ? (
            <RepositoryPullRequest
              workspace={workspace}
              serverId={serverId}
              workspaceId={workspaceId}
              git={nativeState}
              tools
            />
          ) : null}
          <Suspense fallback={toolsFallback}>
            <GitToolsWorkbench
              presentation={section === "changes" ? "changes" : "tools"}
              desktopChanges={section === "changes"}
              changesHeader={railHeader}
              changesQuery={state.changesQuery}
              onChangesQueryChange={changesQuery}
              changesEmptyContent={empty}
              showRefresh={false}
              model={nativeModel}
              state={nativeState}
              selection={reviewSelection}
              onSelectionChange={onReviewSelectionChange}
              enabled={nativeEnabled}
              open={onOpenOperation}
              confirm={onConfirmOperation}
              openFile={onOpenFile}
              readScope={readScope}
              onFileHistory={fileHistory}
              onFileBlame={fileBlame}
            />
          </Suspense>
        </View>
      );
    case "worktrees":
      return (
        <RepositoryWorktrees
          serverId={serverId}
          workspace={workspace}
          nativeModel={nativeModel}
          nativeState={nativeState}
          nativeEnabled={nativeEnabled}
        />
      );
    case "pullRequest":
      return (
        <RepositoryPullRequest
          workspace={workspace}
          serverId={serverId}
          workspaceId={workspaceId}
          git={nativeState}
        />
      );
  }
}
