import type { Dot, DotChat } from "../model";

export interface BotsConversationTarget {
  serverId: string;
  workspaceId: string;
  agentId: string;
  draftId: string;
  dotId: string;
}

export function botsConversationTarget(
  chat: DotChat | null,
  dot: Dot | null,
): BotsConversationTarget | null {
  if (
    !chat ||
    !dot ||
    chat.dotId !== dot.id ||
    !chat.serverId ||
    !chat.workspaceId ||
    !chat.agentId
  )
    return null;
  return {
    serverId: chat.serverId,
    workspaceId: chat.workspaceId,
    agentId: chat.agentId,
    draftId: chat.draftId,
    dotId: dot.id,
  };
}

export interface BotsTargetClient {
  fetchAgent(input: { agentId: string; timeout: number }): Promise<{
    agent: { id?: string; workspaceId?: string | null; archivedAt?: unknown };
  } | null>;
}

/** Fresh host authorization and exact identity precede each explicit action. */
export async function validateBotsConversationTarget<T extends BotsTargetClient>(
  target: BotsConversationTarget,
  ports: {
    getClient(serverId: string): T | null | undefined;
    isConnected(serverId: string): boolean;
    isCurrent(): boolean;
  },
): Promise<T> {
  if (!ports.isCurrent()) throw new Error("SONG_WORKFLOW_TARGET_CHANGED");
  const client = ports.getClient(target.serverId);
  if (!client || !ports.isConnected(target.serverId))
    throw new Error("SONG_WORKFLOW_HOST_UNAVAILABLE");
  const result = await client.fetchAgent({ agentId: target.agentId, timeout: 10000 });
  if (
    !ports.isCurrent() ||
    ports.getClient(target.serverId) !== client ||
    !ports.isConnected(target.serverId)
  )
    throw new Error("SONG_WORKFLOW_TARGET_CHANGED");
  if (
    !result ||
    (result.agent.id !== undefined && result.agent.id !== target.agentId) ||
    result.agent.workspaceId !== target.workspaceId ||
    result.agent.archivedAt
  )
    throw new Error("SONG_WORKFLOW_CONVERSATION_UNAVAILABLE");
  return client;
}

/** Fixed safe messages: provider diagnostics never leak into Song chrome. */
export function botsWorkflowError(error: unknown): string {
  const code =
    error instanceof Error && /^SONG_[A-Z_]+$/.test(error.message)
      ? error.message
      : "SONG_WORKFLOW_UNAVAILABLE";
  if (code === "SONG_SCHEDULE_HOST_UPDATE_REQUIRED")
    return "Update this computer's Amble host to schedule this Bots conversation. (SONG_SCHEDULE_HOST_UPDATE_REQUIRED)";
  if (code.endsWith("OUTCOME_UNKNOWN"))
    return `The result is uncertain. Inspect the existing conversation or workspace before another request. (${code})`;
  return `This action could not be completed. Check the conversation and computer, then try again. (${code})`;
}
