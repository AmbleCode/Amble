import { create } from "zustand";
import type { ManagerProjectContext, ManagerSnapshot } from "@getpaseo/protocol/manager";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { generateDraftId } from "@/stores/draft-keys";
import type { ManagerClientPort } from "./state";
import { managerTargetServerId } from "./navigation";
import { rememberManagerReturn } from "./return-navigation";

type ReturnTarget = Parameters<typeof rememberManagerReturn>[2];
export interface ManagerContextRequest {
  id: string;
  hostId: string;
  projectId: string;
  workspaceId: string;
  serverId: string;
  identity: string;
  client: ManagerClientPort;
  returnTarget: ReturnTarget;
}
/** One navigation intent; source descriptions, selections and revisions never cross this boundary. */
const useRequests = create<{ pending: ManagerContextRequest | null }>(() => ({ pending: null }));

function currentOwner(serverId: string, hostId: string) {
  const runtime = getHostRuntimeStore().getSnapshot(serverId);
  const info = useSessionStore.getState().sessions[serverId]?.serverInfo;
  // daemon.manage is Owner-only in the host's existing Developer permission policy.
  if (
    runtime?.connectionStatus !== "online" ||
    !runtime.client ||
    info?.serverId !== hostId ||
    info.features?.manager?.version !== 1 ||
    !["daemon.manage", "workspace.read", "workspace.write"].every((permission) =>
      info.permissions?.some((value) => value === permission),
    )
  )
    return null;
  return {
    client: runtime.client,
    identity: JSON.stringify([
      serverId,
      runtime.clientGeneration,
      runtime.connectionEpoch,
      info.serverId,
      info.permissions,
    ]),
  };
}
export function managerContextRequestCurrent(
  request: ManagerContextRequest,
  serverId: string,
): boolean {
  const owner = currentOwner(serverId, request.hostId);
  return (
    useRequests.getState().pending?.id === request.id &&
    request.serverId === serverId &&
    owner?.client === request.client &&
    owner.identity === request.identity
  );
}
export function requestManagerContext(
  context: ManagerProjectContext,
  returnTarget: ReturnTarget,
  navigate: (url: string) => void,
): boolean {
  const serverId = managerTargetServerId(context.hostId);
  const owner = serverId ? currentOwner(serverId, context.hostId) : null;
  if (!serverId || !owner || !currentOwner(returnTarget.serverId, returnTarget.manager.hostId))
    return false;
  const request: ManagerContextRequest = {
    id: generateDraftId(),
    hostId: context.hostId,
    projectId: context.projectId,
    workspaceId: context.workspaceId,
    serverId,
    identity: owner.identity,
    client: owner.client,
    returnTarget,
  };
  useRequests.setState({ pending: request });
  try {
    navigate(
      `/h/${encodeURIComponent(serverId)}/manager-context?managerContext=${encodeURIComponent(
        request.id,
      )}`,
    );
  } catch {
    cancelManagerContextRequest(request.id);
    return false;
  }
  return true;
}
export function useManagerContextRequest(id: string | undefined): ManagerContextRequest | null {
  return useRequests((state) => (state.pending?.id === id ? state.pending : null));
}
export function cancelManagerContextRequest(id?: string): void {
  if (id === undefined || useRequests.getState().pending?.id === id)
    useRequests.setState({ pending: null });
}
export function consumeManagerContextRequest(
  id: string,
  serverId: string,
  snapshot: ManagerSnapshot,
): ManagerContextRequest | null {
  const request = useRequests.getState().pending;
  if (
    !request ||
    request.id !== id ||
    !managerContextRequestCurrent(request, serverId) ||
    snapshot.manager.hostId !== request.hostId ||
    snapshot.manager.scope.kind !== "host" ||
    !snapshot.projects?.some(
      (context) =>
        context.hostId === request.hostId &&
        context.projectId === request.projectId &&
        context.workspaceId === request.workspaceId,
    )
  )
    return null;
  rememberManagerReturn(serverId, snapshot.manager.agentId, request.returnTarget);
  return request;
}
