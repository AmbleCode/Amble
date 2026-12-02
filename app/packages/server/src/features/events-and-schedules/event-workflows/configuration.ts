import { createHash } from "node:crypto";
import type { AgentSessionConfig } from "../../../server/agent/agent-sdk-types.js";
import { WorkflowError } from "./service.js";

/** No custom credential-bearing provider/MCP configuration is cloned by automation. */
export function reviewedConversationConfiguration(
  config: AgentSessionConfig,
  providerDefinition: unknown,
  sourceDefinition?: unknown,
) {
  if (
    !config.model ||
    config.internal ||
    config.remoteInference ||
    Object.keys(config.providerOptions ?? {}).length ||
    Object.keys(config.mcpServers ?? {}).length
  )
    throw new WorkflowError("unavailable");
  return {
    hash: createHash("sha256")
      .update(JSON.stringify([config, providerDefinition, sourceDefinition]))
      .digest("hex"),
    provider: config.provider,
    model: config.model,
    mode: config.modeId ?? null,
  };
}
