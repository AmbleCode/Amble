import type { ClaudeOptions } from "./query.js";

/**
 * Amble names its MCP server `amble` only, so saved tool rules and hooks need no second
 * namespace. The launch options pass through unchanged.
 */
export async function applyClaudeMcpToolAliases(
  options: ClaudeOptions,
  _configDir: string,
): Promise<ClaudeOptions> {
  return options;
}
