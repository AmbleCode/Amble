// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";

/**
 * MCP server configuration. Owned here rather than in `messages.ts` so the RPC
 * schemas and the config schema share one definition without an import cycle.
 * The hand-written `McpServerConfig` interface in `agent-types.ts` mirrors these;
 * the two must stay structurally identical, which `mcp-registry.test.ts` checks.
 */
/**
 * Optional per-server tool visibility. `include` keeps matching tool names, `exclude` removes
 * matching names, and `*` is a wildcard. Names match the MCP server's own tool names.
 */
export const McpToolFilterSchema = z.object({
  include: z.array(z.string().min(1).max(100)).max(64).optional(),
  exclude: z.array(z.string().min(1).max(100)).max(64).optional(),
});
export type McpToolFilter = z.infer<typeof McpToolFilterSchema>;

/** Whether a tool name matches one include/exclude pattern; `*` is the only wildcard. */
export function mcpToolMatchesPattern(toolName: string, pattern: string): boolean {
  const expression = pattern
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${expression}$`).test(toolName);
}

export function mcpToolFilterAllows(filter: McpToolFilter | undefined, toolName: string): boolean {
  if (!filter) return true;
  const includes = filter.include ?? [];
  if (
    includes.length > 0 &&
    !includes.some((pattern) => mcpToolMatchesPattern(toolName, pattern))
  ) {
    return false;
  }
  return !(filter.exclude ?? []).some((pattern) => mcpToolMatchesPattern(toolName, pattern));
}

export const McpStdioServerConfigSchema = z.object({
  type: z.literal("stdio"),
  command: z.string(),
  args: z.array(z.string()).optional(),
  env: z.record(z.string(), z.string()).optional(),
  alwaysLoad: z.boolean().optional(),
  toolFilter: McpToolFilterSchema.optional(),
});

export const McpHttpServerConfigSchema = z.object({
  type: z.literal("http"),
  url: z.string(),
  headers: z.record(z.string(), z.string()).optional(),
  alwaysLoad: z.boolean().optional(),
  toolFilter: McpToolFilterSchema.optional(),
});

export const McpSseServerConfigSchema = z.object({
  type: z.literal("sse"),
  url: z.string(),
  headers: z.record(z.string(), z.string()).optional(),
  alwaysLoad: z.boolean().optional(),
  toolFilter: McpToolFilterSchema.optional(),
});

export const McpServerConfigSchema = z.discriminatedUnion("type", [
  McpStdioServerConfigSchema,
  McpHttpServerConfigSchema,
  McpSseServerConfigSchema,
]);

/** A host-wide MCP server registry, keyed by the name agents see. */
export const McpServerRegistrySchema = z.record(z.string().min(1), McpServerConfigSchema);
export type McpServerRegistry = z.infer<typeof McpServerRegistrySchema>;

/**
 * The MCP registry wire surface.
 *
 * It exists instead of a daemon-config field read because a registry entry holds
 * stdio `env` values and HTTP headers, which are credentials. `daemon.config.get`
 * answers `daemon.read`, which a viewer may hold, so the registry is removed from
 * that projection; these two messages require `daemon.manage` and return summaries
 * whose secret values never cross the wire.
 *
 * COMPAT(mcpRegistry): added in Amble v0.1.x staging. A client must gate on
 * `server_info.features.mcpServers` before offering the Tools destination, because a
 * host without the flag accepts nothing here. Remove the gate after 2027-09-26.
 */

const Id = z.string().min(1).max(200);

export const McpServerTransportSchema = z.enum(["stdio", "http", "sse"]);

export const McpServerSummarySchema = z.object({
  name: z.string().min(1).max(100),
  transport: McpServerTransportSchema,
  /** Full command line for a local server. Absent for a remote server. */
  command: z.string().max(2000).nullable(),
  /** Host only, for a remote server. The row subtitle shows this and nothing more. */
  host: z.string().max(300).nullable(),
  /**
   * Full remote URL with any `user:password@` removed, so the edit sheet can round-trip
   * a saved server. Absent for a local server. A token in the path or query is the
   * person's own URL to see; it is never rendered in the list.
   */
  url: z.string().max(2000).nullable(),
  alwaysLoad: z.boolean(),
  /** Per-server include/exclude patterns, omitting a filter when both lists are absent. */
  toolFilter: McpToolFilterSchema.optional(),
  /** Secret names with values masked, so the client can show what is stored. */
  envNames: z.array(z.string().max(200)).max(100),
  headerNames: z.array(z.string().max(200)).max(100),
});

export const McpOauthStateSchema = z.enum([
  "disconnected",
  "pending",
  "connected",
  "needs-sign-in",
  "failed",
]);

export const McpRegistryListRequestSchema = z.object({
  type: z.literal("mcp.registry.list.request"),
  requestId: Id,
});

export const McpRegistryListResponseSchema = z.object({
  type: z.literal("mcp.registry.list.response"),
  payload: z.object({
    requestId: Id,
    servers: z.array(McpServerSummarySchema).max(200),
    /** Sign-in state per server name, present only when the host advertises `mcpOauth`. */
    oauth: z.record(z.string(), McpOauthStateSchema).optional(),
    diagnostic: z.string().max(200).optional(),
  }),
});

export const McpRegistrySetRequestSchema = z.object({
  type: z.literal("mcp.registry.set.request"),
  requestId: Id,
  /** Additions and edits, keyed by the name agents see. A masked value keeps the stored one. */
  servers: McpServerRegistrySchema.optional(),
  removeServers: z.array(z.string().min(1).max(100)).max(200).optional(),
});

export const McpRegistryErrorCodeSchema = z.enum([
  "RESERVED_NAME",
  "INVALID_CONFIG",
  "INVALID_NAME",
  "DUPLICATE_NAME",
]);

export const McpRegistrySetResponseSchema = z.object({
  type: z.literal("mcp.registry.set.response"),
  payload: z.object({
    requestId: Id,
    ok: z.boolean(),
    servers: z.array(McpServerSummarySchema).max(200),
    /** Present when `ok` is false. The client must show it rather than a generic failure. */
    errorCode: McpRegistryErrorCodeSchema.optional(),
    errorName: z.string().max(100).optional(),
    diagnostic: z.string().max(200).optional(),
  }),
});

export type McpServerSummary = z.infer<typeof McpServerSummarySchema>;
export type McpRegistryListRequest = z.infer<typeof McpRegistryListRequestSchema>;
export type McpRegistryListResponse = z.infer<typeof McpRegistryListResponseSchema>;
export type McpRegistrySetRequest = z.infer<typeof McpRegistrySetRequestSchema>;
export type McpRegistrySetResponse = z.infer<typeof McpRegistrySetResponseSchema>;
export type McpRegistryErrorCode = z.infer<typeof McpRegistryErrorCodeSchema>;

/**
 * Remote MCP OAuth (ADR-0150). One request/response pair keyed by `action`, requiring
 * `daemon.manage`. Tokens never cross the wire: the response carries a state and, for a
 * failure, a code only.
 *
 * COMPAT(mcpOauth): added in Amble v0.1.x staging. Gate on `server_info.features.mcpOauth`;
 * a host without it ignores the request. Remove the gate after 2027-11-17.
 */
export const McpOauthManageRequestSchema = z.object({
  type: z.literal("mcp.oauth.manage.request"),
  requestId: Id,
  action: z.enum(["start", "status", "disconnect"]),
  /** The registry server name. It must name an http or sse entry. */
  name: z.string().min(1).max(100),
  scope: z.string().max(500).optional(),
  /** Only for an authorization server without dynamic registration. */
  clientId: z.string().min(1).max(500).optional(),
  clientSecret: z.string().min(1).max(2000).optional(),
  /**
   * The owner accepted the warning for a server address that is private, local or http. Send it
   * only after a start answered `MCP_OAUTH_PRIVATE_ADDRESS`.
   */
  allowPrivateAddress: z.boolean().optional(),
});

export const McpOauthManageResponseSchema = z.object({
  type: z.literal("mcp.oauth.manage.response"),
  payload: z.object({
    requestId: Id,
    name: z.string().max(100),
    state: McpOauthStateSchema,
    expiresAt: z.number().optional(),
    scope: z.string().max(500).optional(),
    /** Present when `state` is `failed` or the request was refused. */
    errorCode: z.string().max(100).optional(),
  }),
});

export type McpOauthState = z.infer<typeof McpOauthStateSchema>;
export type McpOauthManageRequest = z.infer<typeof McpOauthManageRequestSchema>;
export type McpOauthManageResponse = z.infer<typeof McpOauthManageResponseSchema>;
