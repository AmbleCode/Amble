import type { AgentManager } from "../../../server/agent/agent-manager.js";
import { replyFrom } from "./reply.js";
import type { BotCostHistoryStore } from "./bot-history.js";

export interface BotCostHistoryRecorderOptions {
  store: BotCostHistoryStore;
  agentManager: Pick<AgentManager, "subscribe" | "getAgent">;
  /** The Bot this conversation belongs to, or null for an ordinary agent. */
  resolveBotId(agentId: string): Promise<string | null>;
  warn: (error: unknown, message: string) => void;
  now?: () => string;
}

/**
 * Records one daily total for each finished Bot reply. Ordinary agents and Coordinator chats are
 * ignored. Returns the function that stops watching turns.
 */
export function startBotCostHistory(options: BotCostHistoryRecorderOptions): () => void {
  const now = options.now ?? (() => new Date().toISOString());
  return options.agentManager.subscribe(
    (event) => {
      if (event.type !== "agent_stream" || event.event.type !== "turn_completed") return;
      const agent = options.agentManager.getAgent(event.agentId);
      if (!agent || agent.internal) return;
      const reply = replyFrom(
        event.event,
        { id: agent.id, title: agent.config.title ?? null, provider: agent.provider },
        now(),
      );
      if (!reply) return;
      void options
        .resolveBotId(agent.id)
        .then((botId) => {
          if (!botId) return undefined;
          return options.store.record({
            botId,
            at: reply.at,
            costUsd: reply.costUsd,
          });
        })
        .catch((error: unknown) => options.warn(error, "Could not save a Bot cost total"));
    },
    { replayState: false },
  );
}
