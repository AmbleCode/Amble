import type { DaemonClient } from "../daemon-client.js";
import type {
  GitToolsBlame,
  GitToolsCommitFileDiff,
  GitToolsCommitFiles,
  GitToolsCompareDiff,
  GitToolsComparisonPage,
  GitToolsHistoryPage,
} from "@getpaseo/protocol/git-tools";

export type {
  GitToolsBlame,
  GitToolsCommitFileDiff,
  GitToolsCommitFiles,
  GitToolsCompareDiff,
  GitToolsComparisonPage,
  GitToolsHistoryPage,
} from "@getpaseo/protocol/git-tools";

export type PaseoGitHistoryQuery = NonNullable<
  Parameters<DaemonClient["workspaceGitToolsHistory"]>[1]
>;
export type PaseoGitBlameQuery = Parameters<DaemonClient["workspaceGitToolsBlame"]>[1];
export type PaseoGitCompareQuery = Parameters<DaemonClient["workspaceGitToolsCompare"]>[1];
export type PaseoGitCompareDiffQuery = Parameters<DaemonClient["workspaceGitToolsCompareDiff"]>[1];
export type PaseoGitCommitFilesQuery = Parameters<DaemonClient["workspaceGitToolsCommitFiles"]>[1];
export type PaseoGitCommitFileDiffQuery = Parameters<
  DaemonClient["workspaceGitToolsCommitFileDiff"]
>[1];

/** Read-only Git operations; host capability, project and path authorization still apply. */
export interface PaseoGitReadActions {
  history(workspaceId: string, query?: PaseoGitHistoryQuery): Promise<GitToolsHistoryPage>;
  blame(workspaceId: string, query: PaseoGitBlameQuery): Promise<GitToolsBlame>;
  compare(workspaceId: string, query: PaseoGitCompareQuery): Promise<GitToolsComparisonPage>;
  compareDiff(workspaceId: string, query: PaseoGitCompareDiffQuery): Promise<GitToolsCompareDiff>;
  commitFiles(workspaceId: string, query: PaseoGitCommitFilesQuery): Promise<GitToolsCommitFiles>;
  commitFileDiff(
    workspaceId: string,
    query: PaseoGitCommitFileDiffQuery,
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
): PaseoGitReadActions {
  const active = () => {
    if (signal.aborted) throw new Error("LYRE_GIT_READS_DISPOSED: Reconnect to the computer.");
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
