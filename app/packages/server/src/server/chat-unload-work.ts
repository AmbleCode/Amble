/**
 * Work that keeps an otherwise idle chat loaded. The idle-runtime sweep asks before it unloads a
 * chat: a chat with live terminals in its tree, with pending queued work or with a schedule about
 * to start stays loaded. A chat without a workspace still checks terminals by cwd. An unknown
 * answer keeps the chat loaded.
 */
export interface ChatUnloadWork {
  hasWork(agent: { id: string; workspaceId?: string; cwd: string }): boolean;
  scheduleGuard(agentId: string): Promise<() => boolean>;
}

export function createChatUnloadWork(ports: {
  terminals: { hasLiveTerminalsForWorkspace?(workspaceId: string, cwd: string): boolean };
  queue?: { hasPendingAgentWork(agentId: string): boolean };
  schedules: { captureIdleRuntimeGuard(agentId: string): Promise<() => boolean> };
}): ChatUnloadWork {
  return {
    hasWork: (agent) =>
      (ports.terminals.hasLiveTerminalsForWorkspace?.(agent.workspaceId ?? "", agent.cwd) ??
        true) ||
      (ports.queue?.hasPendingAgentWork(agent.id) ?? false),
    scheduleGuard: (agentId) => ports.schedules.captureIdleRuntimeGuard(agentId),
  };
}
