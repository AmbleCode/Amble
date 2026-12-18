import type { AgentManager } from "../../../server/agent/agent-manager.js";
import { formatSystemNotificationPrompt } from "../../../server/agent/agent-messages/envelope.js";
import { createWatcher, type WatchedAgents } from "./watcher.js";

type Manager = Pick<
  AgentManager,
  | "subscribe"
  | "getAgent"
  | "steerAgentRun"
  | "deliverSystemNotification"
  | "enqueueSystemNotification"
>;

function agentDelivery(manager: Manager): WatchedAgents {
  return {
    async steer(agentId, text) {
      // Steering would answer or drop a question the agent is waiting on.
      if (manager.getAgent(agentId)?.pendingPermissions.size) return false;
      const result = await manager.steerAgentRun(agentId, formatSystemNotificationPrompt(text));
      return result.status === "accepted";
    },
    async afterReply(agentId, text) {
      const prompt = formatSystemNotificationPrompt(text);
      await manager.enqueueSystemNotification(agentId, () =>
        manager.deliverSystemNotification(agentId, prompt),
      );
    },
  };
}

/** Warns an agent about risky code it just wrote. Returns the function that stops watching. */
export function startCodeSafetyWarnings(options: {
  agentManager: Manager;
  enabled: () => boolean;
  warn: (error: unknown, message: string) => void;
}): () => void {
  const watcher = createWatcher(agentDelivery(options.agentManager), options.warn);
  const unsubscribe = options.agentManager.subscribe(
    (event) => {
      if (event.type === "agent_removed") return watcher.forget(event.agentId);
      if (event.type !== "agent_stream" || !options.enabled()) return;
      switch (event.event.type) {
        case "turn_started":
          return watcher.turnStarted(event.agentId);
        case "timeline":
          return watcher.item(event.agentId, event.event.item);
        case "turn_completed":
          return void watcher.turnEnded(event.agentId, "completed");
        case "turn_failed":
          return void watcher.turnEnded(event.agentId, "failed");
        case "turn_canceled":
          return void watcher.turnEnded(event.agentId, "canceled");
        default:
          return undefined;
      }
    },
    { replayState: false },
  );
  return () => {
    unsubscribe();
    watcher.close();
  };
}
