import type { Logger } from "pino";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import { startAgentRun } from "../../../server/agent/agent-prompt.js";
import { generateStructuredAgentResponseWithFallback } from "../../../server/agent/agent-response-loop.js";
import type { ProviderSnapshotManager } from "../../../server/agent/provider-snapshot-manager.js";
import { resolveStructuredGenerationProviders } from "../../../server/agent/structured-generation-providers.js";
import type { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { RecapOutputSchema } from "./recap-prompt.js";
import { TurnAftercare } from "./service.js";

export function mountTurnAftercare(options: {
  agentManager: AgentManager;
  daemonConfigStore: DaemonConfigStore;
  providerSnapshotManager: ProviderSnapshotManager;
  logger: Logger;
}): TurnAftercare {
  const { agentManager, daemonConfigStore, providerSnapshotManager, logger } = options;
  const aftercare = new TurnAftercare({
    agents: agentManager,
    settings: () => {
      const config = daemonConfigStore.get();
      return {
        chatRecaps: config.chatRecaps === true,
        autoCompactAtPercent: config.autoCompactAtPercent ?? 0,
      };
    },
    generateRecap: async (agent, prompt) => {
      const providers = await resolveStructuredGenerationProviders({
        cwd: agent.cwd,
        providerSnapshotManager,
        daemonConfig: { metadataGeneration: daemonConfigStore.get().metadataGeneration },
        currentSelection: { provider: agent.provider, model: agent.config.model },
      });
      return generateStructuredAgentResponseWithFallback({
        manager: agentManager,
        cwd: agent.cwd,
        prompt,
        schema: RecapOutputSchema,
        schemaName: "ChatRecap",
        // One call per recap: no repair round and no second model.
        maxRetries: 0,
        providers: providers.slice(0, 1),
        persistSession: false,
        logger,
        agentConfigOverrides: { title: "Chat recap generator", internal: true },
      });
    },
    compact: async (agentId) => {
      await startAgentRun(agentManager, agentId, "/compact", logger);
    },
    warn: (err, agentId, message) => logger.warn({ err, agentId }, message),
  });
  daemonConfigStore.onFieldChange("chatRecaps", (enabled) => {
    if (enabled) return;
    for (const agent of agentManager.listAgents()) agentManager.setRecap(agent.id, undefined);
  });
  return aftercare;
}
