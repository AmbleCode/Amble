// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createHmac } from "node:crypto";
import { AMBLE_MCP_SERVER_NAME, isAmbleMcpServerName } from "@getpaseo/protocol/tool-name-normalization";
import type { AgentSessionConfig } from "./agent-sdk-types.js";
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import { createAgentMcpSocketConfig } from "../../features/agent-tools/agent-mcp-transport/index.js";
import {
  declareExternalMcpServers,
  declareRuntimeMcpServer,
  projectMcpServers,
  projectLegacyAmbleMcpConfig,
} from "../../features/mcp/mcp-servers/index.js";

/** Bind a daemon-run MCP secret to one agent without retaining another token map. */
export function deriveAgentMcpCapability(rootToken: string, agentId: string): string {
  return createHmac("sha256", rootToken)
    .update("lyre-agent-mcp-v1\0")
    .update(agentId)
    .digest("base64url");
}
export const PASEO_MCP_SERVER_NAME = "paseo";

/** A saved host-injected agent endpoint, kept by name and exact internal route. */
function isInternalAgentMcpEndpoint(server: McpServerConfig): boolean {
  if (server.type !== "http") return false;
  try {
    const url = new URL(server.url);
    return url.pathname === "/mcp/agents" && url.searchParams.has("callerAgentId");
  } catch {
    return false;
  }
}

export function stripInternalPaseoMcpServer(config: AgentSessionConfig): AgentSessionConfig {
  const mcpServers = config.mcpServers;
  if (!mcpServers) {
    return config;
  }

  const nextMcpServers = { ...mcpServers };
  let removed = false;
  for (const [name, server] of Object.entries(nextMcpServers)) {
    if (!isAmbleMcpServerName(name) || !isInternalAgentMcpEndpoint(server)) continue;
    delete nextMcpServers[name];
    removed = true;
  }

  const projection = projectMcpServers(nextMcpServers);
  if (projection.unresolvedNames.length) {
    // Preserve the original object and stored record. A name, endpoint path or
    // credential shape cannot establish the origin of old provider metadata.
    throw new Error(
      "INVALID_CONFIG: Saved MCP configuration requires review before resuming. No saved connection was changed.",
    );
  }
  const internalNames = Object.keys(projection.runtimeServers);
  if (!removed && internalNames.length === 0) {
    return config;
  }

  for (const name of internalNames) delete nextMcpServers[name];

  const next = { ...config };
  if (Object.keys(nextMcpServers).length > 0) {
    next.mcpServers = nextMcpServers;
  } else {
    delete next.mcpServers;
  }
  return next;
}

export function withRuntimePaseoMcpServer(params: {
  config: AgentSessionConfig;
  agentId: string;
  mcpBaseUrl: string | null;
  mcpSocketPath?: string | null;
  /**
   * Capability token authenticating the injected connection to the daemon's
   * Agent MCP endpoint. The daemon password is gated off this route, so without
   * this header the agent's MCP requests are rejected when a password is set.
   */
  mcpAuthToken: string | null;
}): AgentSessionConfig {
  // This factory accepts the current host-prepared launch request. Opaque
  // saved/imported data must pass the lifecycle review before reaching it.
  declareExternalMcpServers(params.config.mcpServers);
  const storedConfig = stripInternalPaseoMcpServer(params.config);
  if (
    (!params.mcpBaseUrl && !params.mcpSocketPath) ||
    storedConfig.mcpServers?.[AMBLE_MCP_SERVER_NAME]
  ) {
    return storedConfig;
  }

  if (!params.mcpBaseUrl) {
    // Local IPC still requires the same caller-bound capability; pipe access
    // alone must not turn an agent into an unscoped owner MCP client.
    if (!params.mcpAuthToken) return storedConfig;
    return projectLegacyAmbleMcpConfig({
      ...storedConfig,
      mcpServers: {
        [AMBLE_MCP_SERVER_NAME]: declareRuntimeMcpServer(
          createAgentMcpSocketConfig({
            socketPath: params.mcpSocketPath!,
            agentId: params.agentId,
            capability: deriveAgentMcpCapability(params.mcpAuthToken, params.agentId),
          }),
        ),
        ...storedConfig.mcpServers,
      },
    });
  }

  return projectLegacyAmbleMcpConfig({
    ...storedConfig,
    mcpServers: {
      [AMBLE_MCP_SERVER_NAME]: declareRuntimeMcpServer({
        type: "http",
        url: `${params.mcpBaseUrl}?callerAgentId=${params.agentId}`,
        ...(params.mcpAuthToken
          ? {
              headers: {
                Authorization: `Bearer ${deriveAgentMcpCapability(params.mcpAuthToken, params.agentId)}`,
              },
            }
          : {}),
      }),
      ...storedConfig.mcpServers,
    },
  });
}
