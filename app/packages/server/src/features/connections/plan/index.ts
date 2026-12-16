// Connections are included in Amble Premium and above (owner decision, 2026-12-16). The host
// enforces it; saved sign-ins stay on the computer and work again after an upgrade.
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import { limitsForTier } from "../../account-billing/entitlements/index.js";
import { findConnector, isConnectorAddress } from "../connectors/index.js";
import type { IntegrationContextService } from "../integration-context/index.js";

export { createRestartGrace, RESTART_GRACE_MS } from "./restart-grace.js";

export const CONNECTIONS_PLAN_REQUIRED = "Connections are included in Amble Premium and above.";

/** `tier` is the host's verified tier; unknown or missing reads as Free. */
export function connectionsIncluded(tier: string | null | undefined): boolean {
  return limitsForTier(tier).connections;
}

/** A server entry that Connections added for a catalogue app. Hand-added servers are not. */
export function isConnectorServer(name: string, server: McpServerConfig): boolean {
  const prefix = "amble-connector-";
  if (!name.startsWith(prefix) || (server.type !== "http" && server.type !== "sse")) return false;
  const definition = findConnector(name.slice(prefix.length));
  return definition !== null && isConnectorAddress(definition, server.url);
}

export function connectorServers(
  servers: Record<string, McpServerConfig>,
): Record<string, McpServerConfig> {
  return Object.fromEntries(
    Object.entries(servers).filter(([name, server]) => isConnectorServer(name, server)),
  );
}

/** A provider's permission request for a tool on one of those servers. */
export function isConnectorToolName(
  toolName: string,
  servers: Record<string, McpServerConfig>,
): boolean {
  return Object.keys(connectorServers(servers)).some((name) =>
    toolName.startsWith(`mcp__${name}__`),
  );
}

/** A registry entry as an MCP app view may reach it: a connector app only on an included plan. */
export function planAllowedServer<Server extends McpServerConfig>(
  name: string,
  server: Server | undefined,
  included: boolean,
): Server | undefined {
  return server && !included && isConnectorServer(name, server) ? undefined : server;
}

type Register<Config, Input, Context, Result> = (
  name: string,
  config: Config,
  handler: (input: Input, context: Context) => Promise<Result>,
) => void;

/** A `registerTool` that rechecks the plan on every call. */
export function guardConnectionsPlanTools<Config, Input, Context, Result>(
  registerTool: Register<Config, Input, Context, Result>,
  included: () => boolean,
): Register<Config, Input, Context, Result> {
  return (name, config, handler) =>
    registerTool(name, config, async (input, context) => {
      if (!included())
        return {
          content: [{ type: "text", text: CONNECTIONS_PLAN_REQUIRED }],
          isError: true,
        } as Result;
      return handler(input, context);
    });
}

/** The linked-context reader as agents on this host use it. */
export function planGatedIntegrationContext(
  service: IntegrationContextService,
  included: () => boolean,
): IntegrationContextService {
  return {
    async resolve(url, options) {
      if (!included())
        return { status: "unavailable", code: "forbidden", message: CONNECTIONS_PLAN_REQUIRED };
      return service.resolve(url, options);
    },
  };
}
