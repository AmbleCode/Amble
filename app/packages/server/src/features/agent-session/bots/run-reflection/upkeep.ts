import type { AgentModelDefinition } from "@getpaseo/protocol/agent-types";
import { LYRE_ROUTING_ENABLED_LABEL } from "@getpaseo/protocol/amble-routing";
import { LYRE_UPKEEP_MODEL_LABEL, resolveUpkeepModel } from "@getpaseo/protocol/model-retirement";

export interface UpkeepModelPorts {
  getAgent(agentId: string):
    | {
        provider: string;
        labels?: Record<string, string>;
        config: { model?: string | null };
      }
    | undefined
    | null;
  listModels(provider: string): Promise<AgentModelDefinition[]>;
  setModel(agentId: string, model: string | null): Promise<void>;
}

/**
 * Puts a Bot on its upkeep model (`amble.upkeep.model`) for one reflection turn, and returns what
 * puts its own model back. Upkeep stays on the Bot's own provider, so no history or credential
 * moves to another service. Nothing changes when the label is unset, names a model the provider
 * does not list, or the chat is routed (choosing a model by hand would end routing). A retired
 * upkeep model runs on its catalogue replacement. The restore leaves the model alone if someone
 * changed it while the turn ran.
 */
export function createUpkeepModelPort(
  ports: UpkeepModelPorts,
): (agentId: string) => Promise<(() => Promise<void>) | null> {
  return async (agentId) => {
    const agent = ports.getAgent(agentId);
    const label = agent?.labels?.[LYRE_UPKEEP_MODEL_LABEL];
    if (!agent || !label || agent.labels?.[LYRE_ROUTING_ENABLED_LABEL] === "true") return null;
    const resolved = resolveUpkeepModel({
      label,
      provider: agent.provider,
      models: await ports.listModels(agent.provider),
    });
    const previous = agent.config.model ?? null;
    if (!resolved || resolved.model === previous) return null;
    await ports.setModel(agentId, resolved.model);
    return async () => {
      if ((ports.getAgent(agentId)?.config.model ?? null) !== resolved.model) return;
      await ports.setModel(agentId, previous);
    };
  };
}
