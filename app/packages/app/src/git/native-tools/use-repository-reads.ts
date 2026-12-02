import { useCallback } from "react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type {
  GitToolsHistoryPage,
  GitToolsBlame,
  GitToolsComparisonPage,
} from "@getpaseo/protocol/git-tools";
import { useGitReadRuntime } from "./use-read-runtime";
import type { GitRepositoryQuery, GitRepositoryReadKind } from "./read-query-model";
export type GitRepositoryReadResult =
  | { kind: "history"; data: GitToolsHistoryPage }
  | { kind: "blame"; data: GitToolsBlame }
  | { kind: "compare"; data: GitToolsComparisonPage };
export const GIT_READ_WINDOW = 1000;
const featureNames = {
  history: "gitToolsHistory",
  blame: "gitToolsBlame",
  compare: "gitToolsCompare",
} as const;
function cursorFor(page: GitRepositoryReadResult) {
  return page.kind === "blame" ? undefined : page.data.nextCursor;
}
export function combineGitReadPages(
  current: GitRepositoryReadResult,
  incoming: GitRepositoryReadResult,
): GitRepositoryReadResult {
  if (current.kind === "history" && incoming.kind === "history") {
    if (
      current.data.workspaceId !== incoming.data.workspaceId ||
      current.data.resolvedRef !== incoming.data.resolvedRef ||
      current.data.renameFollowing !== incoming.data.renameFollowing
    )
      throw new Error("GIT_TOOLS_STALE_CURSOR");
    const seen = new Set(current.data.entries.map((entry) => entry.oid));
    const entries = current.data.entries.concat(
      incoming.data.entries.filter((entry) => !seen.has(entry.oid)),
    );
    if (entries.length > GIT_READ_WINDOW)
      throw new Error("Continue to the next retained history window.");
    return { kind: "history", data: { ...incoming.data, entries } };
  }
  if (current.kind === "compare" && incoming.kind === "compare") {
    if (
      current.data.workspaceId !== incoming.data.workspaceId ||
      current.data.baseOid !== incoming.data.baseOid ||
      current.data.headOid !== incoming.data.headOid ||
      current.data.mergeBaseOid !== incoming.data.mergeBaseOid
    )
      throw new Error("GIT_TOOLS_STALE_CURSOR");
    const seen = new Set(current.data.files.map((file) => file.path));
    const files = current.data.files.concat(
      incoming.data.files.filter((file) => !seen.has(file.path)),
    );
    if (files.length > GIT_READ_WINDOW)
      throw new Error("Continue to the next retained comparison window.");
    return { kind: "compare", data: { ...incoming.data, files } };
  }
  throw new Error("GIT_TOOLS_STALE_CURSOR");
}
export function useGitRepositoryReads({
  serverId,
  workspaceId,
  kind,
  query,
  revision,
  enabled = true,
}: {
  serverId: string;
  workspaceId: string;
  kind: GitRepositoryReadKind;
  query: GitRepositoryQuery | null;
  revision: number;
  enabled?: boolean;
}) {
  const read = useCallback(
    async (client: DaemonClient, cursor?: string): Promise<GitRepositoryReadResult> => {
      if (!query) throw new Error("GIT_TOOLS_HOST_UPDATE_REQUIRED");
      if (query.kind === "history") {
        const { kind: _kind, ...params } = query;
        return {
          kind: "history",
          data: await client.workspaceGitToolsHistory(workspaceId, {
            ...params,
            ...(cursor ? { cursor } : {}),
          }),
        };
      }
      if (query.kind === "blame") {
        const { kind: _kind, ...params } = query;
        return { kind: "blame", data: await client.workspaceGitToolsBlame(workspaceId, params) };
      }
      const { kind: _kind, ...params } = query;
      return {
        kind: "compare",
        data: await client.workspaceGitToolsCompare(workspaceId, {
          ...params,
          ...(cursor ? { cursor } : {}),
        }),
      };
    },
    [query, workspaceId],
  );
  return useGitReadRuntime({
    serverId,
    workspaceId,
    feature: featureNames[kind],
    queryKey: JSON.stringify([query, revision]),
    enabled: enabled && query?.kind === kind,
    read,
    nextCursor: cursorFor,
    mergePages: combineGitReadPages,
  });
}
