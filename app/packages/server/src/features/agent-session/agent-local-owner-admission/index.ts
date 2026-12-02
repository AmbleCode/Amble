type DurableOwnerPermission = "daemon.manage" | "automation.manage" | "workspace.write";

/** Host composition only. This is never accepted from a message or provider. */
export function durableLocalOwnerTurn(scope: {
  remote: boolean;
  agentMessage: boolean;
  manager: boolean;
  remoteInference: boolean;
  foreignExecution: boolean;
  permits(permission: DurableOwnerPermission): boolean;
}): true | undefined {
  if (
    scope.remote ||
    scope.agentMessage ||
    scope.manager ||
    scope.remoteInference ||
    scope.foreignExecution
  )
    return undefined;
  if (!(["daemon.manage", "automation.manage", "workspace.write"] as const).every(scope.permits))
    return undefined;
  return true;
}

/** Session passes current host observations rather than inferring ownership from a callback. */
export function durableLocalOwnerMessage(scope: {
  remote: boolean;
  sourceAgentId?: string;
  managerAdmission: boolean;
  taskMode?: string;
  remoteProvider: boolean;
  agent?: {
    internal?: boolean;
    owner?: { kind: string };
    crossHostLocalWorker?: boolean;
    config?: { remoteInference?: boolean };
  } | null;
  permits(permission: DurableOwnerPermission): boolean;
}): true | undefined {
  const agent = scope.agent;
  return durableLocalOwnerTurn({
    remote: scope.remote,
    agentMessage: !!scope.sourceAgentId,
    manager: scope.managerAdmission || scope.taskMode === "manager",
    remoteInference: scope.remoteProvider || agent?.config?.remoteInference === true,
    foreignExecution:
      !agent ||
      agent.internal === true ||
      agent.owner?.kind === "daemon" ||
      agent.crossHostLocalWorker === true,
    permits: scope.permits,
  });
}
