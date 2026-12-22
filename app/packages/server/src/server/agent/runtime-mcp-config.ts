// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createHmac } from "node:crypto";
import { AMBLE_MCP_SERVER_NAME } from "@getpaseo/protocol/tool-name-normalization";
import type { AgentSessionConfig } from "./agent-sdk-types.js";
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

/** Whether this launch carries the daemon's own tool server. A name or URL never proves that. */
export function hasInternalPaseoMcpServer(config: AgentSessionConfig): boolean {
  return projectMcpServers(config.mcpServers).runtimeServers[AMBLE_MCP_SERVER_NAME] !== undefined;
}

export function stripInternalPaseoMcpServer(config: AgentSessionConfig): AgentSessionConfig {
  const mcpServers = config.mcpServers;
  if (!mcpServers) {
    return config;
  }

  const projection = projectMcpServers(mcpServers);
  if (projection.unresolvedNames.length) {
    // Preserve the original object and stored record. A name, endpoint path or
    // credential shape cannot establish the origin of old provider metadata.
    throw new Error(
      "INVALID_CONFIG: Saved MCP configuration requires review before resuming. No saved connection was changed.",
    );
  }
  const internalNames = Object.keys(projection.runtimeServers);
  if (internalNames.length === 0) {
    return config;
  }

  const nextMcpServers = { ...mcpServers };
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
  /** The caller agent, needed by the local IPC bridge. HTTP binds the caller by its token. */
  ipcAgentId?: string;
  mcpBaseUrl: string | null;
  mcpSocketPath?: string | null;
  /**
   * Per-agent capability token authenticating the injected connection to the
   * daemon's `/_internal/mcp/agents` endpoint and binding the caller identity server-side.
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
    if (!params.mcpAuthToken || !params.ipcAgentId) return storedConfig;
    return projectLegacyAmbleMcpConfig({
      ...storedConfig,
      mcpServers: {
        [AMBLE_MCP_SERVER_NAME]: declareRuntimeMcpServer(
          createAgentMcpSocketConfig({
            socketPath: params.mcpSocketPath!,
            agentId: params.ipcAgentId,
            capability: params.mcpAuthToken,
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
        url: params.mcpBaseUrl,
        ...(params.mcpAuthToken
          ? {
              headers: {
                Authorization: `Bearer ${params.mcpAuthToken}`,
              },
            }
          : {}),
      }),
      ...storedConfig.mcpServers,
    },
  });
}
