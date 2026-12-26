import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useSessionStore } from "@/stores/session-store";
import { openGitReadPager } from "./read-pager";
export type GitReadFeature =
  | "gitToolsHistory"
  | "gitToolsBlame"
  | "gitToolsCompare"
  | "gitToolsCommitDetails"
  | "gitToolsReplayPlans"
  | "gitToolsReplayRuntime"
  | "gitToolsConflictVersions"
  | "gitToolsStashDetails"
  | "gitToolsStashRecoveryCandidates"
  | "gitToolsRefsDetails"
  | "gitToolsWorktreesDetails"
  | "gitToolsWorktreeArchiveManagement"
  | "gitToolsSubmodulesDetails"
  | "gitToolsLfsDetails"
  | "gitToolsRepositorySettings"
  | "gitToolsReflogDetails";
export function useGitReadRuntime<Page>({
  serverId,
  workspaceId,
  feature,
  queryKey,
  refreshGeneration,
  enabled,
  read,
  nextCursor,
  mergePages,
  sourceAuthorized = true,
}: {
  serverId: string;
  workspaceId: string;
  feature: GitReadFeature;
  queryKey: string;
  /** Optional owner-delivered refresh identity; currently used only by refs. */
  refreshGeneration?: object;
  enabled: boolean;
  read: (client: DaemonClient, cursor?: string) => Promise<Page>;
  nextCursor?: (page: Page) => string | undefined;
  mergePages?: (current: Page, incoming: Page) => Page;
  sourceAuthorized?: boolean;
}) {
  const active = useRetainedPanelActive();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.features?.gitTools === true &&
      state.sessions[serverId]?.serverInfo?.features?.[feature] === true,
  );
  const permissions = useSessionStore((state) => state.sessions[serverId]?.serverInfo?.permissions);
  const authorityKey = JSON.stringify(permissions?.slice().sort() ?? null);
  const workspaceSource = useSessionStore((state) => {
    const session = state.sessions[serverId];
    const workspace = session?.workspaces.get(workspaceId);
    if (!workspace?.workspaceDirectory || workspace.archivingAt) return null;
    if (!workspace.projectId || !session?.projects.has(workspace.projectId)) return null;
    return JSON.stringify([
      workspace.projectId,
      workspace.workspaceDirectory,
      workspace.projectRootPath,
    ]);
  });
  const authorized =
    sourceAuthorized &&
    !!workspaceSource &&
    (!permissions ||
      (permissions.includes("workspace.read") && permissions.includes("workspace.write")));
  const port = useMemo(
    () => async (cursor?: string) => {
      if (!client) throw new Error("GIT_TOOLS_HOST_UPDATE_REQUIRED");
      return read(client, cursor);
    },
    [client, read],
  );
  // A new source or explicit refresh gets a fresh observation before effects.
  // Retire old pending delivery and cursors; the view still owns base/selection.
  // Activity/authority gates below also apply to a refresh received while hidden.
  const binding = useMemo(() => {
    return {
      identity: {
        scopeKey: JSON.stringify([serverId, workspaceId]),
        workspaceSource,
        authorityKey,
        queryKey,
        ...(refreshGeneration === undefined ? {} : { refreshGeneration }),
        read: port,
        supported,
        authorized,
      },
      model: openGitReadPager<Page>(nextCursor, mergePages),
    };
  }, [
    serverId,
    workspaceId,
    workspaceSource,
    authorityKey,
    queryKey,
    refreshGeneration,
    port,
    supported,
    authorized,
    nextCursor,
    mergePages,
  ]);
  const model = binding.model;
  const reading = active && enabled;
  useEffect(() => {
    const config = {
      ...binding.identity,
      active: reading,
      connected,
    };
    model.configure(config);
    return () => model.configure({ ...config, active: false });
  }, [binding, model, reading, connected]);
  useEffect(() => () => model.close(), [model]);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  return { model, state, supported, connected, authorized, active, sourceKey: workspaceSource };
}
