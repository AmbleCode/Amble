import { createHmac } from "node:crypto";

/**
 * The root the worker's daemon derives agent capabilities from. Set `e2eAgentMcpRoot` to it in a
 * spec that calls the MCP endpoint as an agent.
 */
export const E2E_AGENT_MCP_ROOT = "e2e-agent-mcp-root";

/** The credential a daemon gives `agentId`'s provider, as `deriveAgentMcpCapability` builds it. */
export function agentMcpRequestInit(agentId: string): RequestInit {
  const capability = createHmac("sha256", E2E_AGENT_MCP_ROOT)
    .update("amble-agent-mcp-v1\0")
    .update(agentId)
    .digest("base64url");
  return { headers: { Authorization: `Bearer ${capability}` } };
}
