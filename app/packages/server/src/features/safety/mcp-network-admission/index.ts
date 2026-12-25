import { readAmbleEnv } from "../../../utils/amble-env.js";

export { admitMcpUrl, McpNetworkError } from "./admission.js";
export type {
  McpAdmittedTarget,
  McpNameResolver,
  McpNetworkErrorCode,
  McpNetworkPolicy,
} from "./admission.js";
export { createMcpAdmittedFetch } from "./fetch.js";
export type { McpAdmittedFetchOptions, PinnedSend } from "./fetch.js";
export { filterMcpStdioEnv, isSecretEnvName } from "./env.js";
export { scanMcpToolDescription } from "./description-scan.js";
export { mcpConfigSecrets, redactMcpError } from "./redact.js";

/** Explicit local-server grants from `AMBLE_MCP_ALLOWED_PRIVATE_HOSTS` (or the earlier `AMBLE_` name) (comma separated). */
export function mcpAllowedPrivateHostsFromEnv(env: NodeJS.ProcessEnv): string[] {
  return (readAmbleEnv(env, "MCP_ALLOWED_PRIVATE_HOSTS") ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}
