import {
  providerAccountSharingPolicy,
  type ProviderAccountSharingMetadata,
} from "../../models/model-lending/index.js";
import type { ChannelExecution } from "../channel-agent/index.js";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import { createChannelBotTargetExecution } from "./execution.js";
import { createChannelBotTargetBinding } from "./late-binding.js";

/**
 * Host composition for ADR-0350: wraps the chat execution and returns the binding the Bots
 * composition fills in. Until it is bound, every Bot-targeted message is refused.
 */
export function composeChannelBotTarget(input: {
  base: ChannelExecution;
  agentManager: Pick<
    AgentManager,
    "getAgent" | "hasInFlightRun" | "streamAgent" | "retireMemory"
  > & {
    loadStoredAgentHistory(agentId: string): Promise<unknown>;
  };
  providerDefinition?: (provider: string) => ProviderAccountSharingMetadata | undefined;
}) {
  const binding = createChannelBotTargetBinding();
  const execution = createChannelBotTargetExecution(input.base, {
    agents: {
      getAgent: (agentId) => input.agentManager.getAgent(agentId),
      hasInFlightRun: (agentId) => input.agentManager.hasInFlightRun(agentId),
      loadStoredAgentHistory: (agentId) => input.agentManager.loadStoredAgentHistory(agentId),
      outsideMessage: (agentId) => input.agentManager.retireMemory(agentId),
      streamAgent: (agentId, prompt, options) =>
        input.agentManager.streamAgent(agentId, prompt, options),
    },
    ...binding.ports,
    providerAnswersOthers: (provider) =>
      providerAccountSharingPolicy(provider, input.providerDefinition?.(provider)) === "lendable",
  });
  return { execution, binding };
}
