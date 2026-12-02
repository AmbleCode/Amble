// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export {
  RESERVED_MCP_SERVER_NAME,
  declareExternalMcpServers,
  declareRuntimeMcpServer,
  externalMcpServerNames,
  projectMcpServers,
  validateMcpServerRegistry,
  withHostMcpServers,
  type McpRegistryValidation,
  type McpLaunchProjection,
} from "./registry.js";
export {
  hasRuntimeAmbleMcp,
  legacyAmbleToolAlias,
  expandLegacyAmbleToolRules,
  projectLegacyAmbleMcpConfig,
} from "./tool-aliases.js";
export { pickMcpConfigPatch, resolveMcpConfigPatch, type McpConfigPatch } from "./config-patch.js";
export {
  SAVED_SECRET_PLACEHOLDER,
  applyMcpRegistryWrite,
  summarizeMcpRegistry,
  summarizeMcpServer,
  type McpRegistryErrorCode,
  type McpRegistrySnapshot,
  type McpRegistryWrite,
  type McpRegistryWriteResult,
  type McpServerSummary,
  type McpServerTransport,
} from "./registry-service.js";
