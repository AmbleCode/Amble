// Connections are included in Amble Premium and above (owner decision, 2026-12-16). The host
// enforces it; saved sign-ins stay on the computer and work again after an upgrade.
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import { limitsForTier } from "../../account-billing/entitlements/index.js";
import { findConnector, isConnectorAddress } from "../connectors/index.js";
import type { IntegrationContextService } from "../integration-context/index.js";

export { createPlanRecord } from "./plan-record.js";

export const CONNECTIONS_PLAN_REQUIRED = "Connections are included in Amble Premium and above.";
const CONNECTOR_SERVER_PREFIX = "amble-connector-";
const ACCOUNT_SERVER_SEPARATOR = "--";

/** `tier` is the host's verified tier; unknown or missing reads as Free. */
export function connectionsIncluded(tier: string | null | undefined): boolean {
  return limitsForTier(tier).connections;
}

/**
 * Extracts the connector ID from a managed server name:
 * `amble-connector-<id>` (default account) or `amble-connector-<id>--<accountId>` (extra account).
 */
export function connectorIdFromServerName(name: string): string | null {
  if (!name.startsWith(CONNECTOR_SERVER_PREFIX)) return null;
  const rest = name.slice(CONNECTOR_SERVER_PREFIX.length);
  const sep = rest.indexOf(ACCOUNT_SERVER_SEPARATOR);
  const id = sep === -1 ? rest : rest.slice(0, sep);
  const accountId = sep === -1 ? null : rest.slice(sep + ACCOUNT_SERVER_SEPARATOR.length);
  if (!id || (accountId !== null && !/^[a-z0-9][a-z0-9-]{0,39}$/.test(accountId))) return null;
  return id;
}

/** A server entry that Connections added for a catalogue app. Hand-added servers are not. */
export function isConnectorServer(name: string, server: McpServerConfig): boolean {
  if (server.type !== "http" && server.type !== "sse") return false;
  const connectorId = connectorIdFromServerName(name);
  if (!connectorId) return false;
  const definition = findConnector(connectorId);
  return definition !== null && isConnectorAddress(definition, server.url);
}

export function connectorServers(
  servers: Record<string, McpServerConfig>,
): Record<string, McpServerConfig> {
  return Object.fromEntries(
    Object.entries(servers).filter(([name, server]) => isConnectorServer(name, server)),
  );
}

/** Managed connector servers belonging to a specific set of connector IDs. */
export function connectorServersForIds(
  servers: Record<string, McpServerConfig>,
  connectorIds: ReadonlySet<string>,
): Record<string, McpServerConfig> {
  return Object.fromEntries(
    Object.entries(servers).filter(([name, server]) => {
      if (!isConnectorServer(name, server)) return false;
      const id = connectorIdFromServerName(name);
      return id !== null && connectorIds.has(id);
    }),
  );
}

/** Returns the connector ID targeted by a tool call if it belongs to a managed connector server. */
export function connectorIdForToolCall(
  request: { name: string; mcp?: { server: string; tool: string } },
  servers: Record<string, McpServerConfig>,
): string | null {
  const managed = connectorServers(servers);
  if (request.mcp?.server && managed[request.mcp.server]) {
    return connectorIdFromServerName(request.mcp.server);
  }
  const normalizedName = request.name.toLowerCase();
  for (const name of Object.keys(managed)) {
    const underscore = name.replace(/-/g, "_").toLowerCase();
    if (
      normalizedName.startsWith(`mcp__${name.toLowerCase()}__`) ||
      normalizedName.startsWith(`mcp__${underscore}__`) ||
      normalizedName.startsWith(`${name.toLowerCase()}.`) ||
      normalizedName.startsWith(`${name.toLowerCase()}:`) ||
      normalizedName.startsWith(`${name.toLowerCase()}/`) ||
      normalizedName.startsWith(`${name.toLowerCase()}_`)
    ) {
      return connectorIdFromServerName(name);
    }
  }
  return null;
}

/** A provider's permission request for a tool on one of those servers. */
export function isConnectorToolName(
  toolName: string,
  servers: Record<string, McpServerConfig>,
): boolean {
  return connectorIdForToolCall({ name: toolName }, servers) !== null;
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
