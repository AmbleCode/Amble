export function cancelOnPrincipalRevocation(
  agent: {
    id: string;
    owner?: { kind: string; principalId?: string };
    restartRecovery?: { principalId?: string } | null;
  },
  principalId: string,
  preserveCurrentManagerRun: (agentId: string, revokedPrincipalId: string) => boolean,
): boolean {
  if (agent.restartRecovery?.principalId === principalId) return true;
  if (agent.owner?.kind !== "device" || agent.owner.principalId !== principalId) return false;
  return !preserveCurrentManagerRun(agent.id, principalId);
}
