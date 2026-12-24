import { useCallback, useMemo, useRef, useState } from "react";
import type { GitToolsWorktreesDetails } from "@getpaseo/protocol/git-tools";
import { useSessionStore } from "@/stores/session-store";
import type { GitToolsModel, GitToolsState } from "./model";
import type { GitConfirmation } from "./operation-sheet";
import { useGitToolsOperations } from "./operations";
import type { useGitReadRuntime } from "./use-read-runtime";
import { useGitToolsCopy } from "./use-copy";
import {
  gitWorktreeLockOperation,
  gitWorktreeSelectionProblem,
  selectGitWorktree,
  type GitWorktreeSelection,
} from "./worktree-selection";

export type GitWorktreesRuntime = ReturnType<typeof useGitReadRuntime<GitToolsWorktreesDetails>>;
interface WorktreeReview {
  owner: GitWorktreesRuntime["model"];
  page: GitToolsWorktreesDetails;
  selection: GitWorktreeSelection;
  operation: GitConfirmation["operation"];
}
interface WorktreeActionsProps {
  serverId: string;
  workspaceId: string;
  runtime: GitWorktreesRuntime;
  model: GitToolsModel;
  state: GitToolsState;
  enabled: boolean;
}
const inspectAgain = "Inspect fresh worktree details before trying this lock change again.";
const changedReview = "Worktree details changed. Refresh and review this lock change again.";
function targetRegistered(serverId: string, sourceId: string, targetId: string) {
  const session = useSessionStore.getState().sessions[serverId];
  const source = session?.workspaces.get(sourceId);
  const target = session?.workspaces.get(targetId);
  return (
    !!source &&
    !!target?.workspaceDirectory &&
    !target.archivingAt &&
    target.projectId !== null &&
    target.projectId === source.projectId &&
    session.projects.has(target.projectId)
  );
}
function subscribeReview(value: WorktreeReview, listener: () => void) {
  const stopRead = value.owner.subscribe(listener);
  const stopSession = useSessionStore.subscribe(listener);
  return () => {
    stopRead();
    stopSession();
  };
}
function worktreeReviewMessage(locked: boolean) {
  return locked
    ? "Remove the Git lock from {{name}}. This permits later pruning or removal; it does not remove the worktree or change its files."
    : "Protect {{name}} from Git pruning or removal. This does not change its branch, index or working files.";
}
export function useWorktreeActions({
  serverId,
  workspaceId,
  runtime,
  model,
  state,
  enabled,
}: WorktreeActionsProps) {
  const copy = useGitToolsCopy();
  const sourceKey = JSON.stringify([serverId, workspaceId]);
  const supported = useSessionStore(
    (store) => store.sessions[serverId]?.serverInfo?.features?.gitToolsWorktreeLocks === true,
  );
  const [review, setReview] = useState<WorktreeReview | null>(null);
  const attemptedPage = useRef<GitToolsWorktreesDetails | null>(null);
  const check = useCallback(
    (value: WorktreeReview) => {
      const current = runtime.model.getState();
      if (value.owner !== runtime.model || current.load !== "loaded" || current.page !== value.page)
        return changedReview;
      if (attemptedPage.current === value.page) return inspectAgain;
      if (
        useSessionStore.getState().sessions[serverId]?.serverInfo?.features
          ?.gitToolsWorktreeLocks !== true
      )
        return "This computer does not support worktree lock changes.";
      if (!targetRegistered(serverId, workspaceId, value.selection.target.workspaceId))
        return changedReview;
      return gitWorktreeSelectionProblem(sourceKey, current.page, value.selection);
    },
    [runtime.model, serverId, workspaceId, sourceKey],
  );
  const execute = useCallback<GitToolsModel["execute"]>(
    async (operation, guard, quiet, receiveReplay, receiveStashRecovery) => {
      if (!review || !enabled || !runtime.active || operation !== review.operation || check(review))
        return false;
      attemptedPage.current = review.page;
      const completed = await model.execute(
        operation,
        guard,
        quiet,
        receiveReplay,
        receiveStashRecovery,
      );
      if (completed) void review.owner.refresh();
      return completed;
    },
    [review, enabled, runtime.active, check, model],
  );
  const executionOwner = useMemo(() => Object.assign({}, model, { execute }), [model, execute]);
  const notice = state.notice?.startsWith("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED:")
    ? `GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED: ${copy(inspectAgain)}`
    : state.notice;
  const viewState = useMemo(() => Object.assign({}, state, { notice }), [state, notice]);
  const operations = useGitToolsOperations({
    model: executionOwner,
    state: viewState,
    active: runtime.active,
    enabled: enabled && supported,
    scopeLabel: review?.selection.target.name ?? "",
  });
  const confirm = operations.confirm;
  const open = useCallback(
    (worktreeId: string) => {
      const page = runtime.model.getState().page;
      const snapshot = model.getState().snapshot;
      if (!page || !snapshot || !enabled || !supported || !runtime.active) return;
      const selection = selectGitWorktree(sourceKey, page, worktreeId);
      if (!selection) return;
      const value: WorktreeReview = {
        owner: runtime.model,
        page,
        selection,
        operation: gitWorktreeLockOperation(selection),
      };
      setReview(value);
      confirm({
        operation: value.operation,
        snapshot,
        title: copy(selection.target.locked ? "Unlock worktree" : "Lock worktree"),
        message: copy(worktreeReviewMessage(selection.target.locked), {
          name: selection.target.name,
        }),
        eligibility: {
          expiresAtMs: 0,
          check: () => check(value),
          subscribe: (listener) => subscribeReview(value, listener),
        },
      });
    },
    [runtime.model, runtime.active, model, enabled, supported, sourceKey, confirm, copy, check],
  );
  return {
    supported,
    open,
    overlays: review?.owner === runtime.model ? operations.overlays : null,
  };
}
