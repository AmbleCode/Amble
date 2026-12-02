import type { Command } from "commander";
import { connectToDaemon, resolveAgentId } from "../../utils/client.js";
import type {
  CommandError,
  CommandOptions,
  OutputSchema,
  SingleResult,
} from "../../output/index.js";

export interface AgentSwitchAccountOptions extends CommandOptions {
  provider?: string;
  model?: string;
}

interface AgentSwitchAccountResult {
  agentId: string;
  provider: string;
  status: "switched";
}

const switchAccountSchema: OutputSchema<AgentSwitchAccountResult> = {
  idField: "agentId",
  columns: [
    { header: "AGENT ID", field: "agentId" },
    { header: "PROVIDER", field: "provider" },
    { header: "STATUS", field: "status" },
  ],
};

/**
 * Same-chat account Fork over `agent.provider.continue.request`, the route the app and the
 * `switch_agent_account` tool use. The agent keeps its id, timeline and workspace.
 */
export async function runSwitchAccountCommand(
  agentIdArg: string,
  options: AgentSwitchAccountOptions,
  _command: Command,
): Promise<SingleResult<AgentSwitchAccountResult>> {
  const provider = options.provider?.trim();
  if (!provider) {
    throw {
      code: "MISSING_ARGUMENT",
      message: "--provider is required",
      details: "Usage: amble agent switch-account <id> --provider <provider> [--model <model>]",
    } satisfies CommandError;
  }
  const client = await connectToDaemon({ target: options.daemonTarget });

  try {
    const payload = await client.fetchAgents({ filter: { includeArchived: false } });
    const agentId = resolveAgentId(
      agentIdArg,
      payload.entries.map((entry) => entry.agent),
    );
    if (!agentId) {
      throw {
        code: "AGENT_NOT_FOUND",
        message: `Agent not found: ${agentIdArg}`,
      } satisfies CommandError;
    }
    const result = await client.continueAgentOnProvider(agentId, {
      provider,
      ...(options.model?.trim() ? { model: options.model.trim() } : {}),
    });
    return {
      type: "single",
      data: { agentId, provider: result.provider, status: "switched" },
      schema: switchAccountSchema,
    };
  } finally {
    await client.close().catch(() => undefined);
  }
}
