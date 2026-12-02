export {
  openGitToolsModel,
  type GitToolsModel,
  type GitToolsPort,
  type GitToolsState,
} from "./model";
export {
  commitDraftError,
  commitScopeKey,
  emptyCommitDraft,
  type CommitDraft,
} from "./commit-model";
export { openGitOperationForm, OPERATION_FORMS, type GitOperationKind } from "./operation-model";
export { useNativeGitModel } from "./use-model";
import { lazy } from "react";
export const GitToolsWorkbench = lazy(() =>
  import("./view").then((module) => ({ default: module.GitToolsWorkbench })),
);
export { useGitToolsOperations } from "./operations";
export type { GitReviewSelection } from "./view";
export type { GitConfirmation } from "./operation-sheet";
export { GitCommitActions } from "./management";
export { gitCommitDrafts, createGitCommitDrafts } from "./drafts";
export {
  openGitLineSelection,
  type GitLineSelection,
  type GitLineSelectionSource,
} from "./line-selection";
export {
  openGitReadForm,
  defaultGitReadDraft,
  repositoryCommit,
  filterGitRepositoryCommits,
  type GitRepositoryCommit,
  type GitRepositoryReadDraft,
  type GitRepositoryReadKind,
} from "./read-query-model";
export { useGitRepositoryReads } from "./use-repository-reads";
export { GitCommitDetails } from "./commit-details";
export { GitBlameView } from "./blame-view";
export { GitReadStatus } from "./read-status";
export { useGitToolsCopy } from "./use-copy";
export { openGitReplayDraft, type GitReplayDraft, type GitReplayDraftRow } from "./replay-draft";
export { GitReplayPlanSheet } from "./replay-plan-sheet";

export type { GitStashSelection } from "./stash-selection";
export const GitRegisteredWorktrees = lazy(() =>
  import("./worktrees-view").then((module) => ({ default: module.GitRegisteredWorktrees })),
);
export const GitArchivedWorkspaces = lazy(() =>
  import("./archived-workspaces-view").then((module) => ({
    default: module.GitArchivedWorkspaces,
  })),
);
