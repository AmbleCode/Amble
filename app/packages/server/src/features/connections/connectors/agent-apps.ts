import { createHash, timingSafeEqual } from "node:crypto";
import type { AgentProvider, McpServerConfig } from "@getpaseo/protocol/agent-types";
import type { ConnectorAgentApp, ConnectorAgentAppLaunch } from "@getpaseo/protocol/connectors";
import type { ToolConnectionLaunch } from "../../diagnostics/tool-connection-diagnostics/types.js";

/**
 * What the host already knows about one agent's running conversation (ADR-0333). Every fact
 * comes from the agent manager: the launch it captured after admitting the session, and the
 * launch profiles that never receive the computer's MCP servers. Nothing here starts, resumes or
 * reloads a conversation.
 */
export interface ConnectorAgentLaunchPort {
  launch(agentId: string, serverName: string): ToolConnectionLaunch | undefined;
  /** A Manager, a remote-model or remote-inference agent, or a Bots-managed agent. */
  withholdsHostServers(agentId: string): Promise<boolean>;
}

/** The narrow part of the agent manager the port reads. */
export interface ConnectorAgentManagerView {
  getToolConnectionLaunch(agentId: string, name: string): ToolConnectionLaunch | undefined;
  getAgent(
    agentId: string,
  ): { provider: AgentProvider; config: { remoteInference?: boolean } } | null;
  isManagerCoordinator(agentId: string): boolean;
  isRemoteModelProvider(provider: AgentProvider): boolean;
  isSongNativeMcpSuppressed(agentId: string): Promise<boolean>;
}

export function connectorAgentLaunchPort(
  manager: ConnectorAgentManagerView,
): ConnectorAgentLaunchPort {
  return {
    launch: (agentId, serverName) => manager.getToolConnectionLaunch(agentId, serverName),
    async withholdsHostServers(agentId) {
      const agent = manager.getAgent(agentId);
      if (!agent) return false;
      if (agent.config.remoteInference === true) return true;
      if (manager.isManagerCoordinator(agentId)) return true;
      if (manager.isRemoteModelProvider(agent.provider)) return true;
      return manager.isSongNativeMcpSuppressed(agentId);
    },
  };
}

/**
 * The credential a launch of this app must carry: the header name and a SHA-256 digest of the
 * value a launch made now would get. The value itself never leaves the host service.
 */
export interface ConnectorExpectedCredential {
  header: string;
  digest: string;
}

export function credentialDigest(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function launchedHeader(config: McpServerConfig, header: string): string | undefined {
  if (config.type !== "http" && config.type !== "sse") return undefined;
  const wanted = header.toLowerCase();
  const key = Object.keys(config.headers ?? {}).find((name) => name.toLowerCase() === wanted);
  return key === undefined ? undefined : config.headers?.[key];
}

/** Compares digests in constant time; true only when the launch carried the same credential. */
function carriesCredential(config: McpServerConfig, expected: ConnectorExpectedCredential) {
  const value = launchedHeader(config, expected.header);
  if (value === undefined) return false;
  const launched = Buffer.from(credentialDigest(value), "hex");
  const current = Buffer.from(expected.digest, "hex");
  return launched.length === current.length && timingSafeEqual(launched, current);
}

/**
 * One connected app's state for one agent, from the captured launch only. `ready` needs the
 * app's server in the launch and, when the app signs in or uses a key, the same credential the
 * host holds now: a chat launched before the sign-in finished, or with a key or token since
 * replaced, needs a reload.
 */
export function connectorLaunchState(
  launch: ToolConnectionLaunch | undefined,
  withheld: boolean,
  expected?: ConnectorExpectedCredential,
): ConnectorAgentAppLaunch {
  if (withheld || launch?.supportsMcpServers === false) return "unsupported";
  if (!launch || !launch.active) return "not-running";
  // A session whose launch was not captured cannot be vouched for; a reload captures one.
  if (!launch.known || !launch.config) return "reload";
  if (expected && !carriesCredential(launch.config, expected)) return "reload";
  return "ready";
}

export async function agentAppsFor(input: {
  agentId: string;
  connected: readonly {
    connectorId: string;
    name: string;
    serverName: string;
    expected?: ConnectorExpectedCredential;
  }[];
  port: ConnectorAgentLaunchPort;
}): Promise<ConnectorAgentApp[]> {
  if (input.connected.length === 0) return [];
  const withheld = await input.port.withholdsHostServers(input.agentId);
  return input.connected.map((app) => ({
    connectorId: app.connectorId,
    name: app.name,
    launch: connectorLaunchState(
      input.port.launch(input.agentId, app.serverName),
      withheld,
      app.expected,
    ),
  }));
}
