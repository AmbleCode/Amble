import type { McpServerConfig, ToolPolicy } from "@amble/protocol/agent-types";
import { projectMcpServers } from "./registry.js";

// The server name is `amble`. The `paseo` and `lyre` aliases were removed in 0.2.9, so the helpers
// below only keep their call sites; they change nothing.

interface McpToolConfig {
  mcpServers?: Record<string, McpServerConfig>;
  toolPolicy?: ToolPolicy;
}

/** A name alone never establishes that a saved connection belongs to Amble. */
export function hasRuntimeAmbleMcp(config: Pick<McpToolConfig, "mcpServers">): boolean {
  const projection = projectMcpServers(config.mcpServers);
  return !!projection.runtimeServers.amble && !config.mcpServers?.amble;
}

/** Preserve rule payloads, wildcards and native tools; replace only the exact server token. */
export function legacyAmbleToolAlias(rule: string): string {
  return rule.replace(/^mcp__amble(?=__|$)/, "mcp__amble");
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
      grant.kind === "mcp" && grant.server === "amble" ? { ...grant, server: "amble" } : grant,
    ),
  };
  return { ...config, ...(toolPolicy ? { toolPolicy } : {}) };
}
