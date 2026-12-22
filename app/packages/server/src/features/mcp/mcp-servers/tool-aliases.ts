import type { McpServerConfig, ToolPolicy } from "@getpaseo/protocol/agent-types";
import { projectMcpServers } from "./registry.js";

// COMPAT(amble-mcp-prefix): the server was `paseo` upstream and `lyre` in v0.2.0-v0.2.4;
// both names alias to `amble`. Retain through 2027-04-26, then retire only with
// explicit migration, release notice and peer acceptance.

interface McpToolConfig {
  mcpServers?: Record<string, McpServerConfig>;
  toolPolicy?: ToolPolicy;
}

/** A name alone never establishes that a saved connection belongs to Amble. */
export function hasRuntimeAmbleMcp(config: Pick<McpToolConfig, "mcpServers">): boolean {
  const projection = projectMcpServers(config.mcpServers);
  return !!projection.runtimeServers.amble && !config.mcpServers?.paseo && !config.mcpServers?.lyre;
}

/** Preserve rule payloads, wildcards and native tools; replace only the exact server token. */
export function legacyAmbleToolAlias(rule: string): string {
  return rule.replace(/^mcp__(?:paseo|lyre)(?=__|$)/, "mcp__amble");
}

export function expandLegacyAmbleToolRules(rules: string[] | undefined): string[] | undefined {
  return rules && [...new Set(rules.flatMap((rule) => [rule, legacyAmbleToolAlias(rule)]))];
}

/** Launch-only projection. Persistence retains the original rules for older hosts. */
export function projectLegacyAmbleMcpConfig<T extends McpToolConfig>(config: T): T {
  if (!hasRuntimeAmbleMcp(config)) return config;
  const toolPolicy = config.toolPolicy && {
    ...config.toolPolicy,
    preapproved: config.toolPolicy.preapproved.map((grant) =>
      grant.kind === "mcp" && (grant.server === "paseo" || grant.server === "lyre")
        ? { ...grant, server: "amble" }
        : grant,
    ),
  };
  return { ...config, ...(toolPolicy ? { toolPolicy } : {}) };
}
