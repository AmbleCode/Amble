import { useRef } from "react";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import type { GitToolsModel } from "./model";

type Family =
  | "gitToolsProjectGitPolicy"
  | "gitToolsRemoteProtection"
  | "gitToolsRemoteTagProtection"
  | "gitToolsRemoteTagDeletion"
  | "gitToolsRemoteBranchDeletion"
  | "gitToolsRemoteBranchCleanup";
function remotePolicyIdentity(
  serverId: string,
  workspaceId: string,
  family: Family,
  store: ReturnType<typeof useSessionStore.getState>,
) {
  const session = store.sessions[serverId],
    workspace = session?.workspaces.get(workspaceId);
  return JSON.stringify([
    serverId,
    workspaceId,
    session?.serverInfo?.permissions,
    session?.serverInfo?.features?.[family],
    session?.serverInfo?.features?.gitTools,
    sessionHasProject(session, workspace?.projectId),
    workspace?.projectId,
    workspace?.workspaceDirectory,
    workspace?.projectRootPath,
    workspace?.archivingAt,
  ]);
}
function remotePolicyDraftScope(
  serverId: string,
  workspaceId: string,
  store: ReturnType<typeof useSessionStore.getState>,
) {
  const workspace = store.sessions[serverId]?.workspaces.get(workspaceId);
  return JSON.stringify([
    serverId,
    workspaceId,
    workspace?.projectId,
    workspace?.workspaceDirectory,
    workspace?.projectRootPath,
  ]);
}
function sessionHasProject(
  session: { projects: ReadonlyMap<string, unknown> } | undefined,
  projectId: string | null | undefined,
): boolean {
  return projectId ? (session?.projects.has(projectId) ?? false) : false;
}

export function remotePolicyScope(
  serverId: string,
  workspaceId: string,
  family: Family,
  store = useSessionStore.getState(),
) {
  const session = store.sessions[serverId],
    workspace = session?.workspaces.get(workspaceId),
    permissions = session?.serverInfo?.permissions;
  let unavailable: string | null = null;
  if (
    !workspace?.workspaceDirectory ||
    workspace.archivingAt ||
    !sessionHasProject(session, workspace.projectId)
  )
    unavailable = "GIT_TOOLS_DENIED";
  if (
    permissions &&
    (!permissions.includes("workspace.read") || !permissions.includes("workspace.write"))
  )
    unavailable = "GIT_TOOLS_DENIED";
  if (
    session?.serverInfo?.features?.[family] !== true ||
    session.serverInfo.features.gitTools !== true
  )
    unavailable = "GIT_TOOLS_HOST_UPDATE_REQUIRED";
  return {
    workspaceId,
    draftScope: remotePolicyDraftScope(serverId, workspaceId, store),
    projectId: workspace?.projectId ?? null,
    unavailable,
    identity: remotePolicyIdentity(serverId, workspaceId, family, store),
  };
}

/** Policy workflows share actual source eligibility and retained lifetime ownership. */
export function useRemotePolicyRuntime(
  serverId: string,
  workspaceId: string,
  model: GitToolsModel,
  enabled: boolean,
  family: Family,
) {
  const client = useHostRuntimeClient(serverId),
    connected = useHostRuntimeIsConnected(serverId),
    active = useRetainedPanelActive();
  const scope = useSessionStore(
    (store) => remotePolicyScope(serverId, workspaceId, family, store).identity,
  );
  const owner = model.getState().snapshot?.canManageNetwork;
  const live = useRef({ client, connected, active, enabled, model });
  live.current = { client, connected, active, enabled, model };
  const epoch = useRef({ client, connected, active, enabled, model, scope, owner, revision: 0 });
  if (
    epoch.current.client !== client ||
    epoch.current.connected !== connected ||
    epoch.current.active !== active ||
    epoch.current.enabled !== enabled ||
    epoch.current.model !== model ||
    epoch.current.scope !== scope ||
    epoch.current.owner !== owner
  )
    epoch.current = {
      client,
      connected,
      active,
      enabled,
      model,
      scope,
      owner,
      revision: epoch.current.revision + 1,
    };
  return {
    connected,
    active,
    client: () => {
      if (!live.current.client) throw new Error("GIT_TOOLS_HOST_OFFLINE");
      return live.current.client;
    },
    execute: (...args: Parameters<GitToolsModel["execute"]>) => live.current.model.execute(...args),
    context: () => {
      const current = live.current,
        snapshot = current.model.getState().snapshot;
      const source = remotePolicyScope(serverId, workspaceId, family);
      let unavailable = source.unavailable;
      if (!current.active || snapshot?.workspaceId !== workspaceId)
        unavailable ??= "GIT_TOOLS_SOURCE_UNAVAILABLE";
      if (!current.connected || !current.client) unavailable ??= "GIT_TOOLS_HOST_OFFLINE";
      if (snapshot?.canManageNetwork !== true) unavailable ??= "GIT_TOOLS_OWNER_REQUIRED";
      if (!current.enabled) unavailable ??= "GIT_TOOLS_SOURCE_UNAVAILABLE";
      return {
        ...source,
        unavailable,
        identity: JSON.stringify([source.identity, epoch.current.revision]),
        guard: snapshot ? { head: snapshot.head, stateToken: snapshot.stateToken } : null,
      };
    },
  };
}
