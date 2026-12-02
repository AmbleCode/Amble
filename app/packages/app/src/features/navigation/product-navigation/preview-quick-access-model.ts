/** Fixed activity metadata only; native chrome never receives message text or source. */
export function previewAgentActivity(
  agents: readonly {
    status: string;
    pendingPermissions: readonly unknown[];
    requiresAttention?: boolean;
    attentionReason?: "finished" | "error" | "permission" | null;
  }[],
): "working" | "finished" | "needs-input" | "error" | null {
  if (
    agents.some(
      (agent) =>
        agent.pendingPermissions.length ||
        (agent.requiresAttention && agent.attentionReason === "permission"),
    )
  )
    return "needs-input";
  if (agents.some((agent) => agent.requiresAttention && agent.attentionReason === "error"))
    return "error";
  if (agents.some((agent) => agent.status === "running")) return "working";
  if (agents.some((agent) => agent.requiresAttention && agent.attentionReason === "finished"))
    return "finished";
  return null;
}
