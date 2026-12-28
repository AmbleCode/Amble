// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { MutableDaemonConfig, MutableDaemonToolGroups } from "@getpaseo/protocol/messages";
import {
  BUILTIN_TOOL_GROUPS,
  DEFAULT_DAEMON_TOOL_GROUPS,
  type BuiltInToolGroup,
} from "@getpaseo/protocol/tool-groups";

export type ResolvedDaemonToolGroups = Record<BuiltInToolGroup, boolean>;

export interface ResolvedDaemonToolsConfig {
  enabled: boolean;
  groups: ResolvedDaemonToolGroups;
}

export function normalizeDaemonToolGroups(
  groups?: MutableDaemonToolGroups,
  legacyBrowserEnabled?: boolean,
): ResolvedDaemonToolGroups {
  const resolved: ResolvedDaemonToolGroups = { ...DEFAULT_DAEMON_TOOL_GROUPS };
  for (const group of BUILTIN_TOOL_GROUPS) resolved[group] = groups?.[group] ?? resolved[group];
  // COMPAT(legacyBrowserToolsConfig): added in v0.18.2, remove after 2027-06-01.
  resolved.browser = groups?.browser ?? legacyBrowserEnabled ?? DEFAULT_DAEMON_TOOL_GROUPS.browser;
  return resolved;
}

export function resolveDaemonToolsFromMutableConfig(
  config: Pick<MutableDaemonConfig, "tools" | "mcp" | "browserTools">,
): ResolvedDaemonToolsConfig {
  // COMPAT(legacyToolsConfig): added in v0.18.2, remove after 2027-06-01.
  const enabled =
    config.tools?.enabled ??
    (config.mcp.enabled !== false && config.mcp.injectIntoAgents !== false);
  const groups = normalizeDaemonToolGroups(config.tools?.groups, config.browserTools?.enabled);
  return { enabled, groups };
}

export function resolveDaemonToolsFromConfigOptions(options: {
  tools?: { enabled?: boolean; groups?: MutableDaemonToolGroups };
  mcpEnabled?: boolean;
  mcpInjectIntoAgents?: boolean;
  browserToolsEnabled?: boolean;
}): ResolvedDaemonToolsConfig {
  // COMPAT(legacyToolsConfig): added in v0.18.2, remove after 2027-06-01.
  const enabled =
    options.tools?.enabled ??
    (options.mcpEnabled !== false && options.mcpInjectIntoAgents !== false);
  const groups = normalizeDaemonToolGroups(options.tools?.groups, options.browserToolsEnabled);
  return { enabled, groups };
}
