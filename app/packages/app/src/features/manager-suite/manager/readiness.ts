import type { ManagerSupport } from "@getpaseo/protocol/manager";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

export function managerUnavailableReason(input: {
  support?: ManagerSupport;
  provider?: string | null;
  allowed: boolean;
  online: boolean;
  hasAgent: boolean;
}): string | null {
  if (!input.allowed) return "MANAGER_ACCESS_DENIED";
  if (!input.online) return "MANAGER_UNAVAILABLE";
  if (!input.hasAgent || !input.support?.coordinatorSupported) return "MANAGER_UNAVAILABLE";
  if (!input.provider || !input.support.supportedProviders.includes(input.provider))
    return "MANAGER_PROVIDER_UNSUPPORTED";
  return null;
}

export function assertManagerSubmission(serverId: string, agentId: string, taskMode: string): void {
  if (taskMode !== "manager") return;
  const session = useSessionStore.getState().sessions[serverId];
  const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
  const reason = managerUnavailableReason({
    support: session?.serverInfo?.features?.manager,
    provider: agent?.provider,
    allowed: session?.serverInfo?.permissions?.includes("workspace.write") === true,
    online: getHostRuntimeStore().getSnapshot(serverId)?.connectionStatus === "online",
    hasAgent: Boolean(agent),
  });
  if (reason) throw new Error(reason);
}

export function assertManagerCreationSubmission(
  serverId: string,
  provider: string | null | undefined,
  taskMode: string,
): void {
  if (taskMode !== "manager") return;
  const session = useSessionStore.getState().sessions[serverId];
  const reason = managerUnavailableReason({
    support: session?.serverInfo?.features?.manager,
    provider,
    allowed: session?.serverInfo?.permissions?.includes("workspace.write") === true,
    online: getHostRuntimeStore().getSnapshot(serverId)?.connectionStatus === "online",
    hasAgent: true,
  });
  if (reason) throw new Error(reason);
}
