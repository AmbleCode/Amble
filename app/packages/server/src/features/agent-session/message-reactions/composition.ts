import path from "node:path";
import type { Logger } from "pino";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import { ensureAgentLoaded } from "../../../server/agent/agent-loading.js";
import type { AgentStorage } from "../../../server/agent/agent-storage.js";
import { MessageReactionsService } from "./service.js";

export function createHostMessageReactions(input: {
  paseoHome: string;
  agentManager: AgentManager;
  agentStorage: AgentStorage;
  logger: Logger;
}): MessageReactionsService {
  const logger = input.logger.child({ module: "message-reactions" });
  return new MessageReactionsService({
    directory: path.join(input.paseoHome, "message-reactions"),
    readItems: async (agentId) => {
      // A loaded agent is read as it is: this also runs inside that agent's own turn start.
      if (!input.agentManager.getAgent(agentId)) {
        await ensureAgentLoaded(agentId, {
          agentManager: input.agentManager,
          agentStorage: input.agentStorage,
          purpose: "history",
          logger,
        });
      }
      return (await input.agentManager.getTimelineRows(agentId)).map((row) => row.item);
    },
    warn: (error, message) => logger.warn({ err: error }, message),
  });
}
