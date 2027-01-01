import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import {
  callBotsHttpTool,
  discoverBotsHttpSources,
} from "../../../../integrations/bot-mcp/index.js";
import type { BotsConnectionsPorts } from "./contracts.js";

/** Actions this host performs itself for a signed-in service, offered like a registered server. */
export interface BotsHostActions {
  servers(): Record<string, McpServerConfig>;
  owns(config: McpServerConfig): boolean;
  discover(config: McpServerConfig): ReturnType<NonNullable<BotsConnectionsPorts["discover"]>>;
  call: NonNullable<BotsConnectionsPorts["call"]>;
}

/**
 * Adds host actions to the registry and routes them in process (ADR-0439). Every one is Owner-only.
 * A registered server keeps its name; the registry revision is unchanged, so a saved sign-in
 * changing never touches another connection's approvals.
 */
export function withBotsHostActions(
  ports: BotsConnectionsPorts,
  actions: BotsHostActions,
): BotsConnectionsPorts {
  const { registrySnapshot, discover, call } = ports;
  return {
    ...ports,
    registrySnapshot: () => {
      const registry = registrySnapshot();
      return {
        revision: registry.revision,
        servers: { ...actions.servers(), ...registry.servers },
      };
    },
    ownerOnly: (config) => actions.owns(config),
    discover: (config, check, signal, authorize, network) =>
      actions.owns(config)
        ? actions.discover(config)
        : (discover ?? discoverBotsHttpSources)(config, check, signal, authorize, network),
    call: (config, tool, args, check, signal, authorize, network) =>
      actions.owns(config)
        ? actions.call(config, tool, args, check, signal, authorize)
        : (call ?? callBotsHttpTool)(config, tool, args, check, signal, authorize, network),
  };
}
