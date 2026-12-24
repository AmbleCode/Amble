import { fileURLToPath } from "node:url";
import type {
  McpServerConfig,
  McpStdioServerConfig,
} from "../../../server/agent/agent-sdk-types.js";

export function createAgentMcpSocketConfig(input: {
  socketPath: string;
  agentId: string;
  capability: string;
}): McpStdioServerConfig {
  return {
    type: "stdio",
    command: process.execPath,
    args: [fileURLToPath(new URL("./agent-mcp-socket.mjs", import.meta.url))],
    env: {
      ELECTRON_RUN_AS_NODE: "1",
      AMBLE_AGENT_MCP_SOCKET: input.socketPath,
      AMBLE_AGENT_MCP_AGENT_ID: input.agentId,
      AMBLE_AGENT_MCP_CAPABILITY: input.capability,
    },
  };
}

export function isAgentMcpSocketConfig(config: McpServerConfig): boolean {
  return (
    config.type === "stdio" &&
    config.args?.some((arg) => /(?:^|[\\/])agent-mcp-socket\.mjs$/.test(arg)) === true
  );
}
