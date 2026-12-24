import type { DaemonClient } from "../daemon-client.js";
import type {
  GitToolsBlame,
  GitToolsCommitFileDiff,
  GitToolsCommitFiles,
  GitToolsCompareDiff,
  GitToolsComparisonPage,
  GitToolsHistoryPage,
} from "@amble/protocol/git-tools";

export type {
  GitToolsBlame,
  GitToolsCommitFileDiff,
  GitToolsCommitFiles,
  GitToolsCompareDiff,
  GitToolsComparisonPage,
  GitToolsHistoryPage,
} from "@amble/protocol/git-tools";

export type AmbleGitHistoryQuery = NonNullable<
  Parameters<DaemonClient["workspaceGitToolsHistory"]>[1]
>;
export type AmbleGitBlameQuery = Parameters<DaemonClient["workspaceGitToolsBlame"]>[1];
export type AmbleGitCompareQuery = Parameters<DaemonClient["workspaceGitToolsCompare"]>[1];
export type AmbleGitCompareDiffQuery = Parameters<DaemonClient["workspaceGitToolsCompareDiff"]>[1];
export type AmbleGitCommitFilesQuery = Parameters<DaemonClient["workspaceGitToolsCommitFiles"]>[1];
export type AmbleGitCommitFileDiffQuery = Parameters<
  DaemonClient["workspaceGitToolsCommitFileDiff"]
>[1];

/** Read-only Git operations; host capability, project and path authorization still apply. */
export interface AmbleGitReadActions {
  history(workspaceId: string, query?: AmbleGitHistoryQuery): Promise<GitToolsHistoryPage>;
  blame(workspaceId: string, query: AmbleGitBlameQuery): Promise<GitToolsBlame>;
  compare(workspaceId: string, query: AmbleGitCompareQuery): Promise<GitToolsComparisonPage>;
  compareDiff(workspaceId: string, query: AmbleGitCompareDiffQuery): Promise<GitToolsCompareDiff>;
  commitFiles(workspaceId: string, query: AmbleGitCommitFilesQuery): Promise<GitToolsCommitFiles>;
  commitFileDiff(
    workspaceId: string,
    query: AmbleGitCommitFileDiffQuery,
  ): Promise<GitToolsCommitFileDiff>;
}

type GitReadClient = Pick<
  DaemonClient,
  | "workspaceGitToolsHistory"
  | "workspaceGitToolsBlame"
  | "workspaceGitToolsCompare"
  | "workspaceGitToolsCompareDiff"
  | "workspaceGitToolsCommitFiles"
  | "workspaceGitToolsCommitFileDiff"
>;

/** The existing daemon methods retain response validation and authenticated transport. */
export function createGitReadActions(
  client: GitReadClient,
  signal: AbortSignal,
): AmbleGitReadActions {
  const active = () => {
    if (signal.aborted) throw new Error("AMBLE_GIT_READS_DISPOSED: Reconnect to the computer.");
  };
  const read = async <T>(operation: () => Promise<T>): Promise<T> => {
    active();
    const result = await operation();
    active();
    return result;
  };
  return {
    history: (workspaceId, query) =>
      read(() => client.workspaceGitToolsHistory(workspaceId, query)),
    blame: (workspaceId, query) => read(() => client.workspaceGitToolsBlame(workspaceId, query)),
    compare: (workspaceId, query) =>
      read(() => client.workspaceGitToolsCompare(workspaceId, query)),
    compareDiff: (workspaceId, query) =>
      read(() => client.workspaceGitToolsCompareDiff(workspaceId, query)),
    commitFiles: (workspaceId, query) =>
      read(() => client.workspaceGitToolsCommitFiles(workspaceId, query)),
    commitFileDiff: (workspaceId, query) =>
      read(() => client.workspaceGitToolsCommitFileDiff(workspaceId, query)),
  };
}
